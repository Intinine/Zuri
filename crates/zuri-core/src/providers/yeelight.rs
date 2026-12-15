use super::{BoxFuture, LightProvider};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::Value;
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpStream, UdpSocket};

pub const YEELIGHT_PORT: u16 = 55443;
pub const SSDP_PORT: u16 = 1982;
const SSDP_MCAST_ADDR: Ipv4Addr = Ipv4Addr::new(239, 255, 255, 250);

#[derive(Debug, Default)]
pub struct YeelightProvider {
    next_id: AtomicU64,
}

impl YeelightProvider {
    fn next_cmd_id(&self) -> u64 {
        self.next_id.fetch_add(1, Ordering::Relaxed) + 1
    }

    fn send_rpc<'a>(
        &'a self,
        ip: &'a str,
        method: &'a str,
        params: serde_json::Value,
    ) -> BoxFuture<'a, bool> {
        let id = self.next_cmd_id();
        Box::pin(async move {
            let cmd = format!("{{\"id\":{id},\"method\":\"{method}\",\"params\":{params}}}\r\n");
            send_tcp_command(ip, &cmd, Duration::from_millis(1000))
                .await
                .is_some()
        })
    }
}

impl LightProvider for YeelightProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::Yeelight
    }

    fn protocol_name(&self) -> &'static str {
        "Yeelight"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let mut discovered = HashMap::new();
            let bind_addr = SocketAddr::V4(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0));
            let Ok(socket) = UdpSocket::bind(bind_addr).await else {
                return Vec::new();
            };
            let _ = socket.set_broadcast(true);

            let msg = b"M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1982\r\nMAN: \"ssdp:discover\"\r\nST: wifi_bulb\r\n\r\n";
            let mcast = SocketAddr::V4(SocketAddrV4::new(SSDP_MCAST_ADDR, SSDP_PORT));
            let _ = socket.send_to(msg, mcast).await;

            let deadline = Instant::now() + timeout;
            let mut buf = vec![0u8; 4096];
            while let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
                if remaining.is_zero() {
                    break;
                }
                match tokio::time::timeout(remaining, socket.recv_from(&mut buf)).await {
                    Ok(Ok((len, peer))) => {
                        if let Ok(text) = std::str::from_utf8(&buf[..len])
                            && let Some(light) = parse_ssdp_response(text, &peer.ip().to_string())
                        {
                            discovered.entry(light.ip_address.clone()).or_insert(light);
                        }
                    }
                    _ => break,
                }
            }

            discovered.into_values().collect()
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        let id = self.next_cmd_id();
        Box::pin(async move {
            let cmd = format!(
                "{{\"id\":{id},\"method\":\"get_prop\",\"params\":[\"power\",\"bright\",\"ct\",\"rgb\",\"name\",\"model\"]}}\r\n"
            );
            let resp = send_tcp_command(ip, &cmd, Duration::from_millis(1200)).await?;
            parse_get_prop_response(&resp, ip)
        })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        let p = if is_on { "on" } else { "off" };
        let id = self.next_cmd_id();
        Box::pin(async move {
            let cmd = format!(
                "{{\"id\":{id},\"method\":\"set_power\",\"params\":[\"{p}\",\"smooth\",500]}}\r\n"
            );
            send_tcp_command(ip, &cmd, Duration::from_millis(1000))
                .await
                .is_some_and(|r| r.contains("\"result\":[\"ok\"]"))
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        let b = brightness_percent.clamp(1, 100);
        self.send_rpc(ip, "set_bright", serde_json::json!([b, "smooth", 500]))
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        let ct = kelvin.clamp(1700, 6500);
        self.send_rpc(ip, "set_ct_abx", serde_json::json!([ct, "smooth", 500]))
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        let packed = (u32::from(rgb.r) << 16) | (u32::from(rgb.g) << 8) | u32::from(rgb.b);
        self.send_rpc(ip, "set_rgb", serde_json::json!([packed, "smooth", 500]))
    }

    fn set_scene<'a>(
        &'a self,
        ip: &'a str,
        _scene_id: u16,
        _speed: Option<u8>,
    ) -> BoxFuture<'a, bool> {
        self.send_rpc(ip, "set_scene", serde_json::json!(["color", 16711680, 100]))
    }

    fn set_speed<'a>(&'a self, _ip: &'a str, _speed: u8) -> BoxFuture<'a, bool> {
        Box::pin(async { true })
    }

    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        self.send_rpc(
            ip,
            "start_cf",
            serde_json::json!([2, 1, "500,2,2700,10,500,2,2700,100"]),
        )
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

