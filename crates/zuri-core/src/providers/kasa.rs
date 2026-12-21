//! TP-Link Kasa local LAN protocol driver (`UDP/TCP 9999` XOR autokey JSON).
//!
//! Discovery broadcasts encrypted `{"system":{"get_sysinfo":{}}}` on UDP port `9999`
//! (no length header). Control and state queries use TCP port `9999` with a 4-byte
//! big-endian length prefix. Supports both Kasa smart bulbs and smart plugs/switches.

use super::{BoxFuture, LightProvider, ipv4_broadcast_targets};
use crate::color::{Rgb, hsb_to_rgb, rgb_to_hsb};
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpStream, UdpSocket};

pub const KASA_PORT: u16 = 9999;
const KASA_KEY: u8 = 0xAB;

#[derive(Debug, Default)]
pub struct KasaProvider;

impl KasaProvider {
    async fn tcp_request(&self, ip: &str, payload: &Value) -> Option<Value> {
        let addr: IpAddr = ip.trim().parse().ok()?;
        let target = SocketAddr::new(addr, KASA_PORT);
        let mut stream = tokio::time::timeout(Duration::from_millis(1500), TcpStream::connect(target))
            .await
            .ok()?
            .ok()?;

        let raw = serde_json::to_vec(payload).ok()?;
        let enc = kasa_encrypt(&raw);
        let len = (enc.len() as u32).to_be_bytes();
        stream.write_all(&len).await.ok()?;
        stream.write_all(&enc).await.ok()?;

        let mut len_buf = [0u8; 4];
        tokio::time::timeout(Duration::from_millis(1500), stream.read_exact(&mut len_buf))
            .await
            .ok()?
            .ok()?;
        let resp_len = u32::from_be_bytes(len_buf) as usize;
        if resp_len == 0 || resp_len > 65_536 {
            return None;
        }
        let mut body = vec![0u8; resp_len];
        tokio::time::timeout(Duration::from_millis(1500), stream.read_exact(&mut body))
            .await
            .ok()?
            .ok()?;
        let dec = kasa_decrypt(&body);
        serde_json::from_slice(&dec).ok()
    }

    async fn is_bulb(&self, ip: &str) -> bool {
        let Some(doc) = self
            .tcp_request(ip, &json!({ "system": { "get_sysinfo": {} } }))
            .await
        else {
            return false;
        };
        doc.get("system")
            .and_then(|s| s.get("get_sysinfo"))
            .is_some_and(|info| info.get("light_state").is_some())
    }
}

