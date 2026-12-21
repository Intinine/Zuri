//! Shelly Gen1 (HTTP REST) and Gen2/Gen3 (Local JSON-RPC) driver.
//!
//! Discovers devices over mDNS (`_shelly._tcp.local.`) and probes Gen2+ RPC
//! endpoints (`/rpc/Shelly.GetDeviceInfo` + `/rpc/Light.GetStatus` / `/rpc/Switch.GetStatus`)
//! with automatic fallback to Gen1 (`/settings` + `/light/0` / `/color/0` / `/relay/0`).

use super::{BoxFuture, LightProvider, browse_mdns_ipv4};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::time::Duration;
use tokio::task::JoinSet;

#[derive(Debug, Clone)]
pub struct ShellyProvider {
    client: reqwest::Client,
}

impl Default for ShellyProvider {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(1500))
            .build()
            .unwrap_or_default();
        Self { client }
    }
}

impl ShellyProvider {
    async fn get_json(&self, url: &str) -> Option<Value> {
        let resp = self.client.get(url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        resp.json().await.ok()
    }

    async fn post_rpc(&self, ip: &str, method: &str, params: Value) -> bool {
        let url = format!("http://{}/rpc/{method}", ip.trim());
        match self.client.post(url).json(&params).send().await {
            Ok(resp) => resp.status().is_success(),
            Err(_) => false,
        }
    }

    async fn query_gen2(&self, ip: &str) -> Option<SmartLight> {
        let info = self
            .get_json(&format!("http://{}/rpc/Shelly.GetDeviceInfo", ip.trim()))
            .await?;
        let status = self
            .get_json(&format!("http://{}/rpc/Light.GetStatus?id=0", ip.trim()))
            .await
            .or(self
                .get_json(&format!("http://{}/rpc/RGBW.GetStatus?id=0", ip.trim()))
                .await)
            .or(self
                .get_json(&format!("http://{}/rpc/RGB.GetStatus?id=0", ip.trim()))
                .await)
            .or(self
                .get_json(&format!("http://{}/rpc/Switch.GetStatus?id=0", ip.trim()))
                .await)?;
        parse_shelly_gen2(&info, &status, ip.trim())
    }

    async fn query_gen1(&self, ip: &str) -> Option<SmartLight> {
        let settings = self
            .get_json(&format!("http://{}/settings", ip.trim()))
            .await?;
        let status = self
            .get_json(&format!("http://{}/light/0", ip.trim()))
            .await
            .or(self
                .get_json(&format!("http://{}/color/0", ip.trim()))
                .await)
            .or(self
                .get_json(&format!("http://{}/relay/0", ip.trim()))
                .await)?;
        parse_shelly_gen1(&settings, &status, ip.trim())
    }
}

impl LightProvider for ShellyProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Shelly
    }

    fn protocol_name(&self) -> &'static str {
        "Shelly"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let ips =
                tokio::task::spawn_blocking(move || browse_mdns_ipv4("_shelly._tcp.local.", timeout))
                    .await
                    .unwrap_or_default();
            let mut set = JoinSet::new();
            for ip in ips {
                let provider = self.clone();
                set.spawn(async move { provider.query_device(&ip.to_string()).await });
            }
            let mut found = Vec::new();
            while let Some(joined) = set.join_next().await {
                if let Ok(Some(device)) = joined {
                    found.push(device);
                }
            }
            found
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            if let Some(light) = self.query_gen2(ip).await {
                return Some(light);
            }
            self.query_gen1(ip).await
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            if self
                .post_rpc(ip, "Light.Set", json!({ "id": 0, "on": is_on }))
                .await
            {
                return true;
            }
            if self
                .post_rpc(ip, "Switch.Set", json!({ "id": 0, "on": is_on }))
                .await
            {
                return true;
            }
            let turn = if is_on { "on" } else { "off" };
            let url = format!("http://{}/light/0?turn={turn}", ip.trim());
            if self
                .client
                .get(&url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
            {
                return true;
            }
            let relay_url = format!("http://{}/relay/0?turn={turn}", ip.trim());
            self.client
                .get(&relay_url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let bri = brightness_percent.clamp(1, 100);
        Box::pin(async move {
            if self
                .post_rpc(ip, "Light.Set", json!({ "id": 0, "brightness": bri }))
                .await
            {
                return true;
            }
            let url = format!("http://{}/light/0?brightness={bri}", ip.trim());
            self.client
                .get(&url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let ct = kelvin.clamp(2700, 6500);
        Box::pin(async move {
            let url = format!("http://{}/light/0?temp={ct}", ip.trim());
            self.client
                .get(&url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            if self
                .post_rpc(
                    ip,
                    "RGB.Set",
                    json!({ "id": 0, "on": true, "rgb": [rgb.r, rgb.g, rgb.b] }),
                )
                .await
            {
                return true;
            }
            let url = format!(
                "http://{}/color/0?turn=on&red={}&green={}&blue={}",
                ip.trim(),
                rgb.r,
                rgb.g,
                rgb.b
            );
            self.client
                .get(&url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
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
            let _ = self.set_state(ip, false).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            self.set_state(ip, true).await
        })
    }

    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            if self.post_rpc(ip, "Shelly.Reboot", json!({})).await {
                return true;
            }
            let url = format!("http://{}/reboot", ip.trim());
            self.client
                .get(&url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
        })
    }
}

pub fn parse_shelly_gen2(info: &Value, status: &Value, ip: &str) -> Option<SmartLight> {
    let model = info.get("model")?.as_str()?;
    let name = info
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(model)
        .to_owned();
    let mac = info
        .get("mac")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let ver = info
        .get("ver")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let is_on = status
        .get("output")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let brightness = status
        .get("brightness")
        .and_then(Value::as_f64)
        .map(|b| b.round().clamp(1.0, 100.0) as u8)
        .unwrap_or(100);
    let (color, current_mode) = if let Some(arr) = status.get("rgb").and_then(Value::as_array)
        && arr.len() >= 3
    {
        (
            Rgb::new(
                arr[0].as_u64().unwrap_or(255) as u8,
                arr[1].as_u64().unwrap_or(255) as u8,
                arr[2].as_u64().unwrap_or(255) as u8,
            ),
            LightMode::Color,
        )
    } else {
        (Rgb::WHITE, LightMode::White)
    };

    Some(SmartLight {
        protocol: LightProtocol::Shelly,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: name,
        module_name: format!("Shelly {model}"),
        firmware_version: ver,
        is_online: true,
        is_on,
        brightness,
        color,
        current_mode,
        ..Default::default()
    })
}

pub fn parse_shelly_gen1(settings: &Value, status: &Value, ip: &str) -> Option<SmartLight> {
    let device = settings.get("device")?;
    let dtype = device.get("type")?.as_str()?;
    let mac = device
        .get("mac")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let name = settings
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(dtype)
        .to_owned();
    let ver = settings
        .get("fw")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let is_on = status.get("ison").and_then(Value::as_bool).unwrap_or(false);
    let brightness = status
        .get("brightness")
        .or_else(|| status.get("gain"))
        .and_then(Value::as_u64)
        .unwrap_or(100)
        .clamp(1, 100) as u8;
    let color = if status.get("red").is_some() {
        Rgb::new(
            status.get("red").and_then(Value::as_u64).unwrap_or(255) as u8,
            status.get("green").and_then(Value::as_u64).unwrap_or(255) as u8,
            status.get("blue").and_then(Value::as_u64).unwrap_or(255) as u8,
        )
    } else {
        Rgb::WHITE
    };
    let (color_temperature, current_mode) = if status.get("red").is_some() {
        (2700, LightMode::Color)
    } else if let Some(temp) = status.get("temp").and_then(Value::as_u64) {
        ((temp as u16).clamp(2000, 6500), LightMode::Temperature)
    } else {
        (2700, LightMode::White)
    };

    Some(SmartLight {
        protocol: LightProtocol::Shelly,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: name,
        module_name: format!("Shelly {dtype}"),
        firmware_version: ver,
        is_online: true,
        is_on,
        brightness,
        color_temperature,
        color,
        current_mode,
        ..Default::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_shelly_gen2_and_gen1_payloads() {
        let gen2_info: Value = serde_json::from_str(
            r#"{"name":"Desk Dimmer","model":"SHDM-2","mac":"AABBCCDDEEFF","ver":"1.4.2"}"#,
        )
        .unwrap();
        let gen2_status: Value =
            serde_json::from_str(r#"{"output":true,"brightness":55,"rgb":[10,120,255]}"#).unwrap();
        let g2 = parse_shelly_gen2(&gen2_info, &gen2_status, "192.168.1.60").unwrap();
        assert_eq!(g2.protocol, LightProtocol::Shelly);
        assert_eq!(g2.custom_name, "Desk Dimmer");
        assert!(g2.is_on);
        assert_eq!(g2.brightness, 55);
        assert_eq!(g2.color, Rgb::new(10, 120, 255));

        let gen1_settings: Value = serde_json::from_str(
            r#"{"name":"Hall Bulb","device":{"type":"SHBLB-1","mac":"112233445566"},"fw":"20230913"}"#,
        )
        .unwrap();
        let gen1_status: Value =
            serde_json::from_str(r#"{"ison":true,"brightness":80,"temp":3000}"#).unwrap();
        let g1 = parse_shelly_gen1(&gen1_settings, &gen1_status, "192.168.1.61").unwrap();
        assert_eq!(g1.custom_name, "Hall Bulb");
        assert_eq!(g1.brightness, 80);
        assert_eq!(g1.color_temperature, 3000);
        assert_eq!(g1.current_mode, LightMode::Temperature);
    }
}
