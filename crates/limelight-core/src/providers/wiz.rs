use super::{BoxFuture, LightProvider, ipv4_broadcast_targets, udp_request_reply};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;
use tokio::task::JoinSet;

pub const WIZ_PORT: u16 = 38899;

#[derive(Debug, Default)]
pub struct WizProvider;

impl LightProvider for WizProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::WiZ
    }

    fn protocol_name(&self) -> &'static str {
        "WiZ Connected"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let mut discovered: HashMap<String, SmartLight> = HashMap::new();
            let bind_addr = SocketAddr::V4(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0));
            let Ok(socket) = UdpSocket::bind(bind_addr).await else {
                return Vec::new();
            };
            let _ = socket.set_broadcast(true);

            let payload = br#"{"method":"getPilot","params":{}}"#;
            for bcast in ipv4_broadcast_targets() {
                let target = SocketAddr::V4(SocketAddrV4::new(bcast, WIZ_PORT));
                let _ = socket.send_to(payload, target).await;
            }

            let deadline = Instant::now() + timeout;
            let mut buf = vec![0u8; 4096];
            while let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
                if remaining.is_zero() {
                    break;
                }
                match tokio::time::timeout(remaining, socket.recv_from(&mut buf)).await {
                    Ok(Ok((len, peer))) => {
                        let ip = peer.ip().to_string();
                        if let Ok(text) = std::str::from_utf8(&buf[..len])
                            && let Some(light) = parse_pilot_json(text, &ip)
                        {
                            discovered.entry(ip).or_insert(light);
                        }
                    }
                    _ => break,
                }
            }

            let mut set = JoinSet::new();
            for (_, mut light) in discovered {
                set.spawn(async move {
                    populate_system_config(&mut light).await;
                    light
                });
            }

            let mut results = Vec::new();
            while let Some(res) = set.join_next().await {
                if let Ok(light) = res {
                    results.push(light);
                }
            }
            results
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let mut reply = None;
            for _ in 0..2 {
                if let Some(pkt) = udp_request_reply(
                    ip,
                    WIZ_PORT,
                    br#"{"method":"getPilot","params":{}}"#,
                    Duration::from_millis(700),
                )
                .await
                {
                    reply = Some(pkt);
                    break;
                }
            }
            let reply = reply?;
            let text = std::str::from_utf8(&reply).ok()?;
            let mut light = parse_pilot_json(text, ip)?;
            populate_system_config(&mut light).await;
            Some(light)
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let body = json!({ "method": "setPilot", "params": { "state": is_on } });
        send_command(ip, body)
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let dimming = brightness_percent.clamp(10, 100);
        let body = json!({ "method": "setPilot", "params": { "dimming": dimming } });
        send_command(ip, body)
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let temp = kelvin.clamp(2200, 6500);
        let body = json!({ "method": "setPilot", "params": { "temp": temp } });
        send_command(ip, body)
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let body = json!({
            "method": "setPilot",
            "params": { "r": rgb.r, "g": rgb.g, "b": rgb.b }
        });
        send_command(ip, body)
    }

    fn set_scene<'a>(
        &'a self,
        ip: &'a str,
        scene_id: u16,
        speed: Option<u8>,
    ) -> BoxFuture<'a, bool> {
        let body = match speed {
            Some(s) => json!({
                "method": "setPilot",
                "params": { "sceneId": scene_id, "speed": s.clamp(10, 200) }
            }),
            None => json!({
                "method": "setPilot",
                "params": { "sceneId": scene_id }
            }),
        };
        send_command(ip, body)
    }

    fn set_speed<'a>(&'a self, ip: &'a str, speed: u8) -> BoxFuture<'a, bool> {
        let body = json!({
            "method": "setPilot",
            "params": { "speed": speed.clamp(10, 200) }
        });
        send_command(ip, body)
    }

    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        let body = json!({
            "method": "pulse",
            "params": { "delta": -50, "duration": 800 }
        });
        send_command(ip, body)
    }

    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        let body = json!({ "method": "reboot", "params": {} });
        send_command(ip, body)
    }
}

