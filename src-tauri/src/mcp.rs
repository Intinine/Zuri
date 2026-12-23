//! `zuri --mcp`: a Model Context Protocol server on stdin/stdout, so AI agents such as
//! Claude and Gemini can see and control the same devices the app does.
//!
//! It runs in the app's own executable, so the Windows Firewall rule the app already
//! has covers casting and fan listening here too. It never opens a network listener for
//! agents, never writes the app's files, and only addresses devices that are saved in
//! the app or were found on the LAN: agents can't point it at arbitrary addresses.

use zuri_atomberg::{FanCommand, FanController, LightMode as FanLightMode, TIMER_HOURS};
use zuri_cast::{CastCommand, CastController, CastDevice, CastEvent};
use zuri_core::{LightMode, Rgb, SmartLight, Storage, UniversalLightService, WizScene};
use zuri_platform::{AppPaths, OsAppPaths};
use serde_json::{Value, json};

use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::{Mutex, watch};

const PROTOCOL_VERSIONS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];
const LIGHT_DISCOVERY: Duration = Duration::from_secs(3);
const CAST_DISCOVERY: Duration = Duration::from_secs(6);
const CAST_START: Duration = Duration::from_secs(20);
const FAN_SETTLE: Duration = Duration::from_secs(3);

pub fn run() {
    // stdout carries only JSON-RPC; logs go to stderr.
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_ansi(false)
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("warn")),
        )
        .init();

    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .expect("failed to start the MCP runtime")
        .block_on(serve());
}

async fn serve() {
    let server = Server::new();
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    let mut stdout = tokio::io::stdout();
    while let Ok(Some(line)) = lines.next_line().await {
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Array(batch)) => {
                let mut replies = Vec::new();
                for msg in batch {
                    replies.extend(server.handle(msg).await);
                }
                (!replies.is_empty()).then_some(Value::Array(replies))
            }
            Ok(msg) => server.handle(msg).await,
            Err(e) => Some(rpc_error(Value::Null, -32700, &format!("Parse error: {e}"))),
        };
        if let Some(reply) = reply {
            let mut out = reply.to_string();
            out.push('\n');
            if stdout.write_all(out.as_bytes()).await.is_err() || stdout.flush().await.is_err() {
                break;
            }
        }
    }
    // The client closed the server: end any cast cleanly so the speaker isn't left waiting.
    let _ = server.stop_casting().await;
}

fn rpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// What the cast controller last reported, kept current by a background task.
#[derive(Clone, Default)]
struct CastStatus {
    devices: Vec<CastDevice>,
    /// Bumped on every device list, so a caller can wait for a fresh one.
    rounds: u64,
    active: Option<String>,
    connecting: Option<String>,
    last_error: Option<String>,
    /// Bumped whenever a session ends.
    stops: u64,
}

struct CastLink {
    controller: CastController,
    status: watch::Receiver<CastStatus>,
}

struct Server {
    lights: UniversalLightService,
    storage: Storage,
    /// Lights found by `discover_devices` this session.
    discovered: Mutex<Vec<SmartLight>>,
    fans: FanController,
    cast: Mutex<CastLink>,
}

impl Server {
    fn new() -> Self {
        let paths = OsAppPaths::new();
        let storage = Storage::new(
            paths.data_dir().to_path_buf(),
            paths.model_dir().to_path_buf(),
            paths.legacy_devices_paths(),
        );
        let mut controller = CastController::spawn();
        let (tx, status) = watch::channel(CastStatus::default());
        if let Some(mut rx) = controller.take_events() {
            tokio::spawn(async move {
                while let Some(event) = rx.recv().await {
                    tx.send_modify(|s| match event {
                        CastEvent::Devices(d) => {
                            s.devices = d;
                            s.rounds += 1;
                        }
                        CastEvent::Connecting(d) => {
                            s.active = None;
                            s.connecting = Some(d.id);
                        }
                        CastEvent::Casting(d) => {
                            s.connecting = None;
                            s.active = Some(d.id);
                            s.last_error = None;
                        }
                        CastEvent::Stopped { error } => {
                            s.active = None;
                            s.connecting = None;
                            s.last_error = error;
                            s.stops += 1;
                        }
                    });
                }
            });
        }
        Self {
            lights: UniversalLightService::new(),
            storage,
            discovered: Mutex::new(Vec::new()),
            fans: FanController::spawn(),
            cast: Mutex::new(CastLink { controller, status }),
        }
    }

