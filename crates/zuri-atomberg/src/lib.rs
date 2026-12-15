//! Local control of Atomberg smart fans over the LAN: no cloud account, no key.
//!
//! A background thread listens on UDP 5625 for the beacons and state packets fans
//! broadcast. Commands go only to fans heard on that port, at the address they were
//! heard from.

mod protocol;

pub use protocol::{FanCommand, FanState, LightMode, TIMER_HOURS};

use protocol::{COMMAND_PORT, LISTEN_PORT, Packet};
use serde::Serialize;
use socket2::{Domain, Protocol, Socket, Type};
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// A fan is shown offline after this long without a beacon, and forgotten after `FORGET_AFTER`.
const OFFLINE_AFTER: Duration = Duration::from_secs(10);
const FORGET_AFTER: Duration = Duration::from_secs(600);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fan {
    /// The fan's MAC address, 12 lowercase hex digits.
    pub id: String,
    pub name: String,
    /// Atomberg's hardware series code, such as R1 or I1. Empty until a beacon names it.
    pub series: String,
    pub ip: Ipv4Addr,
    pub online: bool,
    /// The light can be dimmed (`Brightness`).
    pub dimmable: bool,
    /// The light switches between warm, cool and daylight (`LightMode`).
    pub light_modes: bool,
    /// `None` until the fan reports its state (it does after any change).
    pub state: Option<FanState>,
}

struct Entry {
    fan: Fan,
    seen: Instant,
}

#[derive(Default)]
struct Shared {
    fans: HashMap<String, Entry>,
    listen_error: Option<String>,
}

pub struct FanController {
    shared: Arc<Mutex<Shared>>,
    events: Option<mpsc::Receiver<()>>,
    notify: mpsc::Sender<()>,
}

impl FanController {
    /// Starts listening for fans. A bind failure is reported by `listen_error`.
    pub fn spawn() -> Self {
        let shared = Arc::new(Mutex::new(Shared::default()));
        let (notify, events) = mpsc::channel();
        match bind_listener() {
            Ok(socket) => {
                let (shared, notify) = (shared.clone(), notify.clone());
                std::thread::Builder::new()
                    .name("zuri-atomberg".into())
                    .spawn(move || listen(socket, &shared, &notify))
                    .expect("failed to spawn zuri-atomberg thread");
            }
            Err(e) => {
                tracing::warn!("atomberg: cannot listen on UDP {LISTEN_PORT}: {e}");
                shared.lock().expect("fan lock").listen_error = Some(format!(
                    "Can't listen for Atomberg fans on UDP port {LISTEN_PORT}: {e}"
                ));
            }
        }
        Self {
            shared,
            events: Some(events),
            notify,
        }
    }

    /// Fires whenever the fan list or a fan's state changes.
    pub fn take_events(&mut self) -> Option<mpsc::Receiver<()>> {
        self.events.take()
    }

    pub fn fans(&self) -> Vec<Fan> {
        let shared = self.shared.lock().expect("fan lock");
        let mut fans: Vec<Fan> = shared.fans.values().map(|e| e.fan.clone()).collect();
        fans.sort_by(|a, b| a.name.cmp(&b.name).then(a.id.cmp(&b.id)));
        fans
    }

    pub fn listen_error(&self) -> Option<String> {
        self.shared.lock().expect("fan lock").listen_error.clone()
    }

    /// Sends `cmd` to the fan with this id. Only fans heard on the LAN can be addressed.
    pub fn send(&self, id: &str, cmd: FanCommand) -> Result<(), String> {
        cmd.validate()?;
        let ip = {
            let shared = self.shared.lock().expect("fan lock");
            let entry = shared
                .fans
                .get(id)
                .ok_or_else(|| "That fan hasn't been seen on the network".to_owned())?;
            if !entry.fan.online {
                return Err(format!("{} is offline", entry.fan.name));
            }
            entry.fan.ip
        };
        let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
        socket
            .send_to(cmd.payload().as_bytes(), (ip, COMMAND_PORT))
            .map_err(|e| format!("Couldn't reach the fan: {e}"))?;

        let mut shared = self.shared.lock().expect("fan lock");
        if let Some(entry) = shared.fans.get_mut(id) {
            entry
                .fan
                .state
                .get_or_insert_with(FanState::default)
                .apply(&cmd);
        }
        drop(shared);
        let _ = self.notify.send(());
        Ok(())
    }
}

