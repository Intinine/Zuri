//! Pure-Rust Matter controller driver built on `matter-controller`.
//!
//! Uses a local `FileStore` under `<data_dir>/matter/controller-state.bin` for the
//! controller fabric and commissioned nodes. Devices are addressed as
//! `matter:<node_id>` (or `matter:<node_id>#<endpoint>`, defaulting to endpoint `1`).

use super::{BoxFuture, LightProvider};
use crate::color::{Rgb, hsb_to_rgb, rgb_to_hsb};
use crate::model::{LightMode, LightProtocol, SmartLight};
use matter_controller::{
    AttestationTrust, CommandPath, FabricConfig, FileStore, MatterController, MatterTime,
    NodeInfo, ReadPath, Value,
};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const MATTER_PREFIX: &str = "matter:";
const DEFAULT_ENDPOINT: u16 = 1;

const CLUSTER_ON_OFF: u32 = 0x0006;
const ATTR_ON_OFF: u32 = 0x0000;
const CMD_OFF: u32 = 0x00;
const CMD_ON: u32 = 0x01;
const CMD_TOGGLE: u32 = 0x02;

const CLUSTER_LEVEL_CONTROL: u32 = 0x0008;
const ATTR_CURRENT_LEVEL: u32 = 0x0000;
const CMD_MOVE_TO_LEVEL_WITH_ON_OFF: u32 = 0x04;

const CLUSTER_COLOR_CONTROL: u32 = 0x0300;
const ATTR_CURRENT_HUE: u32 = 0x0000;
const ATTR_CURRENT_SATURATION: u32 = 0x0001;
const ATTR_COLOR_TEMP_MIREDS: u32 = 0x0007;
const CMD_MOVE_TO_HUE_AND_SATURATION: u32 = 0x06;
const CMD_MOVE_TO_COLOR_TEMP: u32 = 0x0A;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatterDiscoveredDevice {
    pub instance_name: String,
    pub display_name: String,
    pub ip: String,
    pub commissionable: bool,
}

#[derive(Clone, Default)]
pub struct MatterProvider {
    data_dir: Arc<RwLock<Option<PathBuf>>>,
    controller: Arc<tokio::sync::Mutex<Option<MatterController>>>,
}

impl std::fmt::Debug for MatterProvider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MatterProvider").finish()
    }
}

impl MatterProvider {
    pub fn set_data_dir(&self, dir: PathBuf) {
        *self.data_dir.write().expect("matter dir lock poisoned") = Some(dir);
    }

    async fn ensure_controller(&self) -> Result<MatterController, String> {
        let mut guard = self.controller.lock().await;
        if let Some(ctrl) = guard.as_ref() {
            return Ok(ctrl.clone());
        }
        let dir = self
            .data_dir
            .read()
            .expect("matter dir lock poisoned")
            .clone()
            .ok_or_else(|| "Matter storage directory is not initialized yet.".to_owned())?;
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Could not create Matter storage directory: {e}"))?;
        let store_path = dir.join("controller-state.bin");
        let store = Arc::new(FileStore::new(&store_path));

        let paa_dir = dir.join("paa");
        let cd_dir = dir.join("cd");
        let trust = if paa_dir.is_dir() && (cd_dir.is_dir() || cd_dir.is_file()) {
            AttestationTrust::from_dirs(&paa_dir, &cd_dir)
                .map_err(|e| format!("Failed to load Matter PAA/CD roots: {e}"))?
        } else {
            AttestationTrust::example_device_roots()
        };

        let controller = MatterController::builder(store)
            .attestation_trust(trust)
            .build()
            .await
            .map_err(|e| format!("Could not start Matter controller: {e}"))?;

        if controller
            .fabrics()
            .await
            .map_err(|e| format!("Could not read Matter fabrics: {e}"))?
            .is_empty()
        {
            let now_unix = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|e| e.to_string())?
                .as_secs();
            controller
                .create_fabric(FabricConfig::new(
                    1,
                    1,
                    1,
                    (
                        MatterTime::from_unix_secs(now_unix.saturating_sub(3600)),
                        MatterTime::NO_EXPIRY,
                    ),
                ))
                .await
                .map_err(|e| format!("Could not initialize Matter fabric: {e}"))?;
        }