    /// Answers one JSON-RPC message; notifications get no reply.
    async fn handle(&self, msg: Value) -> Option<Value> {
        let method = msg
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let Some(id) = msg.get("id").cloned() else {
            return None; // notifications/initialized, notifications/cancelled, …
        };
        let params = msg.get("params").cloned().unwrap_or(Value::Null);
        let result = match method {
            "initialize" => initialize(&params),
            "ping" => json!({}),
            "tools/list" => json!({ "tools": tools() }),
            "tools/call" => {
                let name = params
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let args = params
                    .get("arguments")
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                match self.call(name, &args).await {
                    Ok(text) => json!({ "content": [{ "type": "text", "text": text }] }),
                    Err(text) => json!({
                        "content": [{ "type": "text", "text": text }],
                        "isError": true,
                    }),
                }
            }
            "" => return Some(rpc_error(id, -32600, "Invalid request")),
            other => return Some(rpc_error(id, -32601, &format!("Method not found: {other}"))),
        };
        Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
    }

    async fn call(&self, tool: &str, args: &Value) -> Result<String, String> {
        let settings = self.storage.load_settings().await;
        if !settings.mcp_enabled {
            return Err("MCP server is disabled in Zuri Settings.".to_owned());
        }
        match tool {
            "list_devices" => self.list_devices().await.map(pretty),
            "discover_devices" => {
                self.discover().await;
                self.list_devices().await.map(pretty)
            }
            "get_light_state" => self.get_light_state(args).await.map(pretty),
            "set_light" => self.set_light(args).await,
            "control_fan" => self.control_fan(args).await,
            "cast_audio" => self.cast_audio(args).await,
            "stop_casting" => self.stop_casting().await,
            other => Err(format!("Unknown tool: {other}")),
        }
    }

    // ── Devices ────────────────────────────────────────────────────────────

    /// Saved lights (re-read each call, so lights added in the app appear), with any
    /// found this session merged in by MAC address.
    async fn known_lights(&self) -> Vec<SmartLight> {
        let mut lights: Vec<SmartLight> = self
            .storage
            .load_devices()
            .await
            .into_iter()
            .map(SmartLight::from)
            .collect();
        for found in self.discovered.lock().await.iter() {
            match lights
                .iter_mut()
                .find(|l| l.same_mac(&found.mac_address) || l.ip_address == found.ip_address)
            {
                Some(saved) => saved.apply_probe_update(found),
                None => lights.push(found.clone()),
            }
        }
        lights
    }

    async fn discover(&self) {
        let cast_round = {
            let link = self.cast.lock().await;
            let round = link.status.borrow().rounds;
            link.controller.send(CastCommand::Discover);
            round
        };
        let found = self.lights.discover_all(LIGHT_DISCOVERY).await;
        *self.discovered.lock().await = found;
        let mut status = self.cast.lock().await.status.clone();
        let _ =
            tokio::time::timeout(CAST_DISCOVERY, status.wait_for(|s| s.rounds > cast_round)).await;
    }

    async fn list_devices(&self) -> Result<Value, String> {
        let lights: Vec<Value> = self.known_lights().await.iter().map(light_json).collect();
        if self.fans.fans().is_empty() {
            // Fans announce themselves every second or so; give a fresh server a moment.
            tokio::time::sleep(FAN_SETTLE).await;
        }
        let fans: Vec<Value> = self.fans.fans().iter().map(fan_json).collect();
        let status = self.cast.lock().await.status.borrow().clone();
        let speakers: Vec<Value> = status
            .devices
            .iter()
            .map(|d| {
                json!({
                    "id": d.id, "name": d.name, "model": d.model, "kind": d.kind, "ip": d.ip.to_string(),
                    "castingLaptopAudio": status.active.as_deref() == Some(d.id.as_str()),
                })
            })
            .collect();
        let mut out = json!({ "lights": lights, "fans": fans, "speakers": speakers });
        if speakers_unsearched(&status) {
            out["note"] = json!("Speakers haven't been searched for yet: call discover_devices.");
        }
        if let Some(e) = self.fans.listen_error() {
            out["fanError"] = json!(e);
        }
        Ok(out)
    }

