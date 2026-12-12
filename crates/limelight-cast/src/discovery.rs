use std::net::Ipv4Addr;
use std::time::{Duration, Instant};

/// A Google Cast receiver found on the LAN via mDNS (`_googlecast._tcp`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CastDevice {
    /// Stable device id from the TXT `id` record.
    pub id: String,
    /// User-facing name, e.g. "Bedroom speaker".
    pub name: String,
    /// Model, e.g. "Nest Audio", "Google Home", "Google Cast Group".
    pub model: String,
    pub ip: Ipv4Addr,
    pub port: u16,
}

/// Browses for Cast receivers for `timeout`. Blocking; call from a blocking-capable thread.
pub fn discover(timeout: Duration) -> Vec<CastDevice> {
    let Ok(daemon) = mdns_sd::ServiceDaemon::new() else {
        return Vec::new();
    };
    let mut found: Vec<CastDevice> = Vec::new();
    if let Ok(rx) = daemon.browse("_googlecast._tcp.local.") {
        let deadline = Instant::now() + timeout;
        while let Some(left) = deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(left) {
                Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) => {
                    let Some(ip) = svc.get_addresses_v4().into_iter().next() else {
                        continue;
                    };
                    let id = svc
                        .get_property_val_str("id")
                        .map(str::to_owned)
                        .unwrap_or_else(|| svc.fullname.clone());
                    let name = svc
                        .get_property_val_str("fn")
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or("Cast device")
                        .to_owned();
                    let model = svc.get_property_val_str("md").unwrap_or("").to_owned();
                    let device = CastDevice {
                        id,
                        name,
                        model,
                        ip,
                        port: svc.port,
                    };
                    match found.iter_mut().find(|d| d.id == device.id) {
                        Some(existing) => *existing = device,
                        None => found.push(device),
                    }
                }
                Ok(_) => {}
                Err(_) => break,
            }
        }
    }
    let _ = daemon.shutdown();
    found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    found
}