        *guard = Some(controller.clone());
        Ok(controller)
    }

    /// Commissions a Matter device onto Zuri's local fabric using a manual code or QR payload (`MT:...`).
    pub async fn pair_device(
        &self,
        setup_code: &str,
        label: Option<String>,
    ) -> Result<SmartLight, String> {
        let code = setup_code.trim();
        if code.is_empty() {
            return Err("Enter a Matter setup pairing code (11/21-digit or MT: QR code).".to_owned());
        }
        let clean_label = label
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());
        let controller = self.ensure_controller().await?;
        let info = controller
            .commission(code, clean_label.clone())
            .await
            .map_err(|e| format_matter_error(&e.to_string()))?;

        let mut light = light_from_node_info(&info, DEFAULT_ENDPOINT);
        if let Some(fresh) = self.read_node_state(&controller, info.node_id, DEFAULT_ENDPOINT).await {
            light.apply_probe_update(&fresh);
        }
        if let Some(name) = clean_label {
            light.custom_name = name;
        }
        Ok(light)
    }

    async fn read_node_state(
        &self,
        controller: &MatterController,
        node_id: u64,
        endpoint: u16,
    ) -> Option<SmartLight> {
        let node = controller.node(node_id);
        let paths = [
            ReadPath::cluster(endpoint, CLUSTER_ON_OFF),
            ReadPath::cluster(endpoint, CLUSTER_LEVEL_CONTROL),
            ReadPath::cluster(endpoint, CLUSTER_COLOR_CONTROL),
        ];
        let report = tokio::time::timeout(Duration::from_secs(4), node.read(&paths))
            .await
            .ok()?
            .ok()?;

        let mut is_on = false;
        let mut brightness = 100u8;
        let mut hue: Option<f64> = None;
        let mut sat: Option<f64> = None;
        let mut color_temperature = 2700u16;
        let mut current_mode = LightMode::White;

        for (path, val) in report {
            match (path.cluster, path.attribute, val) {
                (CLUSTER_ON_OFF, ATTR_ON_OFF, Value::Bool(b)) => is_on = b,
                (CLUSTER_LEVEL_CONTROL, ATTR_CURRENT_LEVEL, Value::Uint(lvl)) => {
                    brightness = ((lvl as f64 / 254.0) * 100.0).round().clamp(1.0, 100.0) as u8;
                }
                (CLUSTER_COLOR_CONTROL, ATTR_CURRENT_HUE, Value::Uint(h)) => {
                    hue = Some((h as f64 / 254.0) * 360.0);
                }
                (CLUSTER_COLOR_CONTROL, ATTR_CURRENT_SATURATION, Value::Uint(s)) => {
                    sat = Some((s as f64 / 254.0).clamp(0.0, 1.0));
                }
                (CLUSTER_COLOR_CONTROL, ATTR_COLOR_TEMP_MIREDS, Value::Uint(m)) if m > 0 => {
                    color_temperature = (1_000_000.0 / m as f64).round().clamp(2000.0, 6500.0) as u16;
                    current_mode = LightMode::Temperature;
                }
                _ => {}
            }
        }

        let color = if let (Some(h), Some(s)) = (hue, sat) {
            if s > 0.05 && current_mode != LightMode::Temperature {
                current_mode = LightMode::Color;
            }
            hsb_to_rgb(h, s, 1.0)
        } else {
            Rgb::WHITE
        };

        Some(SmartLight {
            protocol: LightProtocol::Matter,
            ip_address: format_matter_addr(node_id, endpoint),
            mac_address: format!("matter-{node_id}"),
            module_name: "Matter Light".to_owned(),
            is_online: true,
            is_on,
            brightness,
            color_temperature,
            color,
            current_mode,
            ..Default::default()
        })
    }

    async fn invoke(&self, addr: &str, cluster: u32, command: u32, fields: Value) -> bool {
        let Some((node_id, endpoint)) = parse_matter_addr(addr) else {
            return false;
        };
        let Ok(controller) = self.ensure_controller().await else {
            return false;
        };
        let path = CommandPath {
            endpoint,
            cluster,
            command,
        };
        controller.node(node_id).invoke(path, fields).await.is_ok()
    }
}