    async fn resolve_light(&self, query: &str) -> Result<SmartLight, String> {
        let lights = self.known_lights().await;
        find_one(&lights, query, |l| {
            [light_id(l), l.display_name(), l.ip_address.clone()]
        })
        .cloned()
        .ok_or_else(|| {
            format!("No known light matches \"{query}\". Call list_devices to see the lights.")
        })
    }

    async fn get_light_state(&self, args: &Value) -> Result<Value, String> {
        let light = self.resolve_light(str_arg(args, "light")?).await?;
        let fresh = self
            .lights
            .probe_device(&light.ip_address, Some(light.protocol), false)
            .await
            .ok_or_else(|| {
                format!(
                    "{} didn't respond. It may be off at the wall.",
                    light.display_name()
                )
            })?;
        let mut merged = light;
        merged.apply_probe_update(&fresh);
        Ok(light_json(&merged))
    }

    async fn set_light(&self, args: &Value) -> Result<String, String> {
        let targets = match (opt_str(args, "light"), opt_str(args, "room")) {
            (Some(q), None) => vec![self.resolve_light(q).await?],
            (None, Some(room)) => {
                let lights = self.known_lights().await;
                let all = room.eq_ignore_ascii_case("all");
                let picked: Vec<SmartLight> = lights
                    .into_iter()
                    .filter(|l| all || l.room.eq_ignore_ascii_case(room))
                    .collect();
                if picked.is_empty() {
                    return Err(format!("No lights are in a room called \"{room}\"."));
                }
                picked
            }
            _ => return Err("Give exactly one of \"light\" or \"room\".".into()),
        };

        let power = args.get("power").and_then(Value::as_bool);
        let brightness = opt_u64(args, "brightness", 1, 100)?.map(|v| v as u8);
        let kelvin = opt_u64(args, "temperatureK", 2000, 9000)?.map(|v| v as u16);
        let color = match opt_str(args, "color") {
            Some(hex) => Some(Rgb::from_hex(hex).ok_or("color must be a hex colour like #FF8800")?),
            None => None,
        };
        let scene = match opt_str(args, "scene") {
            Some(name) => Some(
                zuri_core::ALL_SCENES
                    .iter()
                    .find(|s| s.name.eq_ignore_ascii_case(name))
                    .ok_or_else(|| format!("Unknown scene \"{name}\""))?,
            ),
            None => None,
        };
        if [color.is_some(), kelvin.is_some(), scene.is_some()]
            .iter()
            .filter(|b| **b)
            .count()
            > 1
        {
            return Err("Set only one of color, temperatureK or scene at a time.".into());
        }
        if power.is_none()
            && brightness.is_none()
            && color.is_none()
            && kelvin.is_none()
            && scene.is_none()
        {
            return Err(
                "Nothing to change: give power, brightness, color, temperatureK or scene.".into(),
            );
        }

        let mut report = Vec::new();
        for light in &targets {
            let ok = self
                .apply_light(light, power, brightness, color, kelvin, scene)
                .await;
            report.push(format!(
                "{}: {}",
                light.display_name(),
                if ok { "done" } else { "didn't respond" }
            ));
        }
        let failed = report.iter().any(|r| r.ends_with("didn't respond"));
        let text = report.join("\n");
        if failed && targets.len() == 1 {
            Err(text)
        } else {
            Ok(text)
        }
    }

    async fn apply_light(
        &self,
        light: &SmartLight,
        power: Option<bool>,
        brightness: Option<u8>,
        color: Option<Rgb>,
        kelvin: Option<u16>,
        scene: Option<&WizScene>,
    ) -> bool {
        let (p, ip) = (light.protocol, light.ip_address.as_str());
        let svc = &self.lights;
        let mut ok = true;
        // Turning off goes last so the other changes don't switch the light back on.
        if power == Some(true) {
            ok &= svc.set_state(p, ip, true).await;
        }
        if let Some(b) = brightness {
            ok &= svc.set_brightness(p, ip, b).await;
        }
        if let Some(rgb) = color {
            ok &= svc.set_rgb_color(p, ip, rgb).await;
        }
        if let Some(k) = kelvin {
            ok &= svc.set_color_temperature(p, ip, k).await;
        }
        if let Some(s) = scene {
            ok &= svc.set_scene(p, ip, s.id, None).await;
        }
        if power == Some(false) {
            ok &= svc.set_state(p, ip, false).await;
        }
        ok
    }

