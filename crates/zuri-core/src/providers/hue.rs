use super::{BoxFuture, LightProvider, browse_mdns_ipv4};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, RwLock};
use std::time::Duration;

const HUE_DEVICE_TYPE: &str = "zuri#desktop";

#[derive(Clone, Debug)]
pub struct HuePairResult {
    pub bridge_ip: String,
    pub bridge_mac: String,
    pub app_key: String,
    pub lights: Vec<SmartLight>,
}

#[derive(Debug, Clone)]
pub struct HueProvider {
    client: reqwest::Client,
    /// Map of normalized bridge MAC (or bridge IP fallback) -> CLIP application key.
    keys: Arc<RwLock<HashMap<String, String>>>,
    /// Cached mapping of bridge IP -> normalized bridge MAC.
    ip_to_mac: Arc<RwLock<HashMap<String, String>>>,
}

impl Default for HueProvider {
    fn default() -> Self {
        // Hue Bridges serve CLIP v2 over HTTPS with a local self-signed certificate.
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(2000))
            .danger_accept_invalid_certs(true)
            .build()
            .unwrap_or_default();
        Self {
            client,
            keys: Arc::new(RwLock::new(HashMap::new())),
            ip_to_mac: Arc::new(RwLock::new(HashMap::new())),
        }
    }
}

impl HueProvider {
    /// Loads persisted bridge application keys (`mac_or_ip -> app_key`).
    pub fn set_keys(&self, keys: &BTreeMap<String, String>) {
        let mut map = self.keys.write().expect("hue keys lock poisoned");
        map.clear();
        for (k, v) in keys {
            let trimmed_k = k.trim();
            let trimmed_v = v.trim();
            if !trimmed_k.is_empty() && !trimmed_v.is_empty() {
                map.insert(normalize_key(trimmed_k), trimmed_v.to_owned());
            }
        }
    }

    fn key_for_bridge(&self, bridge_ip: &str, bridge_mac: Option<&str>) -> Option<String> {
        let keys = self.keys.read().expect("hue keys lock poisoned");
        if let Some(mac) = bridge_mac {
            let norm = SmartLight::normalized_mac(mac);
            if !norm.is_empty()
                && let Some(key) = keys.get(&norm)
            {
                return Some(key.clone());
            }
        }
        if let Some(cached_mac) = self
            .ip_to_mac
            .read()
            .expect("hue ip map lock poisoned")
            .get(bridge_ip)
            && let Some(key) = keys.get(cached_mac)
        {
            return Some(key.clone());
        }
        keys.get(&bridge_ip.to_ascii_lowercase()).cloned()
    }

    fn cache_bridge_mac(&self, bridge_ip: &str, mac: &str) {
        let norm = SmartLight::normalized_mac(mac);
        if !norm.is_empty() {
            self.ip_to_mac
                .write()
                .expect("hue ip map lock poisoned")
                .insert(bridge_ip.to_owned(), norm);
        }
    }

    async fn fetch_bridge_config(&self, bridge_ip: &str) -> Option<SmartLight> {
        let url = format!("http://{}/api/config", bridge_ip.trim());
        let resp = tokio::time::timeout(Duration::from_millis(1200), self.client.get(url).send())
            .await
            .ok()?
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let doc: Value = resp.json().await.ok()?;
        let bridge = parse_hue_bridge_config(&doc, bridge_ip)?;
        self.cache_bridge_mac(bridge_ip, &bridge.mac_address);
        Some(bridge)
    }

    async fn ensure_key_for_ip(&self, bridge_ip: &str) -> Option<(String, String)> {
        if let Some(key) = self.key_for_bridge(bridge_ip, None) {
            let mac = self
                .ip_to_mac
                .read()
                .expect("hue ip map lock poisoned")
                .get(bridge_ip)
                .cloned()
                .unwrap_or_default();
            return Some((key, mac));
        }
        let bridge = self.fetch_bridge_config(bridge_ip).await?;
        let key = self.key_for_bridge(bridge_ip, Some(&bridge.mac_address))?;
        Some((key, SmartLight::normalized_mac(&bridge.mac_address)))
    }

