pub mod govee;
pub mod hue;
pub mod kasa;
pub mod lifx;
pub mod matter;
pub mod shelly;
pub mod tasmota;
pub mod wiz;
pub mod wled;
pub mod yeelight;

use crate::color::Rgb;
use crate::model::{LightProtocol, SmartLight};
use std::future::Future;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::pin::Pin;
use std::time::Duration;
use tokio::net::UdpSocket;

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Uniform trait implemented by every local smart lighting protocol driver.
pub trait LightProvider: Send + Sync {
    fn protocol(&self) -> LightProtocol;
    fn protocol_name(&self) -> &'static str;

    fn discover(&self, timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>>;
    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>>;
    fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool>;
    fn set_brightness<'a>(&'a self, ip: &'a str, brightness_percent: u8) -> BoxFuture<'a, bool>;
    fn set_color_temperature<'a>(&'a self, ip: &'a str, kelvin: u16) -> BoxFuture<'a, bool>;
    fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool>;
    fn set_scene<'a>(
        &'a self,
        ip: &'a str,
        scene_id: u16,
        speed: Option<u8>,
    ) -> BoxFuture<'a, bool>;
    fn set_speed<'a>(&'a self, ip: &'a str, speed: u8) -> BoxFuture<'a, bool>;
    fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool>;
    fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool>;
}

/// Enumerates global `255.255.255.255` plus directed IPv4 subnet broadcast addresses.
pub fn ipv4_broadcast_targets() -> Vec<Ipv4Addr> {
    let mut targets = vec![Ipv4Addr::BROADCAST];
    if let Ok(interfaces) = if_addrs::get_if_addrs() {
        for iface in interfaces {
            if iface.is_loopback() {
                continue;
            }
            if let if_addrs::IfAddr::V4(v4) = iface.addr {
                let ip_u32 = u32::from(v4.ip);
                let mask_u32 = u32::from(v4.netmask);
                let bcast = Ipv4Addr::from(ip_u32 | !mask_u32);
                if !targets.contains(&bcast) {
                    targets.push(bcast);
                }
            }
        }
    }
    targets
}

/// Sends a single UDP datagram and awaits up to `timeout` for a reply packet.
pub async fn udp_request_reply(
    ip: &str,
    port: u16,
    payload: &[u8],
    timeout: Duration,
) -> Option<Vec<u8>> {
    let addr: IpAddr = ip.trim().parse().ok()?;
    let target = SocketAddr::new(addr, port);
    let bind_addr = SocketAddr::V4(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, 0));

    let socket = UdpSocket::bind(bind_addr).await.ok()?;
    socket.send_to(payload, target).await.ok()?;

    let mut buf = vec![0u8; 4096];
    let (len, _) = tokio::time::timeout(timeout, socket.recv_from(&mut buf))
        .await
        .ok()?
        .ok()?;
    buf.truncate(len);
    Some(buf)
}

/// Browses a local mDNS service type (e.g. `"_wled._tcp.local."`) and returns unique IPv4 addresses.
pub(crate) fn browse_mdns_ipv4(service_type: &str, timeout: Duration) -> Vec<Ipv4Addr> {
    let Ok(daemon) = mdns_sd::ServiceDaemon::new() else {
        return Vec::new();
    };
    let mut found = Vec::new();
    if let Ok(rx) = daemon.browse(service_type) {
        let deadline = std::time::Instant::now() + timeout;
        while let Some(left) = deadline.checked_duration_since(std::time::Instant::now()) {
            match rx.recv_timeout(left) {
                Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) => {
                    for ip in svc.get_addresses_v4() {
                        if !found.contains(&ip) {
                            found.push(ip);
                        }
                    }
                }
                Ok(_) => {}
                Err(_) => break,
            }
        }
    }
    let _ = daemon.shutdown();
    found
}
