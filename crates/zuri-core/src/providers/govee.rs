//! Govee Local LAN API driver (`UDP 4001/4002/4003`).
//!
//! Devices with LAN Control enabled respond to multicast scan messages sent to
//! `239.255.255.250:4001` on local port `4002`, and accept unicast JSON control
//! and `devStatus` commands on port `4003`.

use super::{BoxFuture, LightProvider};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;

pub const GOVEE_MCAST_ADDR: Ipv4Addr = Ipv4Addr::new(239, 255, 255, 250);
pub const GOVEE_SCAN_PORT: u16 = 4001;
pub const GOVEE_LISTEN_PORT: u16 = 4002;
pub const GOVEE_CMD_PORT: u16 = 4003;

#[derive(Debug, Default)]
pub struct GoveeProvider;

impl GoveeProvider {
    async fn send_cmd(&self, ip: &str, payload: Value) -> bool {
        let Ok(addr) = ip.trim().parse::<IpAddr>() else {
            return false;
        };
        let target = SocketAddr::new(addr, GOVEE_CMD_PORT);
        let Ok(socket) = UdpSocket::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0)).await else {
            return false;
        };
        let Ok(bytes) = serde_json::to_vec(&payload) else {
            return false;
        };
        socket.send_to(&bytes, target).await.is_ok()
    }

    async fn query_status(&self, ip: &str, timeout: Duration) -> Option<SmartLight> {
        let addr: IpAddr = ip.trim().parse().ok()?;
        let target = SocketAddr::new(addr, GOVEE_CMD_PORT);
        let socket = UdpSocket::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, GOVEE_LISTEN_PORT))
            .await
            .or_else(|_| {
                std::net::UdpSocket::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0))
                    .and_then(|s| {
                        s.set_nonblocking(true)?;
                        UdpSocket::from_std(s)
                    })
            })
            .ok()?;

        let req = serde_json::to_vec(&json!({
            "msg": { "cmd": "devStatus", "data": {} }
        }))
        .ok()?;
        socket.send_to(&req, target).await.ok()?;

        let mut buf = vec![0u8; 4096];
        let deadline = Instant::now() + timeout;
        while let Some(left) = deadline.checked_duration_since(Instant::now()) {
            let Ok(Ok((len, src))) = tokio::time::timeout(left, socket.recv_from(&mut buf)).await
            else {
                break;
            };
            if src.ip() != addr {
                continue;
            }
            if let Ok(doc) = serde_json::from_slice::<Value>(&buf[..len])
                && let Some(light) = parse_govee_status(&doc, ip.trim())
            {
                return Some(light);
            }
        }
        None
    }
}