/// Shares the port with any other listener (the app and its MCP mode can both run).
fn bind_listener() -> std::io::Result<UdpSocket> {
    let socket = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    socket.set_reuse_address(true)?;
    socket.set_broadcast(true)?;
    socket.bind(&SocketAddr::from((Ipv4Addr::UNSPECIFIED, LISTEN_PORT)).into())?;
    let socket: UdpSocket = socket.into();
    socket.set_read_timeout(Some(Duration::from_secs(1)))?;
    Ok(socket)
}

fn listen(socket: UdpSocket, shared: &Mutex<Shared>, notify: &mpsc::Sender<()>) {
    let mut buf = [0u8; 2048];
    loop {
        let changed = match socket.recv_from(&mut buf) {
            Ok((len, SocketAddr::V4(from))) if is_lan(*from.ip()) => protocol::parse(&buf[..len])
                .is_some_and(|p| record(&mut shared.lock().expect("fan lock"), p, *from.ip())),
            Ok(_) => false,
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                false
            }
            Err(e) => {
                tracing::debug!("atomberg: receive failed: {e}");
                false
            }
        };
        let aged = age(&mut shared.lock().expect("fan lock"));
        if changed || aged {
            let _ = notify.send(());
        }
    }
}

fn is_lan(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local()
}

/// Applies one packet; returns whether anything visible changed.
fn record(shared: &mut Shared, packet: Packet, ip: Ipv4Addr) -> bool {
    let id = match &packet {
        Packet::Beacon { id, .. } | Packet::State { id, .. } => id.clone(),
    };
    let entry = shared.fans.entry(id.clone()).or_insert_with(|| Entry {
        fan: Fan {
            name: format!("Atomberg fan {}", id[8..].to_ascii_uppercase()),
            id,
            series: String::new(),
            ip,
            online: true,
            dimmable: false,
            light_modes: false,
            state: None,
        },
        seen: Instant::now(),
    });
    entry.seen = Instant::now();
    let before = (
        entry.fan.ip,
        entry.fan.online,
        entry.fan.series.clone(),
        entry.fan.state,
    );
    entry.fan.ip = ip;
    entry.fan.online = true;
    match packet {
        Packet::Beacon { series, .. } if !series.is_empty() => {
            entry.fan.dimmable = protocol::has_dimmable_light(&series);
            entry.fan.light_modes = protocol::has_light_modes(&series);
            entry.fan.series = series;
        }
        Packet::Beacon { .. } => {}
        Packet::State { state, .. } => entry.fan.state = Some(state),
    }
    before
        != (
            entry.fan.ip,
            entry.fan.online,
            entry.fan.series.clone(),
            entry.fan.state,
        )
}

fn age(shared: &mut Shared) -> bool {
    let now = Instant::now();
    let count = shared.fans.len();
    shared
        .fans
        .retain(|_, e| now.duration_since(e.seen) < FORGET_AFTER);
    let mut changed = shared.fans.len() != count;
    for entry in shared.fans.values_mut() {
        let online = now.duration_since(entry.seen) < OFFLINE_AFTER;
        if entry.fan.online != online {
            entry.fan.online = online;
            changed = true;
        }
    }
    changed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tracks_beacons_and_state() {
        let mut shared = Shared::default();
        let ip = Ipv4Addr::new(192, 168, 1, 40);
        let beacon = Packet::Beacon {
            id: "a1b2c3d4e5f6".into(),
            series: "I1".into(),
        };
        assert!(record(&mut shared, beacon, ip));
        let fan = &shared.fans["a1b2c3d4e5f6"].fan;
        assert_eq!(fan.name, "Atomberg fan E5F6");
        assert!(fan.dimmable && fan.light_modes && fan.state.is_none());

        let again = Packet::Beacon {
            id: "a1b2c3d4e5f6".into(),
            series: "I1".into(),
        };
        assert!(
            !record(&mut shared, again, ip),
            "a repeat beacon changes nothing"
        );

        let state = Packet::State {
            id: "a1b2c3d4e5f6".into(),
            state: FanState::from_bits(0x13),
        };
        assert!(record(&mut shared, state, ip));
        assert_eq!(shared.fans["a1b2c3d4e5f6"].fan.state.unwrap().speed, 3);

        shared.fans.get_mut("a1b2c3d4e5f6").unwrap().seen = Instant::now() - OFFLINE_AFTER;
        assert!(age(&mut shared));
        assert!(!shared.fans["a1b2c3d4e5f6"].fan.online);
    }

    #[test]
    fn only_lan_sources_count() {
        assert!(is_lan(Ipv4Addr::new(192, 168, 29, 5)));
        assert!(is_lan(Ipv4Addr::new(10, 0, 0, 2)));
        assert!(!is_lan(Ipv4Addr::new(8, 8, 8, 8)));
    }
}