impl LightProvider for MatterProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Matter
    }

    fn protocol_name(&self) -> &'static str {
        "Matter"
    }

    fn discover(&self, _timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let Ok(controller) = self.ensure_controller().await else {
                return Vec::new();
            };
            let Ok(nodes) = controller.nodes().await else {
                return Vec::new();
            };
            let mut out = Vec::new();
            for info in nodes {
                let mut light = light_from_node_info(&info, DEFAULT_ENDPOINT);
                if let Some(fresh) = self
                    .read_node_state(&controller, info.node_id, DEFAULT_ENDPOINT)
                    .await
                {
                    light.apply_probe_update(&fresh);
                }
                out.push(light);
            }
            out
        })
    }

    fn query_device<'a>(&'a self, addr: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let (node_id, endpoint) = parse_matter_addr(addr)?;
            let controller = self.ensure_controller().await.ok()?;
            let mut light = self.read_node_state(&controller, node_id, endpoint).await?;
            if let Ok(nodes) = controller.nodes().await
                && let Some(info) = nodes.into_iter().find(|n| n.node_id == node_id)
                && let Some(label) = info.label
            {
                light.custom_name = label;
            }
            Some(light)
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let cmd = if is_on { CMD_ON } else { CMD_OFF };
        Box::pin(async move {
            self.invoke(ip, CLUSTER_ON_OFF, cmd, Value::Structure(Vec::new()))
                .await
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let level = ((f64::from(brightness_percent.clamp(1, 100)) / 100.0) * 254.0)
            .round()
            .clamp(1.0, 254.0) as u64;
        let fields = Value::Structure(vec![
            (matter_controller_tag(0), Value::Uint(level)),
            (matter_controller_tag(1), Value::Uint(0)),
            (matter_controller_tag(2), Value::Uint(0)),
            (matter_controller_tag(3), Value::Uint(0)),
        ]);
        Box::pin(async move {
            self.invoke(ip, CLUSTER_LEVEL_CONTROL, CMD_MOVE_TO_LEVEL_WITH_ON_OFF, fields)
                .await
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let mireds = (1_000_000.0 / f64::from(kelvin.max(1)))
            .round()
            .clamp(153.0, 500.0) as u64;
        let fields = Value::Structure(vec![
            (matter_controller_tag(0), Value::Uint(mireds)),
            (matter_controller_tag(1), Value::Uint(0)),
            (matter_controller_tag(2), Value::Uint(0)),
            (matter_controller_tag(3), Value::Uint(0)),
        ]);
        Box::pin(async move {
            self.invoke(ip, CLUSTER_COLOR_CONTROL, CMD_MOVE_TO_COLOR_TEMP, fields)
                .await
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let (h, s, _) = rgb_to_hsb(rgb);
        let hue = ((h / 360.0) * 254.0).round().clamp(0.0, 254.0) as u64;
        let sat = (s * 254.0).round().clamp(0.0, 254.0) as u64;
        let fields = Value::Structure(vec![
            (matter_controller_tag(0), Value::Uint(hue)),
            (matter_controller_tag(1), Value::Uint(sat)),
            (matter_controller_tag(2), Value::Uint(0)),
            (matter_controller_tag(3), Value::Uint(0)),
            (matter_controller_tag(4), Value::Uint(0)),
        ]);
        Box::pin(async move {
            self.invoke(ip, CLUSTER_COLOR_CONTROL, CMD_MOVE_TO_HUE_AND_SATURATION, fields)
                .await
        })
    }

    fn set_scene<'a>(
        &'a self,
        _ip: &'a str,
        _scene_id: u16,
        _speed: Option<u8>,
    ) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn set_speed<'a>(&'a self, _ip: &'a str, _speed: u8) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let _ = self
                .invoke(ip, CLUSTER_ON_OFF, CMD_TOGGLE, Value::Structure(Vec::new()))
                .await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            self.invoke(ip, CLUSTER_ON_OFF, CMD_TOGGLE, Value::Structure(Vec::new()))
                .await
        })
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

fn matter_controller_tag(n: u8) -> matter_codec::Tag {
    matter_codec::Tag::Context(n)
}

pub fn format_matter_addr(node_id: u64, endpoint: u16) -> String {
    if endpoint == DEFAULT_ENDPOINT {
        format!("{MATTER_PREFIX}{node_id}")
    } else {
        format!("{MATTER_PREFIX}{node_id}#{endpoint}")
    }
}

pub fn parse_matter_addr(addr: &str) -> Option<(u64, u16)> {
    let rest = addr.trim().strip_prefix(MATTER_PREFIX)?;
    let (id_str, ep_str) = match rest.split_once('#') {
        Some((n, e)) => (n, Some(e)),
        None => (rest, None),
    };
    let node_id = id_str.trim().parse::<u64>().ok()?;
    let endpoint = match ep_str {
        Some(e) => e.trim().parse::<u16>().ok()?,
        None => DEFAULT_ENDPOINT,
    };
    Some((node_id, endpoint))
}

fn light_from_node_info(info: &NodeInfo, endpoint: u16) -> SmartLight {
    let name = info
        .label
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("Matter Node {}", info.node_id));
    SmartLight {
        protocol: LightProtocol::Matter,
        ip_address: format_matter_addr(info.node_id, endpoint),
        mac_address: format!("matter-{}", info.node_id),
        custom_name: name,
        module_name: "Matter Device".to_owned(),
        is_online: true,
        is_on: false,
        brightness: 100,
        current_mode: LightMode::White,
        ..Default::default()
    }
}

fn format_matter_error(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("setup") && lower.contains("code") {
        "Invalid Matter setup code. Check the 11/21-digit code or MT: QR string.".to_owned()
    } else if lower.contains("trust") || lower.contains("attestation") {
        "Device attestation failed: add CSA production PAA/CD root certs under <data_dir>/matter/paa and /cd for certified devices.".to_owned()
    } else if lower.contains("timeout") || lower.contains("discover") {
        "Matter device was not found in pairing mode on the LAN. Enable multi-admin / pairing mode and ensure IPv6 mDNS is enabled.".to_owned()
    } else {
        raw.to_owned()
    }
}

/// Browses the LAN for both commissionable (`_matterc._udp.local.`) and already-commissioned
/// (`_matter._tcp.local.`) Matter devices so the Add Device pane can show nearby devices.
pub fn browse_matter_lan(timeout: Duration) -> Vec<MatterDiscoveredDevice> {
    let Ok(daemon) = mdns_sd::ServiceDaemon::new() else {
        return Vec::new();
    };
    let comm_rx = daemon.browse("_matterc._udp.local.").ok();
    let op_rx = daemon.browse("_matter._tcp.local.").ok();
    let mut found: Vec<MatterDiscoveredDevice> = Vec::new();

    let deadline = Instant::now() + timeout;
    while let Some(left) = deadline.checked_duration_since(Instant::now()) {
        let slice = left.min(Duration::from_millis(100));
        if let Some(rx) = &comm_rx
            && let Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) = rx.recv_timeout(slice)
        {
            upsert_discovered(&mut found, &svc, true);
        }
        if let Some(rx) = &op_rx
            && let Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) = rx.recv_timeout(slice)
        {
            upsert_discovered(&mut found, &svc, false);
        }
    }
    let _ = daemon.shutdown();
    found
}