fn send_command<'a>(ip: &'a str, body: Value) -> BoxFuture<'a, bool> {
    Box::pin(async move {
        let Ok(payload) = serde_json::to_vec(&body) else {
            return false;
        };
        udp_request_reply(ip, WIZ_PORT, &payload, Duration::from_millis(800))
            .await
            .is_some()
    })
}

async fn populate_system_config(light: &mut SmartLight) {
    let Some(reply) = udp_request_reply(
        &light.ip_address,
        WIZ_PORT,
        br#"{"method":"getSystemConfig","params":{}}"#,
        Duration::from_millis(600),
    )
    .await
    else {
        return;
    };

    let Ok(doc) = serde_json::from_slice::<Value>(&reply) else {
        return;
    };
    let Some(result) = doc.get("result") else {
        return;
    };

    if let Some(module) = result.get("moduleName").and_then(Value::as_str) {
        light.module_name = module.to_owned();
    }
    if let Some(fw) = result.get("fwVersion").and_then(Value::as_str) {
        light.firmware_version = fw.to_owned();
    }
    if let Some(mac) = result.get("mac").and_then(Value::as_str) {
        light.mac_address = mac.to_owned();
    }
}

pub fn parse_pilot_json(json: &str, ip: &str) -> Option<SmartLight> {
    let doc: Value = serde_json::from_str(json).ok()?;
    let result = doc.get("result")?;

    let mut light = SmartLight {
        protocol: LightProtocol::WiZ,
        ip_address: ip.to_owned(),
        is_online: true,
        module_name: "WiZ Smart Light".to_owned(),
        ..Default::default()
    };

    if let Some(mac) = result.get("mac").and_then(Value::as_str) {
        light.mac_address = mac.to_owned();
    }
    if let Some(rssi) = result.get("rssi").and_then(Value::as_i64) {
        light.rssi = rssi as i32;
    }
    if let Some(state) = result.get("state").and_then(Value::as_bool) {
        light.is_on = state;
    }
    if let Some(dim) = result.get("dimming").and_then(Value::as_u64) {
        light.brightness = (dim as u8).clamp(1, 100);
    }
    if let Some(speed) = result.get("speed").and_then(Value::as_u64) {
        light.speed = (speed as u8).clamp(10, 200);
    }

    let mut has_scene = false;
    if let Some(scene_id) = result.get("sceneId").and_then(Value::as_u64) {
        light.current_scene_id = scene_id as u16;
        if light.current_scene_id > 0 {
            light.current_mode = LightMode::Scene;
            has_scene = true;
        }
    }

    let mut has_rgb = false;
    if let (Some(r), Some(g), Some(b)) = (
        result.get("r").and_then(Value::as_u64),
        result.get("g").and_then(Value::as_u64),
        result.get("b").and_then(Value::as_u64),
    ) {
        light.color = Rgb::new(r as u8, g as u8, b as u8);
        has_rgb = light.color != Rgb::BLACK;
    }

    if let Some(temp) = result.get("temp").and_then(Value::as_u64) {
        light.color_temperature = (temp as u16).clamp(2000, 6500);
        if !has_scene && !has_rgb {
            light.current_mode = LightMode::Temperature;
        }
    }

    if !has_scene && has_rgb && light.current_mode != LightMode::Temperature {
        light.current_mode = LightMode::Color;
    }

    Some(light)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_wiz_pilot_color_and_temperature_payloads() {
        let color_json = r#"{"method":"getPilot","result":{"mac":"a8bb50abcdef","rssi":-54,"state":true,"dimming":82,"r":124,"g":77,"b":255,"sceneId":0}}"#;
        let light = parse_pilot_json(color_json, "192.168.1.40").unwrap();
        assert!(light.is_on);
        assert_eq!(light.brightness, 82);
        assert_eq!(light.color, Rgb::new(124, 77, 255));
        assert_eq!(light.current_mode, LightMode::Color);
        assert_eq!(light.rssi, -54);

        let scene_json = r#"{"result":{"mac":"a8bb50abcdef","state":true,"dimming":60,"sceneId":6,"speed":120}}"#;
        let scene_light = parse_pilot_json(scene_json, "192.168.1.40").unwrap();
        assert_eq!(scene_light.current_mode, LightMode::Scene);
        assert_eq!(scene_light.current_scene_id, 6);
        assert_eq!(scene_light.scene_name(), "Cozy");
    }
}