pub fn parse_get_prop_response(resp: &str, ip: &str) -> Option<SmartLight> {
    let doc: Value = serde_json::from_str(resp.trim()).ok()?;
    let arr = doc.get("result")?.as_array()?;

    let mut light = SmartLight {
        protocol: LightProtocol::Yeelight,
        ip_address: ip.to_owned(),
        is_online: true,
        module_name: "Yeelight Smart Bulb".to_owned(),
        ..Default::default()
    };

    let get_str = |idx: usize| -> String {
        arr.get(idx)
            .map(|v| match v.as_str() {
                Some(s) => s.to_owned(),
                None => v.to_string(),
            })
            .unwrap_or_default()
    };

    light.is_on = get_str(0).eq_ignore_ascii_case("on");
    if let Ok(bri) = get_str(1).parse::<u8>() {
        light.brightness = bri.clamp(1, 100);
    }
    if let Ok(ct) = get_str(2).parse::<u16>() {
        light.color_temperature = ct.clamp(2000, 6500);
    }
    if let Ok(rgb) = get_str(3).parse::<u32>() {
        light.color = Rgb::new(
            ((rgb >> 16) & 0xFF) as u8,
            ((rgb >> 8) & 0xFF) as u8,
            (rgb & 0xFF) as u8,
        );
        if light.color != Rgb::BLACK {
            light.current_mode = LightMode::Color;
        }
    }
    let name = get_str(4);
    if !name.trim().is_empty() {
        light.custom_name = name;
    }
    let model = get_str(5);
    if !model.trim().is_empty() {
        light.module_name = format!("Yeelight {model}");
    }

    Some(light)
}

pub fn parse_ssdp_response(packet: &str, sender_ip: &str) -> Option<SmartLight> {
    let mut headers = HashMap::new();
    for line in packet.lines() {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_owned());
        }
    }
    if headers.is_empty() {
        return None;
    }

    let ip = headers
        .get("location")
        .and_then(|loc| loc.strip_prefix("yeelight://"))
        .and_then(|rest| rest.split(':').next())
        .filter(|s| !s.is_empty())
        .unwrap_or(sender_ip)
        .to_owned();

    let mut light = SmartLight {
        protocol: LightProtocol::Yeelight,
        ip_address: ip,
        is_online: true,
        module_name: "Yeelight Bulb".to_owned(),
        ..Default::default()
    };

    if let Some(model) = headers.get("model") {
        light.module_name = format!("Yeelight {model}");
    }
    if let Some(id) = headers.get("id") {
        light.mac_address = id.clone();
    }
    if let Some(name) = headers.get("name").filter(|n| !n.trim().is_empty()) {
        light.custom_name = name.clone();
    }
    if let Some(power) = headers.get("power") {
        light.is_on = power.eq_ignore_ascii_case("on");
    }
    if let Some(bright) = headers.get("bright").and_then(|s| s.parse::<u8>().ok()) {
        light.brightness = bright.clamp(1, 100);
    }
    if let Some(ct) = headers.get("ct").and_then(|s| s.parse::<u16>().ok()) {
        light.color_temperature = ct.clamp(2000, 6500);
    }
    if let Some(rgb) = headers.get("rgb").and_then(|s| s.parse::<u32>().ok()) {
        light.color = Rgb::new(
            ((rgb >> 16) & 0xFF) as u8,
            ((rgb >> 8) & 0xFF) as u8,
            (rgb & 0xFF) as u8,
        );
    }

    Some(light)
}

async fn send_tcp_command(ip: &str, command: &str, timeout: Duration) -> Option<String> {
    let addr: IpAddr = ip.trim().parse().ok()?;
    let target = SocketAddr::new(addr, YEELIGHT_PORT);

    let mut stream = tokio::time::timeout(timeout, TcpStream::connect(target))
        .await
        .ok()?
        .ok()?;
    tokio::time::timeout(timeout, stream.write_all(command.as_bytes()))
        .await
        .ok()?
        .ok()?;

    let mut buf = vec![0u8; 2048];
    let n = tokio::time::timeout(timeout, stream.read(&mut buf))
        .await
        .ok()?
        .ok()?;
    (n > 0).then(|| String::from_utf8_lossy(&buf[..n]).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ssdp_packet_and_get_prop_json() {
        let ssdp = "HTTP/1.1 200 OK\r\nLocation: yeelight://192.168.1.77:55443\r\nid: 0x0000000012ab\r\nmodel: color4\r\npower: on\r\nbright: 65\r\nct: 3500\r\nrgb: 16744448\r\nname: Reading\r\n";
        let light = parse_ssdp_response(ssdp, "192.168.1.99").unwrap();
        assert_eq!(light.ip_address, "192.168.1.77");
        assert_eq!(light.custom_name, "Reading");
        assert_eq!(light.brightness, 65);
        assert_eq!(light.color, Rgb::new(255, 128, 0));

        let rpc = r#"{"id":1,"result":["on","40","4000","65535","Desk","color"]}"#;
        let queried = parse_get_prop_response(rpc, "192.168.1.77").unwrap();
        assert!(queried.is_on);
        assert_eq!(queried.brightness, 40);
        assert_eq!(queried.color, Rgb::new(0, 255, 255));
    }
}