fn upsert_discovered(
    found: &mut Vec<MatterDiscoveredDevice>,
    svc: &mdns_sd::ResolvedService,
    commissionable: bool,
) {
    let instance = svc
        .fullname
        .split("._matter")
        .next()
        .unwrap_or(&svc.fullname)
        .trim()
        .to_owned();
    let display_name = svc
        .get_property_val_str("DN")
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| instance.clone());
    let ip = svc
        .get_addresses()
        .iter()
        .next()
        .map(|a| a.to_string())
        .unwrap_or_default();
    let entry = MatterDiscoveredDevice {
        instance_name: instance.clone(),
        display_name,
        ip,
        commissionable,
    };
    match found.iter_mut().find(|d| d.instance_name == instance) {
        Some(existing) => *existing = entry,
        None => found.push(entry),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_and_parses_matter_addresses() {
        assert_eq!(format_matter_addr(42, 1), "matter:42");
        assert_eq!(format_matter_addr(42, 2), "matter:42#2");
        assert_eq!(parse_matter_addr("matter:42"), Some((42, 1)));
        assert_eq!(parse_matter_addr("matter:42#2"), Some((42, 2)));
        assert_eq!(parse_matter_addr("192.168.1.10"), None);
    }

    #[test]
    fn maps_matter_errors_to_helpful_messages() {
        assert!(format_matter_error("bad setup code").contains("11/21-digit"));
        assert!(format_matter_error("attestation error").contains("PAA/CD"));
    }
}
