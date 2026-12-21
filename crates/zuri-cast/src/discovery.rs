use std::net::Ipv4Addr;
use std::time::{Duration, Instant};

/// What kind of Cast receiver a device is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CastKind {
    /// Audio only: Google Home, Nest Audio, Nest Mini, Cast-enabled speakers.
    Speaker,
    /// Has a screen: Chromecast, Google TV, TVs with Cast built in, Nest Hub.
    Tv,
    /// A speaker group set up in the Google Home app.
    Group,
}

impl CastKind {
    /// From the mDNS TXT records: `md` (model) and `ca` (capability bits, bit 0 = video out).
    pub fn classify(model: &str, capabilities: Option<u32>) -> Self {
        if model.eq_ignore_ascii_case("Google Cast Group") {
            Self::Group
        } else if capabilities.is_some_and(|ca| ca & 1 != 0) {
            Self::Tv
        } else {
            Self::Speaker
        }
    }
}

/// Streaming protocol used by a cast receiver.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CastProtocol {
    #[default]
    GoogleCast,
    AirPlay,
}

/// A cast receiver found on the LAN via mDNS (`_googlecast._tcp` or `_raop._tcp`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CastDevice {
    /// Stable device id from the TXT `id` record (or `raop:<mac>` for AirPlay).
    pub id: String,
    /// User-facing name, e.g. "Bedroom speaker".
    pub name: String,
    /// Model, e.g. "Nest Audio", "Google Home", "Google Cast Group", "AppleTV3,2".
    pub model: String,
    pub kind: CastKind,
    pub protocol: CastProtocol,
    pub ip: Ipv4Addr,
    pub port: u16,
    /// For AirPlay/RAOP receivers: TXT `et` encryption types (comma-separated, e.g. `"0,1"`).
    pub raop_encryption: String,
}

/// Browses for Google Cast and AirPlay (RAOP) receivers for `timeout`. Blocking; call from a blocking-capable thread.
pub fn discover(timeout: Duration) -> Vec<CastDevice> {
    let Ok(daemon) = mdns_sd::ServiceDaemon::new() else {
        return Vec::new();
    };
    let mut found: Vec<CastDevice> = Vec::new();
    let cast_rx = daemon.browse("_googlecast._tcp.local.").ok();
    let raop_rx = daemon.browse("_raop._tcp.local.").ok();

    let deadline = Instant::now() + timeout;
    while let Some(left) = deadline.checked_duration_since(Instant::now()) {
        let slice = left.min(Duration::from_millis(100));
        let mut got_any = false;
        if let Some(rx) = &cast_rx
            && let Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) = rx.recv_timeout(slice)
        {
            got_any = true;
            if let Some(ip) = svc.get_addresses_v4().into_iter().next() {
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
                let capabilities = svc
                    .get_property_val_str("ca")
                    .and_then(|ca| ca.trim().parse().ok());
                let device = CastDevice {
                    id,
                    name,
                    model: model.clone(),
                    kind: CastKind::classify(&model, capabilities),
                    protocol: CastProtocol::GoogleCast,
                    ip,
                    port: svc.port,
                    raop_encryption: String::new(),
                };
                upsert_device(&mut found, device);
            }
        }
        if let Some(rx) = &raop_rx
            && let Ok(mdns_sd::ServiceEvent::ServiceResolved(svc)) = rx.recv_timeout(slice)
        {
            got_any = true;
            if let Some(ip) = svc.get_addresses_v4().into_iter().next() {
                let model = svc.get_property_val_str("am").unwrap_or("").to_owned();
                let et = svc.get_property_val_str("et").unwrap_or("0").to_owned();
                let (id, name) = parse_raop_fullname(&svc.fullname);
                let kind = if model.to_ascii_lowercase().contains("appletv") {
                    CastKind::Tv
                } else {
                    CastKind::Speaker
                };
                let device = CastDevice {
                    id,
                    name,
                    model,
                    kind,
                    protocol: CastProtocol::AirPlay,
                    ip,
                    port: svc.port,
                    raop_encryption: et,
                };
                upsert_device(&mut found, device);
            }
        }
        if !got_any && cast_rx.is_none() && raop_rx.is_none() {
            break;
        }
    }
    let _ = daemon.shutdown();
    found.sort_by_key(|a| a.name.to_lowercase());
    found
}

fn upsert_device(found: &mut Vec<CastDevice>, device: CastDevice) {
    match found.iter_mut().find(|d| d.id == device.id) {
        Some(existing) => *existing = device,
        None => found.push(device),
    }
}

/// Parses `<MAC>@<FriendlyName>._raop._tcp.local.` into `("raop:<MAC>", "<FriendlyName>")`.
pub fn parse_raop_fullname(fullname: &str) -> (String, String) {
    let instance = fullname
        .split("._raop._tcp")
        .next()
        .unwrap_or(fullname)
        .trim();
    if let Some((mac, name)) = instance.split_once('@') {
        let clean_name = if name.trim().is_empty() {
            "AirPlay speaker"
        } else {
            name.trim()
        };
        (format!("raop:{}", mac.to_ascii_lowercase()), clean_name.to_owned())
    } else {
        (format!("raop:{}", instance.to_ascii_lowercase()), instance.to_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_by_model_and_video_bit() {
        assert_eq!(CastKind::classify("Nest Audio", Some(2052)), CastKind::Speaker);
        assert_eq!(CastKind::classify("Chromecast", Some(4101)), CastKind::Tv);
        assert_eq!(CastKind::classify("Google Cast Group", Some(4101)), CastKind::Group);
        assert_eq!(CastKind::classify("Google Home", None), CastKind::Speaker);
    }

    #[test]
    fn parses_raop_service_instance_name() {
        let (id, name) = parse_raop_fullname("AABBCCDDEEFF@Living Room Speaker._raop._tcp.local.");
        assert_eq!(id, "raop:aabbccddeeff");
        assert_eq!(name, "Living Room Speaker");
    }
}