impl LightProvider for GoveeProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Govee
    }

    fn protocol_name(&self) -> &'static str {
        "Govee LAN"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let Ok(socket) =
                UdpSocket::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, GOVEE_LISTEN_PORT)).await
            else {
                return Vec::new();
            };
            let _ = socket.join_multicast_v4(GOVEE_MCAST_ADDR, Ipv4Addr::UNSPECIFIED);

            let Ok(payload) = serde_json::to_vec(&json!({
                "msg": { "cmd": "scan", "data": { "account_topic": "reserve" } }
            })) else {
                return Vec::new();
            };
            let mcast_target = SocketAddrV4::new(GOVEE_MCAST_ADDR, GOVEE_SCAN_PORT);
            let _ = socket.send_to(&payload, mcast_target).await;

            let mut found: HashMap<String, SmartLight> = HashMap::new();
            let mut buf = vec![0u8; 4096];
            let deadline = Instant::now() + timeout;
            while let Some(left) = deadline.checked_duration_since(Instant::now()) {
                match tokio::time::timeout(left, socket.recv_from(&mut buf)).await {
                    Ok(Ok((len, src))) => {
                        if let Ok(doc) = serde_json::from_slice::<Value>(&buf[..len])
                            && let Some(light) = parse_govee_scan(&doc, &src.ip().to_string())
                        {
                            found.insert(light.ip_address.clone(), light);
                        }
                    }
                    _ => break,
                }
            }
            found.into_values().collect()
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move { self.query_status(ip, Duration::from_millis(1200)).await })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let val = if is_on { 1 } else { 0 };
        Box::pin(async move {
            self.send_cmd(
                ip,
                json!({ "msg": { "cmd": "turn", "data": { "value": val } } }),
            )
            .await
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let val = brightness_percent.clamp(1, 100);
        Box::pin(async move {
            self.send_cmd(
                ip,
                json!({ "msg": { "cmd": "brightness", "data": { "value": val } } }),
            )
            .await
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let ct = kelvin.clamp(2000, 9000);
        Box::pin(async move {
            self.send_cmd(
                ip,
                json!({
                    "msg": {
                        "cmd": "colorwc",
                        "data": {
                            "color": { "r": 0, "g": 0, "b": 0 },
                            "colorTemInKelvin": ct
                        }
                    }
                }),
            )
            .await
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            self.send_cmd(
                ip,
                json!({
                    "msg": {
                        "cmd": "colorwc",
                        "data": {
                            "color": { "r": rgb.r, "g": rgb.g, "b": rgb.b },
                            "colorTemInKelvin": 0
                        }
                    }
                }),
            )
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
            let _ = self.set_state(ip, false).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            self.set_state(ip, true).await
        })
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

pub fn parse_govee_scan(doc: &Value, fallback_ip: &str) -> Option<SmartLight> {
    let msg = doc.get("msg")?;
    if msg.get("cmd").and_then(Value::as_str) != Some("scan") {
        return None;
    }
    let data = msg.get("data")?;
    let ip = data
        .get("ip")
        .and_then(Value::as_str)
        .unwrap_or(fallback_ip)
        .trim()
        .to_owned();
    let device_id = data
        .get("device")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let sku = data
        .get("sku")
        .and_then(Value::as_str)
        .unwrap_or("Govee Light")
        .to_owned();
    let ver = data
        .get("wifiVersionSoft")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();

    Some(SmartLight {
        protocol: LightProtocol::Govee,
        ip_address: ip,
        mac_address: device_id,
        module_name: sku,
        firmware_version: ver,
        is_online: true,
        is_on: false,
        brightness: 100,
        current_mode: LightMode::Color,
        ..Default::default()
    })
}

pub fn parse_govee_status(doc: &Value, ip: &str) -> Option<SmartLight> {
    let msg = doc.get("msg")?;
    if msg.get("cmd").and_then(Value::as_str) != Some("devStatus") {
        return None;
    }
    let data = msg.get("data")?;
    let is_on = data.get("onOff").and_then(Value::as_u64).unwrap_or(0) != 0;
    let brightness = data
        .get("brightness")
        .and_then(Value::as_u64)
        .unwrap_or(100)
        .clamp(1, 100) as u8;
    let ct = data
        .get("colorTemInKelvin")
        .and_then(Value::as_u64)
        .unwrap_or(0) as u16;
    let color = data
        .get("color")
        .map(|c| {
            Rgb::new(
                c.get("r").and_then(Value::as_u64).unwrap_or(255) as u8,
                c.get("g").and_then(Value::as_u64).unwrap_or(255) as u8,
                c.get("b").and_then(Value::as_u64).unwrap_or(255) as u8,
            )
        })
        .unwrap_or(Rgb::WHITE);

    let (current_mode, color_temperature) = if ct >= 2000 {
        (LightMode::Temperature, ct.clamp(2000, 9000))
    } else {
        (LightMode::Color, 2700)
    };

    Some(SmartLight {
        protocol: LightProtocol::Govee,
        ip_address: ip.to_owned(),
        module_name: "Govee Light".to_owned(),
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
    fn parses_govee_scan_and_status_packets() {
        let scan: Value = serde_json::from_str(
            r#"{"msg":{"cmd":"scan","data":{"ip":"192.168.1.50","device":"1F:2E:3D:4C:5B:6A","sku":"H6076","wifiVersionSoft":"1.02.03"}}}"#,
        )
        .unwrap();
        let light = parse_govee_scan(&scan, "192.168.1.99").unwrap();
        assert_eq!(light.protocol, LightProtocol::Govee);
        assert_eq!(light.ip_address, "192.168.1.50");
        assert_eq!(light.mac_address, "1F:2E:3D:4C:5B:6A");
        assert_eq!(light.module_name, "H6076");

        let status: Value = serde_json::from_str(
            r#"{"msg":{"cmd":"devStatus","data":{"onOff":1,"brightness":75,"color":{"r":255,"g":64,"b":32},"colorTemInKelvin":0}}}"#,
        )
        .unwrap();
        let st = parse_govee_status(&status, "192.168.1.50").unwrap();
        assert!(st.is_on);
        assert_eq!(st.brightness, 75);
        assert_eq!(st.color, Rgb::new(255, 64, 32));
        assert_eq!(st.current_mode, LightMode::Color);
    }
}