    // ── Fans ───────────────────────────────────────────────────────────────

    async fn control_fan(&self, args: &Value) -> Result<String, String> {
        let query = str_arg(args, "fan")?;
        if self.fans.fans().is_empty() {
            tokio::time::sleep(FAN_SETTLE).await;
        }
        let fans = self.fans.fans();
        let fan = find_one(&fans, query, |f| {
            [f.id.clone(), f.name.clone(), f.ip.to_string()]
        })
        .ok_or_else(|| {
            format!("No Atomberg fan matches \"{query}\". Call list_devices to see the fans.")
        })?;

        let mut commands = Vec::new();
        if let Some(on) = args.get("power").and_then(Value::as_bool) {
            commands.push(FanCommand::Power(on));
        }
        if let Some(s) = opt_u64(args, "speed", 1, 6)? {
            commands.push(FanCommand::Speed(s as u8));
        }
        if let Some(on) = args.get("sleep").and_then(Value::as_bool) {
            commands.push(FanCommand::Sleep(on));
        }
        if let Some(on) = args.get("light").and_then(Value::as_bool) {
            commands.push(FanCommand::Led(on));
        }
        if let Some(h) = args.get("timerHours").and_then(Value::as_u64) {
            let value = TIMER_HOURS
                .iter()
                .position(|&t| u64::from(t) == h)
                .ok_or("timerHours must be 0, 1, 2, 3 or 6")?;
            commands.push(FanCommand::Timer(value as u8));
        }
        if let Some(b) = opt_u64(args, "lightBrightness", 10, 100)? {
            commands.push(FanCommand::Brightness(b as u8));
        }
        if let Some(mode) = opt_str(args, "lightMode") {
            let mode = match mode {
                "warm" => FanLightMode::Warm,
                "cool" => FanLightMode::Cool,
                "daylight" => FanLightMode::Daylight,
                _ => return Err("lightMode must be warm, cool or daylight".into()),
            };
            commands.push(FanCommand::LightMode(mode));
        }
        if commands.is_empty() {
            return Err("Nothing to change: give power, speed, sleep, light, timerHours, lightBrightness or lightMode.".into());
        }
        // Power off goes last so a speed change doesn't switch the fan back on.
        commands.sort_by_key(|c| matches!(c, FanCommand::Power(false)));
        for cmd in commands {
            self.fans.send(&fan.id, cmd)?;
            tokio::time::sleep(Duration::from_millis(150)).await;
        }
        Ok(format!("Sent to {}.", fan.name))
    }

    // ── Casting ────────────────────────────────────────────────────────────

    async fn cast_audio(&self, args: &Value) -> Result<String, String> {
        let query = str_arg(args, "speaker")?;
        if speakers_unsearched(&self.cast.lock().await.status.borrow()) {
            self.discover().await;
        }
        let link = self.cast.lock().await;
        let status = link.status.borrow().clone();
        let device = find_one(&status.devices, query, |d| {
            [d.id.clone(), d.name.clone(), d.ip.to_string()]
        })
        .cloned()
        .ok_or_else(|| {
            format!("No speaker matches \"{query}\". Call discover_devices to search again.")
        })?;
        if status.active.as_deref() == Some(device.id.as_str()) {
            return Ok(format!("Already casting laptop audio to {}.", device.name));
        }
        let stops = status.stops;
        let mut rx = link.status.clone();
        link.controller.send(CastCommand::Start(device.clone()));
        drop(link);

        let outcome = tokio::time::timeout(
            CAST_START,
            rx.wait_for(|s| s.active.as_deref() == Some(device.id.as_str()) || s.stops > stops),
        )
        .await;
        match outcome {
            Ok(Ok(s)) if s.active.as_deref() == Some(device.id.as_str()) => Ok(format!(
                "Casting laptop audio to {}. It keeps playing until stop_casting is called or this MCP server closes.",
                device.name
            )),
            Ok(Ok(s)) => Err(s
                .last_error
                .clone()
                .unwrap_or_else(|| format!("Casting to {} stopped.", device.name))),
            _ => Err(format!("{} didn't start playing in time.", device.name)),
        }
    }

