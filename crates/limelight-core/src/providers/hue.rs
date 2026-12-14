use super::{BoxFuture, LightProvider};
use crate::color::Rgb;
use crate::model::{LightMode, LightProtocol, SmartLight};
use serde_json::Value;
use std::net::Ipv4Addr;
use std::time::{Duration, Instant};

#[derive(Debug, Clone)]
pub struct HueProvider {
    client: reqwest::Client,
}

impl Default for HueProvider {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(1500))
            .build()
            .unwrap_or_default();
        Self { client }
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
        // Local mDNS only: bridges advertise `_hue._tcp`, so discovery never leaves the LAN.
        Box::pin(async move {
            let ips = tokio::task::spawn_blocking(move || browse_hue_bridges(timeout))
                .await
                .unwrap_or_default();
            let mut bridges = Vec::new();
            for ip in ips {
                if let Some(bridge) = self.query_device(&ip.to_string()).await {
                    bridges.push(bridge);
                }
            }
            bridges
        })
    }

    fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
        Box::pin(async move {
            let url = format!("http://{}/api/config", ip.trim());
            let resp =
                tokio::time::timeout(Duration::from_millis(1200), self.client.get(url).send())
                    .await
                    .ok()?
                    .ok()?;

            if !resp.status().is_success() {
                return None;
            }
            let doc: Value = resp.json().await.ok()?;
            parse_hue_bridge_config(&doc, ip)
        })
    }

    // Hue bridge light control requires CLIP API pairing/username, not yet provisioned in Zuri.
    fn set_state<'a>(&'a self, _ip: &'a str, _is_on: bool) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn set_brightness<'a>(&'a self, _ip: &'a str, _brightness_percent: u8) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn set_color_temperature<'a>(&'a self, _ip: &'a str, _kelvin: u16) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn set_rgb_color<'a>(&'a self, _ip: &'a str, _rgb: Rgb) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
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

    fn pulse_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }

    fn reboot_light<'a>(&'a self, _ip: &'a str) -> BoxFuture<'a, bool> {
        Box::pin(async { false })
    }
}

fn browse_hue_bridges(timeout: Duration) -> Vec<Ipv4Addr> {
    let Ok(daemon) = mdns_sd::ServiceDaemon::new() else {
        return Vec::new();
    };
    let mut found = Vec::new();
    if let Ok(rx) = daemon.browse("_hue._tcp.local.") {
        let deadline = Instant::now() + timeout;
        while let Some(left) = deadline.checked_duration_since(Instant::now()) {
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
}
