//! Tasmota local HTTP JSON API driver (`/cm?cmnd=...`).
//!
//! Devices are added by IP or probed via `UniversalLightService`.

use super::{BoxFuture, LightProvider};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct TasmotaProvider {
    client: reqwest::Client,
}

impl Default for TasmotaProvider {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(1200))
            .build()
            .unwrap_or_default();
        Self { client }
    }
}

impl TasmotaProvider {
    async fn send_cmnd(&self, ip: &str, cmnd: &str) -> Option<Value> {
        let url = format!("http://{}/cm?cmnd={cmnd}", ip.trim());
        let resp = self.client.get(url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        resp.json().await.ok()
    }
}

impl LightProvider for TasmotaProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Tasmota
    }

    fn protocol_name(&self) -> &'static str {
        "Tasmota"
    }

    fn discover(&self, _timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        // Tasmota does not broadcast a single standard discovery packet; add by IP or probe.
        Box::pin(async { Vec::new() })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let doc = self.send_cmnd(ip, "Status%200").await?;
            parse_tasmota_status(&doc, ip.trim())
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let arg = if is_on { "ON" } else { "OFF" };
        Box::pin(async move { self.send_cmnd(ip, &format!("Power%20{arg}")).await.is_some() })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let val = brightness_percent.clamp(1, 100);
        Box::pin(async move {
            self.send_cmnd(ip, &format!("Dimmer%20{val}"))
                .await
                .is_some()
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let mirek = (1_000_000.0 / f64::from(kelvin.max(1)))
            .round()
            .clamp(153.0, 500.0) as u16;
        Box::pin(async move {
            self.send_cmnd(ip, &format!("CT%20{mirek}"))
                .await
                .is_some()
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let hex = format!("{:02X}{:02X}{:02X}", rgb.r, rgb.g, rgb.b);
        Box::pin(async move {
            self.send_cmnd(ip, &format!("Color%20{hex}"))
                .await
                .is_some()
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
        Box::pin(async move { self.send_cmnd(ip, "Power%20BLINK").await.is_some() })
    }

    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move { self.send_cmnd(ip, "Restart%201").await.is_some() })
    }
}

pub fn parse_tasmota_status(root: &Value, ip: &str) -> Option<SmartLight> {
    let status = root.get("Status")?;
    let sts = root.get("StatusSTS")?;
    let name = status
        .get("DeviceName")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            status
                .get("FriendlyName")
                .and_then(Value::as_array)
                .and_then(|a| a.first())
                .and_then(Value::as_str)
        })
        .unwrap_or("Tasmota Device")
        .to_owned();
    let ver = root
        .get("StatusFWR")
        .and_then(|f| f.get("Version"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let mac = root
        .get("StatusNET")
        .and_then(|n| n.get("Mac"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let is_on = sts
        .get("POWER")
        .or_else(|| sts.get("POWER1"))
        .and_then(Value::as_str)
        .is_some_and(|p| p.eq_ignore_ascii_case("ON"));
    let brightness = sts
        .get("Dimmer")
        .and_then(Value::as_u64)
        .unwrap_or(100)
        .clamp(1, 100) as u8;
    let color = sts
        .get("Color")
        .and_then(Value::as_str)
        .and_then(parse_tasmota_hex_rgb)
        .unwrap_or(Rgb::WHITE);
    let (color_temperature, current_mode) = if let Some(ct) = sts.get("CT").and_then(Value::as_u64) {
        let kelvin = (1_000_000.0 / f64::from(ct.max(1) as u32))
            .round()
            .clamp(2000.0, 6500.0) as u16;
        (kelvin, LightMode::Temperature)
    } else if sts.get("Color").is_some() {
        (2700, LightMode::Color)
    } else {
        (2700, LightMode::White)
    };

    Some(SmartLight {
        protocol: LightProtocol::Tasmota,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: name,
        module_name: "Tasmota".to_owned(),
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

fn parse_tasmota_hex_rgb(raw: &str) -> Option<Rgb> {
    let hex = raw.split(',').next()?.trim();
    if hex.len() < 6 {
        return None;
    }
    let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
    let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
    let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
    Some(Rgb::new(r, g, b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tasmota_status0_json() {
        let doc: Value = serde_json::from_str(
            r#"{
                "Status":{"DeviceName":"Office Lamp","FriendlyName":["Office Lamp"]},
                "StatusFWR":{"Version":"14.2.0"},
                "StatusNET":{"Mac":"AA:BB:CC:DD:EE:FF"},
                "StatusSTS":{"POWER":"ON","Dimmer":65,"Color":"FF330000","CT":333}
            }"#,
        )
        .unwrap();
        let light = parse_tasmota_status(&doc, "192.168.1.70").unwrap();
        assert_eq!(light.protocol, LightProtocol::Tasmota);
        assert_eq!(light.custom_name, "Office Lamp");
        assert!(light.is_on);
        assert_eq!(light.brightness, 65);
        assert_eq!(light.color, Rgb::new(255, 51, 0));
        assert_eq!(light.firmware_version, "14.2.0");
    }
}