    async fn stop_casting(&self) -> Result<String, String> {
        let link = self.cast.lock().await;
        let status = link.status.borrow().clone();
        if status.active.is_none() && status.connecting.is_none() {
            return Ok("Nothing is being cast from this server.".into());
        }
        let mut rx = link.status.clone();
        link.controller.send(CastCommand::Stop);
        drop(link);
        let _ = tokio::time::timeout(
            Duration::from_secs(5),
            rx.wait_for(|s| s.stops > status.stops),
        )
        .await;
        Ok("Stopped casting.".into())
    }
}

fn speakers_unsearched(status: &CastStatus) -> bool {
    status.rounds == 0
}

/// Finds the single item whose id, name or address matches `query` (case-insensitive).
fn find_one<'a, T, const N: usize>(
    items: &'a [T],
    query: &str,
    keys: impl Fn(&T) -> [String; N],
) -> Option<&'a T> {
    let q = query.trim();
    items
        .iter()
        .find(|item| keys(item).iter().any(|k| k.eq_ignore_ascii_case(q)))
}

fn light_id(light: &SmartLight) -> String {
    let mac = SmartLight::normalized_mac(&light.mac_address);
    if mac.is_empty() {
        light.ip_address.clone()
    } else {
        mac
    }
}

fn light_json(l: &SmartLight) -> Value {
    let mut v = json!({
        "id": light_id(l),
        "name": l.display_name(),
        "room": l.room,
        "protocol": l.protocol.full_name(),
        "ip": l.ip_address,
        "isOn": l.is_on,
        "brightness": l.brightness,
        "mode": format!("{:?}", l.current_mode).to_ascii_lowercase(),
    });
    match l.current_mode {
        LightMode::Color => v["color"] = json!(l.color.to_hex()),
        LightMode::Scene => v["scene"] = json!(l.scene_name()),
        LightMode::Temperature | LightMode::White => v["temperatureK"] = json!(l.color_temperature),
    }
    v
}

fn fan_json(f: &zuri_atomberg::Fan) -> Value {
    let mut v = serde_json::to_value(f).unwrap_or(Value::Null);
    if f.state.is_none() {
        v["note"] = json!("This fan hasn't reported its state yet; it does after any change.");
    }
    v
}

fn pretty(v: Value) -> String {
    serde_json::to_string_pretty(&v).unwrap_or_default()
}

fn str_arg<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    opt_str(args, key).ok_or_else(|| format!("\"{key}\" is required"))
}

fn opt_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
}

fn opt_u64(args: &Value, key: &str, min: u64, max: u64) -> Result<Option<u64>, String> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(v) => v
            .as_u64()
            .filter(|n| (min..=max).contains(n))
            .map(Some)
            .ok_or_else(|| format!("{key} must be a whole number from {min} to {max}")),
    }
}

fn initialize(params: &Value) -> Value {
    let asked = params.get("protocolVersion").and_then(Value::as_str);
    let version = asked
        .filter(|v| PROTOCOL_VERSIONS.contains(v))
        .unwrap_or(PROTOCOL_VERSIONS[0]);
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": {} },
        "serverInfo": { "name": "zuri", "title": "Zuri home control", "version": env!("CARGO_PKG_VERSION") },
        "instructions": "Zuri controls the user's smart lights (WiZ, Yeelight, LIFX, WLED, Hue, Govee, Shelly, Tasmota, Kasa, Matter), Atomberg fans, and Google Cast / AirPlay speakers on their local network. Start with list_devices; call discover_devices to search the network. Refer to devices by the id or name list_devices returns.",
    })
}