    async fn fetch_v2_lights(
        &self,
        bridge_ip: &str,
        bridge_mac: &str,
        app_key: &str,
    ) -> Result<Vec<SmartLight>, reqwest::StatusCode> {
        let url = format!("https://{}/clip/v2/resource/light", bridge_ip.trim());
        let resp = self
            .client
            .get(url)
            .header("hue-application-key", app_key)
            .send()
            .await
            .map_err(|_| reqwest::StatusCode::BAD_GATEWAY)?;
        if !resp.status().is_success() {
            return Err(resp.status());
        }
        let doc: Value = resp
            .json()
            .await
            .map_err(|_| reqwest::StatusCode::BAD_GATEWAY)?;
        Ok(parse_hue_v2_lights(&doc, bridge_ip, bridge_mac))
    }

    async fn put_light_state(&self, addr: &str, body: Value) -> bool {
        let (bridge_ip, Some(light_id)) = split_hue_addr(addr) else {
            return false;
        };
        let Some((app_key, _)) = self.ensure_key_for_ip(bridge_ip).await else {
            return false;
        };
        let url = format!(
            "https://{}/clip/v2/resource/light/{}",
            bridge_ip.trim(),
            light_id.trim()
        );
        match self
            .client
            .put(url)
            .header("hue-application-key", app_key)
            .json(&body)
            .send()
            .await
        {
            Ok(resp) => resp.status().is_success(),
            Err(_) => false,
        }
    }

    /// Pairs with a Hue Bridge (requires the physical link button to be pressed first).
    pub async fn pair_bridge(&self, raw_ip: &str) -> Result<HuePairResult, String> {
        let (bridge_ip, _) = split_hue_addr(raw_ip.trim());
        if bridge_ip.is_empty() {
            return Err("Missing Hue Bridge IP address.".to_owned());
        }
        let bridge_mac = self
            .fetch_bridge_config(bridge_ip)
            .await
            .map(|b| SmartLight::normalized_mac(&b.mac_address))
            .unwrap_or_default();

        let url = format!("http://{bridge_ip}/api");
        let resp = self
            .client
            .post(url)
            .json(&json!({ "devicetype": HUE_DEVICE_TYPE }))
            .send()
            .await
            .map_err(|e| format!("Could not reach Hue Bridge at {bridge_ip}: {e}"))?;
        let doc: Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid response from Hue Bridge: {e}"))?;
        let app_key = parse_hue_pair_response(&doc)?;

        let store_key = if !bridge_mac.is_empty() {
            bridge_mac.clone()
        } else {
            bridge_ip.to_ascii_lowercase()
        };
        self.keys
            .write()
            .expect("hue keys lock poisoned")
            .insert(store_key, app_key.clone());
        if !bridge_mac.is_empty() {
            self.cache_bridge_mac(bridge_ip, &bridge_mac);
        }

        let lights = self
            .fetch_v2_lights(bridge_ip, &bridge_mac, &app_key)
            .await
            .unwrap_or_default();

        Ok(HuePairResult {
            bridge_ip: bridge_ip.to_owned(),
            bridge_mac,
            app_key,
            lights,
        })
    }
}