impl LightProvider for KasaProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Kasa
    }

    fn protocol_name(&self) -> &'static str {
        "TP-Link Kasa"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let Ok(socket) = UdpSocket::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0)).await else {
                return Vec::new();
            };
            let _ = socket.set_broadcast(true);
            let Ok(raw) = serde_json::to_vec(&json!({ "system": { "get_sysinfo": {} } })) else {
                return Vec::new();
            };
            let packet = kasa_encrypt(&raw);
            for bcast in ipv4_broadcast_targets() {
                let target = SocketAddrV4::new(bcast, KASA_PORT);
                let _ = socket.send_to(&packet, target).await;
            }

            let mut found: HashMap<String, SmartLight> = HashMap::new();
            let mut buf = vec![0u8; 4096];
            let deadline = Instant::now() + timeout;
            while let Some(left) = deadline.checked_duration_since(Instant::now()) {
                match tokio::time::timeout(left, socket.recv_from(&mut buf)).await {
                    Ok(Ok((len, src))) => {
                        let dec = kasa_decrypt(&buf[..len]);
                        if let Ok(doc) = serde_json::from_slice::<Value>(&dec)
                            && let Some(light) = parse_kasa_sysinfo(&doc, &src.ip().to_string())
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
        Box::pin(async move {
            let doc = self
                .tcp_request(ip, &json!({ "system": { "get_sysinfo": {} } }))
                .await?;
            parse_kasa_sysinfo(&doc, ip.trim())
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let state = u8::from(is_on);
        Box::pin(async move {
            if self.is_bulb(ip).await {
                self.tcp_request(
                    ip,
                    &json!({
                        "smartlife.iot.smartbulb.lightingservice": {
                            "transition_light_state": { "on_off": state, "transition_period": 150 }
                        }
                    }),
                )
                .await
                .is_some()
            } else {
                self.tcp_request(ip, &json!({ "system": { "set_relay_state": { "state": state } } }))
                    .await
                    .is_some()
            }
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let bri = brightness_percent.clamp(1, 100);
        Box::pin(async move {
            self.tcp_request(
                ip,
                &json!({
                    "smartlife.iot.smartbulb.lightingservice": {
                        "transition_light_state": {
                            "on_off": 1,
                            "brightness": bri,
                            "transition_period": 150
                        }
                    }
                }),
            )
            .await
            .is_some()
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let ct = kelvin.clamp(2500, 9000);
        Box::pin(async move {
            self.tcp_request(
                ip,
                &json!({
                    "smartlife.iot.smartbulb.lightingservice": {
                        "transition_light_state": {
                            "on_off": 1,
                            "color_temp": ct,
                            "transition_period": 150
                        }
                    }
                }),
            )
            .await
            .is_some()
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let (h, s, v) = rgb_to_hsb(rgb);
        let hue = h.round().clamp(0.0, 360.0) as u16;
        let sat = (s * 100.0).round().clamp(0.0, 100.0) as u8;
        let bri = (v * 100.0).round().clamp(1.0, 100.0) as u8;
        Box::pin(async move {
            self.tcp_request(
                ip,
                &json!({
                    "smartlife.iot.smartbulb.lightingservice": {
                        "transition_light_state": {
                            "on_off": 1,
                            "color_temp": 0,
                            "hue": hue,
                            "saturation": sat,
                            "brightness": bri,
                            "transition_period": 150
                        }
                    }
                }),
            )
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
        Box::pin(async move {
            let _ = self.set_state(ip, false).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            self.set_state(ip, true).await
        })
    }

    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            self.tcp_request(ip, &json!({ "system": { "reboot": { "delay": 1 } } }))
                .await
                .is_some()
        })
    }
}

pub fn kasa_encrypt(plain: &[u8]) -> Vec<u8> {
    let mut key = KASA_KEY;
    let mut out = Vec::with_capacity(plain.len());
    for &b in plain {
        let enc = b ^ key;
        key = enc;
        out.push(enc);
    }
    out
}

pub fn kasa_decrypt(cipher: &[u8]) -> Vec<u8> {
    let mut key = KASA_KEY;
    let mut out = Vec::with_capacity(cipher.len());
    for &b in cipher {
        let dec = b ^ key;
        key = b;
        out.push(dec);
    }
    out
}

pub fn parse_kasa_sysinfo(root: &Value, ip: &str) -> Option<SmartLight> {
    let info = root.get("system")?.get("get_sysinfo")?;
    let model = info.get("model")?.as_str()?;
    let alias = info
        .get("alias")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(model)
        .to_owned();
    let mac = info
        .get("mac")
        .or_else(|| info.get("mic_mac"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let ver = info
        .get("sw_ver")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let rssi = info.get("rssi").and_then(Value::as_i64).unwrap_or(0) as i32;

    let (is_on, brightness, color_temperature, color, current_mode) =
        if let Some(ls) = info.get("light_state") {
            let active = ls.get("dft_on_state").unwrap_or(ls);
            let on = ls.get("on_off").and_then(Value::as_u64).unwrap_or(0) != 0;
            let bri = active
                .get("brightness")
                .and_then(Value::as_u64)
                .unwrap_or(100)
                .clamp(1, 100) as u8;
            let ct = active
                .get("color_temp")
                .and_then(Value::as_u64)
                .unwrap_or(0) as u16;
            if ct >= 2000 {
                (on, bri, ct.clamp(2000, 9000), Rgb::WHITE, LightMode::Temperature)
            } else if let (Some(h), Some(s)) = (
                active.get("hue").and_then(Value::as_f64),
                active.get("saturation").and_then(Value::as_f64),
            ) {
                (
                    on,
                    bri,
                    2700,
                    hsb_to_rgb(h, (s / 100.0).clamp(0.0, 1.0), 1.0),
                    LightMode::Color,
                )
            } else {
                (on, bri, 2700, Rgb::WHITE, LightMode::White)
            }
        } else {
            let on = info.get("relay_state").and_then(Value::as_u64).unwrap_or(0) != 0;
            (on, 100, 2700, Rgb::WHITE, LightMode::White)
        };

    Some(SmartLight {
        protocol: LightProtocol::Kasa,
        ip_address: ip.to_owned(),
        mac_address: mac,
        custom_name: alias,
        module_name: format!("Kasa {model}"),
        firmware_version: ver,
        rssi,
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
    fn xor_autokey_round_trips() {
        let plain = br#"{"system":{"get_sysinfo":{}}}"#;
        let enc = kasa_encrypt(plain);
        assert_ne!(enc, plain);
        assert_eq!(kasa_decrypt(&enc), plain);
    }

    #[test]
    fn parses_kasa_bulb_and_plug_sysinfo() {
        let bulb: Value = serde_json::from_str(
            r#"{"system":{"get_sysinfo":{
                "model":"KL130(US)","alias":"Bedroom Bulb","mac":"50:C7:BF:11:22:33","sw_ver":"1.8.11","rssi":-52,
                "light_state":{"on_off":1,"brightness":80,"color_temp":0,"hue":240,"saturation":100}
            }}}"#,
        )
        .unwrap();
        let parsed = parse_kasa_sysinfo(&bulb, "192.168.1.80").unwrap();
        assert_eq!(parsed.protocol, LightProtocol::Kasa);
        assert_eq!(parsed.custom_name, "Bedroom Bulb");
        assert!(parsed.is_on);
        assert_eq!(parsed.brightness, 80);
        assert_eq!(parsed.current_mode, LightMode::Color);
        assert!(parsed.color.b > 200);

        let plug: Value = serde_json::from_str(
            r#"{"system":{"get_sysinfo":{
                "model":"HS103(US)","alias":"Lamp Plug","mac":"AA:BB:CC:11:22:33","relay_state":1
            }}}"#,
        )
        .unwrap();
        let pp = parse_kasa_sysinfo(&plug, "192.168.1.81").unwrap();
        assert!(pp.is_on);
        assert_eq!(pp.module_name, "Kasa HS103(US)");
    }
}