fn tools() -> Value {
    let scenes: Vec<&str> = zuri_core::ALL_SCENES.iter().map(|s| s.name).collect();
    json!([
        {
            "name": "list_devices",
            "title": "List devices",
            "description": "Lists the user's lights (saved in Zuri plus any found this session), Atomberg fans heard on the network, and Google Cast speakers, with their current known state.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "discover_devices",
            "title": "Search the network",
            "description": "Searches the local network for lights and Cast speakers (takes several seconds), then lists all devices.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "get_light_state",
            "title": "Read a light",
            "description": "Asks one light for its live state: on/off, brightness, colour, temperature or scene.",
            "inputSchema": {
                "type": "object",
                "properties": { "light": { "type": "string", "description": "The light's id or name from list_devices." } },
                "required": ["light"]
            },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "set_light",
            "title": "Change lights",
            "description": "Changes one light, or every light in a room. Give either light or room (\"all\" for every light). Give any of power, brightness, and one of color, temperatureK or scene.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "light": { "type": "string", "description": "The light's id or name from list_devices." },
                    "room": { "type": "string", "description": "A room name from list_devices, or \"all\"." },
                    "power": { "type": "boolean" },
                    "brightness": { "type": "integer", "minimum": 1, "maximum": 100, "description": "Percent." },
                    "color": { "type": "string", "description": "Hex colour, such as #FF8800." },
                    "temperatureK": { "type": "integer", "minimum": 2000, "maximum": 9000, "description": "White colour temperature in kelvin (most lights 2200 to 6500)." },
                    "scene": { "type": "string", "enum": scenes, "description": "A WiZ scene." }
                }
            },
            "annotations": { "destructiveHint": false, "idempotentHint": true }
        },
        {
            "name": "control_fan",
            "title": "Control a fan",
            "description": "Controls an Atomberg fan. Give the fan and any of the settings to change.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "fan": { "type": "string", "description": "The fan's id or name from list_devices." },
                    "power": { "type": "boolean" },
                    "speed": { "type": "integer", "minimum": 1, "maximum": 6 },
                    "sleep": { "type": "boolean", "description": "Sleep mode." },
                    "light": { "type": "boolean", "description": "The fan's light (or indicator LED)." },
                    "timerHours": { "type": "integer", "enum": [0, 1, 2, 3, 6], "description": "Switch off after this many hours; 0 cancels." },
                    "lightBrightness": { "type": "integer", "minimum": 10, "maximum": 100, "description": "Only fans whose list entry has dimmable: true." },
                    "lightMode": { "type": "string", "enum": ["warm", "cool", "daylight"], "description": "Only fans whose list entry has lightModes: true." }
                },
                "required": ["fan"]
            },
            "annotations": { "destructiveHint": false, "idempotentHint": true }
        },
        {
            "name": "cast_audio",
            "title": "Cast laptop audio",
            "description": "Plays everything this laptop is playing on a Google Home, Nest or other Cast speaker, until stop_casting is called or this server closes. Takes over whatever the speaker was playing.",
            "inputSchema": {
                "type": "object",
                "properties": { "speaker": { "type": "string", "description": "The speaker's id or name from list_devices." } },
                "required": ["speaker"]
            },
            "annotations": { "destructiveHint": false }
        },
        {
            "name": "stop_casting",
            "title": "Stop casting",
            "description": "Stops casting laptop audio that this server started.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "destructiveHint": false, "idempotentHint": true }
        }
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn negotiates_protocol_version() {
        let v = initialize(&json!({ "protocolVersion": "2025-03-26" }));
        assert_eq!(v["protocolVersion"], "2025-03-26");
        let v = initialize(&json!({ "protocolVersion": "1999-01-01" }));
        assert_eq!(v["protocolVersion"], PROTOCOL_VERSIONS[0]);
        assert!(v["capabilities"]["tools"].is_object());
    }

    #[test]
    fn tool_schemas_stay_plain() {
        let tools = tools();
        for tool in tools.as_array().unwrap() {
            let schema = tool["inputSchema"].to_string();
            assert_eq!(tool["inputSchema"]["type"], "object");
            for banned in ["anyOf", "oneOf", "allOf", "$ref"] {
                assert!(!schema.contains(banned), "{} uses {banned}", tool["name"]);
            }
        }
    }

    #[test]
    fn matches_devices_case_insensitively() {
        let lights = vec![SmartLight {
            custom_name: "Desk Lamp".into(),
            ip_address: "192.168.1.5".into(),
            ..Default::default()
        }];
        let find = |q| {
            find_one(&lights, q, |l| {
                [light_id(l), l.display_name(), l.ip_address.clone()]
            })
        };
        assert!(find("desk lamp").is_some());
        assert!(find("192.168.1.5").is_some());
        assert!(find("192.168.1.6").is_none());
    }

    #[test]
    fn rejects_out_of_range_numbers() {
        assert!(opt_u64(&json!({ "speed": 7 }), "speed", 1, 6).is_err());
        assert_eq!(opt_u64(&json!({ "speed": 3 }), "speed", 1, 6), Ok(Some(3)));
        assert_eq!(opt_u64(&json!({}), "speed", 1, 6), Ok(None));
    }
}
