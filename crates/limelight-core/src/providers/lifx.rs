use super::{BoxFuture, LightProvider, ipv4_broadcast_targets, udp_request_reply};
use crate::color::{Rgb, hsb_to_rgb, rgb_to_hsb};
use crate::model::{LightMode, LightProtocol, SmartLight};
use std::collections::HashSet;
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;
use tokio::task::JoinSet;

pub const LIFX_PORT: u16 = 56700;

#[derive(Debug, Default)]
pub struct LifxProvider;

impl LightProvider for LifxProvider {
    fn protocol(&self) -> LightProtocol {
        LightProtocol::LIFX
    }

    fn protocol_name(&self) -> &'static str {
        "LIFX"
    }

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
        Box::pin(async move {
            let mut ips = HashSet::new();
            let bind_addr = SocketAddr::V4(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0));
            let Ok(socket) = UdpSocket::bind(bind_addr).await else {
                return Vec::new();
            };
            let _ = socket.set_broadcast(true);

            // GetService (packet type 2)
            let packet = build_header(2, 0, true);
            for bcast in ipv4_broadcast_targets() {
                let target = SocketAddr::V4(SocketAddrV4::new(bcast, LIFX_PORT));
                let _ = socket.send_to(&packet, target).await;
            }

            let deadline = Instant::now() + timeout;
            let mut buf = vec![0u8; 512];
            while let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
                if remaining.is_zero() {
                    break;
                }
                match tokio::time::timeout(remaining, socket.recv_from(&mut buf)).await {
                    Ok(Ok((_, peer))) => {
                        ips.insert(peer.ip().to_string());
                    }
                    _ => break,
                }
            }

            let mut set = JoinSet::new();
            for ip in ips {
                set.spawn(async move { query_lifx_device(&ip).await });
            }

            let mut lights = Vec::new();
            while let Some(res) = set.join_next().await {
                if let Ok(Some(light)) = res {
                    lights.push(light);
                }
            }
            lights
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move { query_lifx_device(ip).await })
    }

    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let packet = encode_set_power(is_on, 300);
            udp_request_reply(ip, LIFX_PORT, &packet, Duration::from_millis(800))
                .await
                .is_some()
        })
    }

    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let Some(light) = query_lifx_device(ip).await else {
                return false;
            };
            let bri =
                ((f64::from(brightness_percent) / 100.0) * 65535.0).clamp(0.0, 65535.0) as u16;
            let (h, s, _) = rgb_to_hsb(light.color);
            let hue = ((h / 360.0) * 65535.0) as u16;
            let sat = (s * 65535.0) as u16;
            send_set_color(ip, hue, sat, bri, light.color_temperature).await
        })
    }

    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let k = kelvin.clamp(2000, 9000);
            send_set_color(ip, 0, 0, 65535, k).await
        })
    }

    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let (h, s, v) = rgb_to_hsb(rgb);
            let hue = ((h / 360.0) * 65535.0) as u16;
            let sat = (s * 65535.0) as u16;
            let bri = (v * 65535.0) as u16;
            send_set_color(ip, hue, sat, bri, 3500).await
        })
    }

    fn set_scene<'a>(
        &'a self,
        _ip: &'a str,
        _scene_id: u16,
        _speed: Option<u8>,
    ) -> BoxFuture<'a, bool> {
        Box::pin(async { true })
    }

    fn set_speed<'a>(&'a self, _ip: &'a str, _speed: u8) -> BoxFuture<'a, bool> {
        Box::pin(async { true })
    }

    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async move {
            let off = encode_set_power(false, 150);
            let on = encode_set_power(true, 150);
            let _ = udp_request_reply(ip, LIFX_PORT, &off, Duration::from_millis(500)).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            let _ = udp_request_reply(ip, LIFX_PORT, &on, Duration::from_millis(500)).await;
            true
        })
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

async fn query_lifx_device(ip: &str) -> Option<SmartLight> {
    let req = build_header(101, 0, false);
    let resp = udp_request_reply(ip, LIFX_PORT, &req, Duration::from_millis(1000)).await?;
    parse_state_packet(&resp, ip)
}

async fn send_set_color(ip: &str, hue: u16, sat: u16, bri: u16, kelvin: u16) -> bool {
    let packet = encode_set_color(hue, sat, bri, kelvin, 300);
    udp_request_reply(ip, LIFX_PORT, &packet, Duration::from_millis(800))
        .await
        .is_some()
}

