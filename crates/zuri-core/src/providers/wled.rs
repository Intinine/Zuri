use super::{BoxFuture, LightProvider, browse_mdns_ipv4};
use crate::color::{Rgb, kelvin_to_rgb};
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::time::Duration;
use tokio::task::JoinSet;

#[derive(Debug, Clone)]
pub struct WledProvider {
    client: reqwest::Client,
}

impl Default for WledProvider {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(1200))
            .build()
            .unwrap_or_default();
        Self { client }
    }
}

impl WledProvider {
    async fn post_json(&self, ip: &str, body: Value) -> bool {
        let url = format!("http://{}/json/state", ip.trim());
        match self.client.post(url).json(&body).send().await {
            Ok(resp) => resp.status().is_success(),
            Err(_) => false,
        }
    }
}

impl LightProvider for WledProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::WLED
    }

    fn protocol_name(&self) -> &'static str {
        "WLED Lightstrip"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        // Local mDNS only: WLED controllers advertise `_wled._tcp.local.`.
        Box::pin(async move {
            let ips = tokio::task::spawn_blocking(move || browse_mdns_ipv4("_wled._tcp.local.", timeout))
                .await
                .unwrap_or_default();
            let mut set = JoinSet::new();
            for ip in ips {
                let provider = self.clone();
                set.spawn(async move { provider.query_device(&ip.to_string()).await });
            }
            let mut devices = Vec::new();
            while let Some(joined) = set.join_next().await {
                if let Ok(Some(device)) = joined {
                    devices.push(device);
                }
            }
            devices
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let url = format!("http://{}/json", ip.trim());
            let resp = self.client.get(url).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let doc: Value = resp.json().await.ok()?;
            parse_wled_json(&doc, ip)
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        Box::pin(async move { self.post_json(ip, json!({ "on": is_on })).await })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let bri = ((f64::from(brightness_percent) / 100.0) * 255.0)
            .round()
            .clamp(1.0, 255.0) as u8;
        Box::pin(async move { self.post_json(ip, json!({ "bri": bri })).await })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let rgb = kelvin_to_rgb(kelvin);
        self.set_rgb_color(ip, rgb)
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            self.post_json(ip, json!({ "seg": [{ "col": [[rgb.r, rgb.g, rgb.b]] }] }))
                .await
        })
    }

    fn set_scene<'a>(
        &'a self,
        ip: &'a str,
        scene_id: u16,
        speed: Option<u8>,
    ) -> BoxFuture<'a, bool> {
        let fx = scene_id.min(117);
        let sx = speed.unwrap_or(128);
        Box::pin(async move {
            self.post_json(ip, json!({ "seg": [{ "fx": fx, "sx": sx }] }))
                .await
        })
    }

    fn set_speed<'a>(&'a self, ip: &'a str, speed: u8) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            self.post_json(ip, json!({ "seg": [{ "sx": speed }] }))
                .await
        })
    }

    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            self.post_json(ip, json!({ "seg": [{ "fx": 1, "sx": 200 }] }))
                .await
        })
    }

    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move { self.post_json(ip, json!({ "rb": true })).await })
    }
}

pub fn parse_wled_json(root: &Value, ip: &str) -> Option<SmartLight> {
    let info = root.get("info")?;
    let state = root.get("state")?;

    let name = info
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("WLED Lightstrip")
        .to_owned();
    let ver = info
        .get("ver")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let mac = info
        .get("mac")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();

    let is_on = state.get("on").and_then(Value::as_bool).unwrap_or(false);
    let bri_255 = state.get("bri").and_then(Value::as_u64).unwrap_or(255) as f64;
    let brightness = ((bri_255 / 255.0) * 100.0).round().clamp(1.0, 100.0) as u8;

    let mut color = Rgb::WHITE;
    if let Some(first_seg) = state
        .get("seg")
        .and_then(Value::as_array)
        .and_then(|s| s.first())
        && let Some(primary) = first_seg
            .get("col")
            .and_then(Value::as_array)
            .and_then(|c| c.first())
            .and_then(Value::as_array)
        && primary.len() >= 3
    {
        color = Rgb::new(
            primary[0].as_u64().unwrap_or(255) as u8,
            primary[1].as_u64().unwrap_or(255) as u8,
            primary[2].as_u64().unwrap_or(255) as u8,
        );
    }

    Some(SmartLight {
        protocol: LightProtocol::WLED,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: name,
        module_name: "WLED Lightstrip Controller".to_owned(),
        firmware_version: ver,
        is_online: true,
        is_on,
        brightness,
        color,
        current_mode: LightMode::Color,
        ..Default::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_wled_info_and_state_json() {
        let doc: Value = serde_json::from_str(
            r#"{
              "info": {"name":"Desk Strip","ver":"0.14.4","mac":"aabbccddeeff"},
              "state": {"on":true,"bri":128,"seg":[{"col":[[0,200,255]]}]}
            }"#,
        )
        .unwrap();
        let light = parse_wled_json(&doc, "192.168.1.90").unwrap();
        assert_eq!(light.custom_name, "Desk Strip");
        assert_eq!(light.firmware_version, "0.14.4");
        assert_eq!(light.brightness, 50);
        assert_eq!(light.color, Rgb::new(0, 200, 255));
    }
}