impl LightProvider for HueProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::PhilipsHue
    }

    fn protocol_name(&self) -> &'static str {
        "Philips Hue"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        // Local mDNS only: bridges advertise `_hue._tcp.local.`, so discovery stays on the LAN.
        Box::pin(async move {
            let ips = tokio::task::spawn_blocking(move || browse_mdns_ipv4("_hue._tcp.local.", timeout))
                .await
                .unwrap_or_default();
            let mut results = Vec::new();
            for ip in ips {
                let ip_str = ip.to_string();
                let Some(bridge) = self.fetch_bridge_config(&ip_str).await else {
                    continue;
                };
                if let Some(app_key) = self.key_for_bridge(&ip_str, Some(&bridge.mac_address))
                    && let Ok(lights) = self
                        .fetch_v2_lights(&ip_str, &bridge.mac_address, &app_key)
                        .await
                    && !lights.is_empty()
                {
                    results.extend(lights);
                } else {
                    results.push(bridge);
                }
            }
            results
        })
    }

    fn query_device<'a>(&'a self, addr: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let (bridge_ip, maybe_light_id) = split_hue_addr(addr);
            if let Some(light_id) = maybe_light_id {
                let (app_key, bridge_mac) = self.ensure_key_for_ip(bridge_ip).await?;
                let url = format!(
                    "https://{}/clip/v2/resource/light/{}",
                    bridge_ip.trim(),
                    light_id.trim()
                );
                let resp = self
                    .client
                    .get(url)
                    .header("hue-application-key", app_key)
                    .send()
                    .await
                    .ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let doc: Value = resp.json().await.ok()?;
                let first = doc.get("data")?.as_array()?.first()?;
                parse_hue_v2_light(first, bridge_ip, &bridge_mac)
            } else {
                self.fetch_bridge_config(bridge_ip).await
            }
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        Box::pin(async move { self.put_light_state(ip, json!({ "on": { "on": is_on } })).await })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let bri = brightness_percent.clamp(1, 100);
        Box::pin(async move {
            self.put_light_state(ip, json!({ "dimming": { "brightness": bri } }))
                .await
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let mirek = kelvin_to_mirek(kelvin);
        Box::pin(async move {
            self.put_light_state(ip, json!({ "color_temperature": { "mirek": mirek } }))
                .await
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let (x, y) = rgb_to_xy(rgb);
        Box::pin(async move {
            self.put_light_state(ip, json!({ "color": { "xy": { "x": x, "y": y } } }))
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
            self.put_light_state(ip, json!({ "alert": { "action": "breathe" } }))
                .await
        })
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

pub fn split_hue_addr(addr: &str) -> (&str, Option<&str>) {
    match addr.split_once('#') {
        Some((ip, id)) if !id.trim().is_empty() => (ip.trim(), Some(id.trim())),
        _ => (addr.trim(), None),
    }
}

fn normalize_key(raw: &str) -> String {
    let mac = SmartLight::normalized_mac(raw);
    if mac.len() == 12 {
        mac
    } else {
        raw.trim().to_ascii_lowercase()
    }
}

pub fn kelvin_to_mirek(kelvin: u16) -> u16 {
    (1_000_000.0 / f64::from(kelvin.max(1)))
        .round()
        .clamp(153.0, 500.0) as u16
}

pub fn mirek_to_kelvin(mirek: u64) -> u16 {
    (1_000_000.0 / f64::from(mirek.max(1) as u32))
        .round()
        .clamp(2000.0, 6500.0) as u16
}

/// Converts sRGB (0..=255) to CIE 1931 xy chromaticity using Wide RGB D65.
pub fn rgb_to_xy(rgb: Rgb) -> (f64, f64) {
    let linear = |c: u8| {
        let v = f64::from(c) / 255.0;
        if v > 0.04045 {
            ((v + 0.055) / 1.055).powf(2.4)
        } else {
            v / 12.92
        }
    };
    let r = linear(rgb.r);
    let g = linear(rgb.g);
    let b = linear(rgb.b);

    let x_big = r * 0.664511 + g * 0.154324 + b * 0.162028;
    let y_big = r * 0.283881 + g * 0.668433 + b * 0.047685;
    let z_big = r * 0.000088 + g * 0.072310 + b * 0.986039;

    let sum = x_big + y_big + z_big;
    if sum <= f64::EPSILON {
        return (0.3127, 0.3290); // D65 white point
    }
    (
        (x_big / sum).clamp(0.0, 1.0),
        (y_big / sum).clamp(0.0, 1.0),
    )
}

/// Converts CIE 1931 xy chromaticity + brightness (0.0..=1.0) back to sRGB.
pub fn xy_to_rgb(x: f64, y: f64, brightness: f64) -> Rgb {
    if y <= f64::EPSILON {
        return Rgb::WHITE;
    }
    let z = (1.0 - x - y).max(0.0);
    let y_big = brightness.clamp(0.0, 1.0);
    let x_big = (y_big / y) * x;
    let z_big = (y_big / y) * z;

    let mut r = x_big * 1.656492 - y_big * 0.354851 - z_big * 0.255038;
    let mut g = -x_big * 0.707196 + y_big * 1.655397 + z_big * 0.036152;
    let mut b = x_big * 0.051713 - y_big * 0.121364 + z_big * 1.011530;

    let max_c = r.max(g).max(b);
    if max_c > 1.0 {
        r /= max_c;
        g /= max_c;
        b /= max_c;
    }

    let gamma = |c: f64| {
        let v = c.clamp(0.0, 1.0);
        let s = if v <= 0.0031308 {
            12.92 * v
        } else {
            1.055 * v.powf(1.0 / 2.4) - 0.055
        };
        (s * 255.0).round().clamp(0.0, 255.0) as u8
    };

    Rgb::new(gamma(r), gamma(g), gamma(b))
}

pub fn parse_hue_pair_response(doc: &Value) -> Result<String, String> {
    let first = doc
        .as_array()
        .and_then(|arr| arr.first())
        .ok_or_else(|| "Unexpected pairing response from Hue Bridge.".to_owned())?;
    if let Some(username) = first
        .get("success")
        .and_then(|s| s.get("username"))
        .and_then(Value::as_str)
    {
        return Ok(username.to_owned());
    }
    if let Some(err) = first.get("error") {
        let err_type = err.get("type").and_then(Value::as_u64).unwrap_or(0);
        if err_type == 101 {
            return Err("Press the link button on your Hue Bridge, then try pairing again.".to_owned());
        }
        let desc = err
            .get("description")
            .and_then(Value::as_str)
            .unwrap_or("Hue Bridge rejected pairing.");
        return Err(desc.to_owned());
    }
    Err("Hue Bridge pairing failed.".to_owned())
}

pub fn parse_hue_v2_lights(root: &Value, bridge_ip: &str, bridge_mac: &str) -> Vec<SmartLight> {
    let Some(items) = root.get("data").and_then(Value::as_array) else {
        return Vec::new();
    };
    items
        .iter()
        .filter_map(|item| parse_hue_v2_light(item, bridge_ip, bridge_mac))
        .collect()
}

pub fn parse_hue_v2_light(item: &Value, bridge_ip: &str, bridge_mac: &str) -> Option<SmartLight> {
    let id = item.get("id")?.as_str()?;
    let name = item
        .get("metadata")
        .and_then(|m| m.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("Hue Light")
        .to_owned();
    let is_on = item
        .get("on")
        .and_then(|o| o.get("on"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let brightness = item
        .get("dimming")
        .and_then(|d| d.get("brightness"))
        .and_then(Value::as_f64)
        .map(|b| b.round().clamp(1.0, 100.0) as u8)
        .unwrap_or(100);

    let mut current_mode = LightMode::White;
    let mut color_temperature = 2700u16;
    if let Some(ct) = item.get("color_temperature")
        && ct.get("mirek_valid").and_then(Value::as_bool).unwrap_or(true)
        && let Some(mirek) = ct.get("mirek").and_then(Value::as_u64)
    {
        color_temperature = mirek_to_kelvin(mirek);
        current_mode = LightMode::Temperature;
    }

    let mut color = Rgb::WHITE;
    if let Some(xy) = item.get("color").and_then(|c| c.get("xy"))
        && let (Some(x), Some(y)) = (xy.get("x").and_then(Value::as_f64), xy.get("y").and_then(Value::as_f64))
    {
        color = xy_to_rgb(x, y, 1.0);
        if current_mode != LightMode::Temperature {
            current_mode = LightMode::Color;
        }
    }

    let norm_mac = SmartLight::normalized_mac(bridge_mac);
    let unique_mac = if norm_mac.is_empty() {
        id.to_owned()
    } else {
        format!("{norm_mac}:{id}")
    };

    Some(SmartLight {
        protocol: LightProtocol::PhilipsHue,
        ip_address: format!("{bridge_ip}#{id}"),
        mac_address: unique_mac,
        custom_name: name,
        module_name: "Philips Hue Light".to_owned(),
        is_online: true,
        is_on,
        brightness,
        color_temperature,
        color,
        current_mode,
        ..Default::default()
    })
}

pub fn parse_hue_bridge_config(doc: &Value, ip: &str) -> Option<SmartLight> {
    let name = doc.get("name")?.as_str()?.to_owned();
    let _model = doc.get("modelid")?.as_str()?;
    let mac = doc
        .get("mac")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let sw = doc
        .get("swversion")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();

    Some(SmartLight {
        protocol: LightProtocol::PhilipsHue,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: name,
        module_name: "Philips Hue Bridge".to_owned(),
        firmware_version: sw,
        is_online: true,
        is_on: true,
        brightness: 100,
        current_mode: LightMode::White,
        ..Default::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hue_bridge_config_json() {
        let doc: Value = serde_json::from_str(
            r#"{"name":"Hue Bridge","modelid":"BSB002","mac":"00:17:88:aa:bb:cc","swversion":"1965053040"}"#,
        )
        .unwrap();
        let bridge = parse_hue_bridge_config(&doc, "192.168.1.2").unwrap();
        assert_eq!(bridge.protocol, LightProtocol::PhilipsHue);
        assert_eq!(bridge.custom_name, "Hue Bridge");
        assert_eq!(bridge.firmware_version, "1965053040");
    }

    #[test]
    fn splits_bridge_and_light_addresses() {
        assert_eq!(split_hue_addr("192.168.1.2"), ("192.168.1.2", None));
        assert_eq!(
            split_hue_addr("192.168.1.2#abc-123"),
            ("192.168.1.2", Some("abc-123"))
        );
    }

    #[test]
    fn parses_hue_pair_response_variants() {
        let ok: Value = serde_json::from_str(r#"[{"success":{"username":"abc123key"}}]"#).unwrap();
        assert_eq!(parse_hue_pair_response(&ok).unwrap(), "abc123key");

        let btn: Value = serde_json::from_str(
            r#"[{"error":{"type":101,"address":"","description":"link button not pressed"}}]"#,
        )
        .unwrap();
        assert!(parse_hue_pair_response(&btn).unwrap_err().contains("link button"));
    }

    #[test]
    fn parses_hue_v2_lights_payload() {
        let doc: Value = serde_json::from_str(
            r#"{"data":[{
                "id":"light-uuid-1",
                "metadata":{"name":"Desk Lamp"},
                "on":{"on":true},
                "dimming":{"brightness":64.4},
                "color_temperature":{"mirek":370,"mirek_valid":true},
                "color":{"xy":{"x":0.45,"y":0.41}}
            }]}"#,
        )
        .unwrap();
        let lights = parse_hue_v2_lights(&doc, "192.168.1.2", "00:17:88:aa:bb:cc");
        assert_eq!(lights.len(), 1);
        assert_eq!(lights[0].ip_address, "192.168.1.2#light-uuid-1");
        assert_eq!(lights[0].custom_name, "Desk Lamp");
        assert!(lights[0].is_on);
        assert_eq!(lights[0].brightness, 64);
        assert_eq!(lights[0].color_temperature, mirek_to_kelvin(370));
    }

    #[test]
    fn converts_rgb_xy_and_mirek_cleanly() {
        let (x, y) = rgb_to_xy(Rgb::new(255, 0, 0));
        assert!(x > 0.6 && y > 0.25 && y < 0.4);
        let back = xy_to_rgb(x, y, 1.0);
        assert!(back.r > 200 && back.g < 80 && back.b < 80);
        assert_eq!(kelvin_to_mirek(2000), 500);
        assert_eq!(kelvin_to_mirek(6500), 154);
    }
}