pub fn build_header(packet_type: u16, payload_len: u16, tagged: bool) -> [u8; 36] {
    let mut header = [0u8; 36];
    let total_size = 36u16 + payload_len;
    header[0..2].copy_from_slice(&total_size.to_le_bytes());
    let origin_tagged: u16 = if tagged { 0x3400 } else { 0x1400 };
    header[2..4].copy_from_slice(&origin_tagged.to_le_bytes());
    header[4..8].copy_from_slice(&12345u32.to_le_bytes()); // source
    header[23] = 1; // sequence
    header[32..34].copy_from_slice(&packet_type.to_le_bytes());
    header
}

pub fn encode_set_power(is_on: bool, duration_ms: u32) -> Vec<u8> {
    let mut buf = Vec::with_capacity(42);
    buf.extend_from_slice(&build_header(117, 6, false));
    let level: u16 = if is_on { 65535 } else { 0 };
    buf.extend_from_slice(&level.to_le_bytes());
    buf.extend_from_slice(&duration_ms.to_le_bytes());
    buf
}

pub fn encode_set_color(hue: u16, sat: u16, bri: u16, kelvin: u16, duration_ms: u32) -> Vec<u8> {
    let mut buf = Vec::with_capacity(49);
    buf.extend_from_slice(&build_header(102, 13, false));
    buf.push(0); // reserved
    buf.extend_from_slice(&hue.to_le_bytes());
    buf.extend_from_slice(&sat.to_le_bytes());
    buf.extend_from_slice(&bri.to_le_bytes());
    buf.extend_from_slice(&kelvin.to_le_bytes());
    buf.extend_from_slice(&duration_ms.to_le_bytes());
    buf
}

pub fn parse_state_packet(resp: &[u8], ip: &str) -> Option<SmartLight> {
    if resp.len() < 80 {
        return None;
    }
    let msg_type = u16::from_le_bytes([resp[32], resp[33]]);
    if msg_type != 107 {
        return None;
    }

    let mac = resp[8..14]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<Vec<_>>()
        .join(":");

    let hue = u16::from_le_bytes([resp[36], resp[37]]);
    let sat = u16::from_le_bytes([resp[38], resp[39]]);
    let bri = u16::from_le_bytes([resp[40], resp[41]]);
    let kelvin = u16::from_le_bytes([resp[42], resp[43]]);
    let power = u16::from_le_bytes([resp[46], resp[47]]);
    let label = String::from_utf8_lossy(&resp[48..80])
        .trim_end_matches('\0')
        .trim()
        .to_owned();

    let rgb = hsb_to_rgb(
        f64::from(hue) / 65535.0 * 360.0,
        f64::from(sat) / 65535.0,
        f64::from(bri) / 65535.0,
    );

    Some(SmartLight {
        protocol: LightProtocol::LIFX,
        ip_address: ip.to_owned(),
        mac_address: mac,
        module_name: "LIFX Smart Light".to_owned(),
        custom_name: if label.is_empty() {
            "LIFX Light".to_owned()
        } else {
            label
        },
        is_online: true,
        is_on: power > 0,
        brightness: ((f64::from(bri) / 65535.0) * 100.0)
            .round()
            .clamp(1.0, 100.0) as u8,
        color_temperature: kelvin.clamp(2000, 9000),
        color: rgb,
        current_mode: if sat > 1000 {
            LightMode::Color
        } else {
            LightMode::Temperature
        },
        ..Default::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_and_parses_lifx_packets() {
        let power_pkt = encode_set_power(true, 300);
        assert_eq!(power_pkt.len(), 42);
        assert_eq!(u16::from_le_bytes([power_pkt[0], power_pkt[1]]), 42);
        assert_eq!(u16::from_le_bytes([power_pkt[32], power_pkt[33]]), 117);

        let mut state_pkt = vec![0u8; 88];
        state_pkt[8..14].copy_from_slice(&[0xd0, 0x73, 0xd5, 0x01, 0x02, 0x03]);
        state_pkt[32..34].copy_from_slice(&107u16.to_le_bytes());
        state_pkt[36..38].copy_from_slice(&0u16.to_le_bytes()); // hue 0 (red)
        state_pkt[38..40].copy_from_slice(&65535u16.to_le_bytes()); // full sat
        state_pkt[40..42].copy_from_slice(&32768u16.to_le_bytes()); // ~50% bri
        state_pkt[42..44].copy_from_slice(&3500u16.to_le_bytes());
        state_pkt[46..48].copy_from_slice(&65535u16.to_le_bytes());
        state_pkt[48..54].copy_from_slice(b"Studio");

        let parsed = parse_state_packet(&state_pkt, "192.168.1.55").unwrap();
        assert_eq!(parsed.mac_address, "d0:73:d5:01:02:03");
        assert_eq!(parsed.custom_name, "Studio");
        assert!(parsed.is_on);
        assert_eq!(parsed.brightness, 50);
        assert_eq!(parsed.current_mode, LightMode::Color);
    }
}
