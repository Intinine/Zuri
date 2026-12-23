use crate::color::Rgb;
use crate::model::{LightProtocol, SavedDeviceRecord, SmartLight};
use crate::providers::matter::{MatterDiscoveredDevice, browse_matter_lan};
use crate::service::UniversalLightService;
use crate::settings::AppSettings;
use crate::storage::Storage;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;
use tokio::sync::mpsc;
use tokio::task::{JoinHandle as TokioTask, JoinSet};

const DEBOUNCE_DELAY: Duration = Duration::from_millis(150);

/// Callback invoked by the worker whenever an `Event` arrives so the UI wakes up.
pub type Waker = Arc<dyn Fn() + Send + Sync>;

#[derive(Clone, Debug, Default)]
pub struct DeviceTarget {
    pub protocol: LightProtocol,
    pub ip_address: String,
    pub mac_address: String,
}

/// Commands pushed from the UI thread to the background Tokio runtime.
#[derive(Clone, Debug)]
pub enum Command {
    Initialize,
    ScanNetwork,
    RefreshAll(Vec<DeviceTarget>),
    AddLightByIp(String),
    PairHueBridge(String),
    PairMatterDevice {
        setup_code: String,
        label: Option<String>,
    },
    SetPower {
        target: DeviceTarget,
        is_on: bool,
    },
    SetAllPower {
        targets: Vec<DeviceTarget>,
        is_on: bool,
    },
    SetBrightness {
        target: DeviceTarget,
        brightness: u8,
    },
    SetAllBrightness {
        targets: Vec<DeviceTarget>,
        brightness: u8,
    },
    SetColorTemperature {
        target: DeviceTarget,
        kelvin: u16,
    },
    SetRgb {
        target: DeviceTarget,
        rgb: Rgb,
    },
    SetScene {
        target: DeviceTarget,
        scene_id: u16,
        speed: Option<u8>,
    },
    SetSpeed {
        target: DeviceTarget,
        speed: u8,
    },
    PulseLight(DeviceTarget),
    RebootLight(DeviceTarget),
    SaveDevices(Vec<SavedDeviceRecord>),
    SaveSettings(Box<AppSettings>),
    Shutdown,
}

/// Events emitted by the Tokio runtime back to the UI thread.
#[derive(Clone, Debug)]
pub enum Event {
    Initialized {
        settings: AppSettings,
        saved_devices: Vec<SavedDeviceRecord>,
    },
    ScanCompleted(Vec<SmartLight>),
    RefreshCompleted(Vec<(String, Option<SmartLight>)>),
    DeviceProbed {
        ip: String,
        result: Option<SmartLight>,
    },
    HueBridgePaired {
        bridge_ip: String,
        bridge_mac: String,
        app_key: String,
        lights: Vec<SmartLight>,
    },
    HuePairingFailed {
        bridge_ip: String,
        message: String,
    },
    MatterLanDiscovered(Vec<MatterDiscoveredDevice>),
    MatterDevicePaired(SmartLight),
    MatterPairingFailed(String),
    PowerResult {
        ip: String,
        requested_on: bool,
        success: bool,
    },
    PulseResult {
        ip: String,
        success: bool,
    },
    RebootResult {
        ip: String,
        success: bool,
    },
    SettingsSaved,
    Error(String),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
enum DebounceKey {
    Brightness(String),
    ColorTemp(String),
    Rgb(String),
    AllBrightness,
}

/// Asynchronous engine owning all network sockets, timers, and disk persistence,
/// modeled on `ItIsNotKeshav/Zeus`'s two-halves channel architecture.
pub struct LightEngine {
    cmd_tx: mpsc::UnboundedSender<Command>,
    event_rx: Option<mpsc::UnboundedReceiver<Event>>,
    thread: Option<JoinHandle<()>>,
}

impl LightEngine {
    pub fn spawn(storage: Storage, service: UniversalLightService, waker: Waker) -> Self {
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel();
        let (event_tx, event_rx) = mpsc::unbounded_channel();

        let thread = std::thread::Builder::new()
            .name("zuri-engine".into())
            .spawn(move || {
                let rt = tokio::runtime::Builder::new_multi_thread()
                    .worker_threads(2)
                    .enable_all()
                    .build()
                    .expect("failed to initialize tokio runtime");
                rt.block_on(run_worker(storage, service, cmd_rx, event_tx, waker));
            })
            .expect("failed to spawn zuri-engine thread");

        Self {
            cmd_tx,
            event_rx: Some(event_rx),
            thread: Some(thread),
        }
    }

    /// Creates a detached handle (useful in offline/demo mode with no background runtime).
    pub fn detached() -> Self {
        let (cmd_tx, _cmd_rx) = mpsc::unbounded_channel();
        let (_event_tx, event_rx) = mpsc::unbounded_channel();
        Self {
            cmd_tx,
            event_rx: Some(event_rx),
            thread: None,
        }
    }

    pub fn send(&self, cmd: Command) {
        let _ = self.cmd_tx.send(cmd);
    }

    pub fn try_recv(&mut self) -> Option<Event> {
        self.event_rx.as_mut()?.try_recv().ok()
    }

    /// Transfers ownership of the event receiver to an async/background consumer.
    pub fn take_events(&mut self) -> Option<mpsc::UnboundedReceiver<Event>> {
        self.event_rx.take()
    }

    pub fn shutdown(&mut self) {
        let _ = self.cmd_tx.send(Command::Shutdown);
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for LightEngine {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn emit(tx: &mpsc::UnboundedSender<Event>, waker: &Waker, ev: Event) {
    if tx.send(ev).is_ok() {
        waker();
    }
}

async fn run_worker(
    storage: Storage,
    service: UniversalLightService,
    mut cmd_rx: mpsc::UnboundedReceiver<Command>,
    event_tx: mpsc::UnboundedSender<Event>,
    waker: Waker,
) {
    let mut debouncers: HashMap<DebounceKey, TokioTask<()>> = HashMap::new();

    while let Some(cmd) = cmd_rx.recv().await {
        match cmd {
            Command::Shutdown => break,
            Command::Initialize => {
                let settings = storage.load_settings().await;
                let saved_devices = storage.load_devices().await;
                service.set_hue_keys(&settings.hue_keys);
                service.set_matter_dir(storage.data_dir().join("matter"));
                emit(
                    &event_tx,
                    &waker,
                    Event::Initialized {
                        settings,
                        saved_devices,
                    },
                );
            }
            Command::ScanNetwork => {
                let service = service.clone();
                let event_tx_m = event_tx.clone();
                let waker_m = waker.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let lights = service.discover_all(Duration::from_millis(3000)).await;
                    emit(&event_tx, &waker, Event::ScanCompleted(lights));
                });
                tokio::spawn(async move {
                    let found = tokio::task::spawn_blocking(|| {
                        browse_matter_lan(Duration::from_millis(2500))
                    })
                    .await
                    .unwrap_or_default();
                    emit(&event_tx_m, &waker_m, Event::MatterLanDiscovered(found));
                });
            }
            Command::RefreshAll(targets) => {
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    if targets.is_empty() {
                        emit(&event_tx, &waker, Event::RefreshCompleted(Vec::new()));
                        return;
                    }

                    let mut set = JoinSet::new();
                    for target in targets {
                        let svc = service.clone();
                        set.spawn(async move {
                            let res = tokio::time::timeout(
                                Duration::from_millis(2200),
                                svc.probe_device(&target.ip_address, Some(target.protocol), false),
                            )
                            .await
                            .ok()
                            .flatten();
                            (target, res)
                        });
                    }

                    let mut results: Vec<(DeviceTarget, Option<SmartLight>)> = Vec::new();
                    while let Some(joined) = set.join_next().await {
                        if let Ok(item) = joined {
                            results.push(item);
                        }
                    }

                    let mut missing_protocols: Vec<LightProtocol> = Vec::new();
                    for (target, res) in &results {
                        if res.is_none()
                            && !SmartLight::normalized_mac(&target.mac_address).is_empty()
                            && !missing_protocols.contains(&target.protocol)
                        {
                            missing_protocols.push(target.protocol);
                        }
                    }

                    if !missing_protocols.is_empty() {
                        let discovered = service
                            .discover_protocols(&missing_protocols, Duration::from_millis(1500))
                            .await;
                        for (target, res) in &mut results {
                            if res.is_none()
                                && let Some(matched) =
                                    discovered.iter().find(|d| d.same_mac(&target.mac_address))
                            {
                                *res = Some(matched.clone());
                            }
                        }
                    }

                    let updates = results
                        .into_iter()
                        .map(|(target, res)| (target.ip_address, res))
                        .collect();
                    emit(&event_tx, &waker, Event::RefreshCompleted(updates));
                });
            }
            Command::AddLightByIp(raw_ip) => {
                let ip = raw_ip.trim().to_owned();
                if ip.parse::<IpAddr>().is_err() {
                    emit(
                        &event_tx,
                        &waker,
                        Event::Error(
                            "Please enter a valid IPv4 address (e.g. 192.168.1.100).".to_owned(),
                        ),
                    );
                    continue;
                }
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let result = service.probe_device(&ip, None, true).await;
                    emit(&event_tx, &waker, Event::DeviceProbed { ip, result });
                });
            }
            Command::PairHueBridge(raw_ip) => {
                let bridge_ip = raw_ip.trim().to_owned();
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    match service.pair_hue_bridge(&bridge_ip).await {
                        Ok(res) => emit(
                            &event_tx,
                            &waker,
                            Event::HueBridgePaired {
                                bridge_ip: res.bridge_ip,
                                bridge_mac: res.bridge_mac,
                                app_key: res.app_key,
                                lights: res.lights,
                            },
                        ),
                        Err(message) => emit(
                            &event_tx,
                            &waker,
                            Event::HuePairingFailed { bridge_ip, message },
                        ),
                    }
                });
            }
            Command::PairMatterDevice { setup_code, label } => {
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    match service.pair_matter_device(&setup_code, label).await {
                        Ok(light) => emit(&event_tx, &waker, Event::MatterDevicePaired(light)),
                        Err(msg) => emit(&event_tx, &waker, Event::MatterPairingFailed(msg)),
                    }
                });
            }
            Command::SetPower { target, is_on } => {
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let success = service
                        .set_state(target.protocol, &target.ip_address, is_on)
                        .await;
                    emit(
                        &event_tx,
                        &waker,
                        Event::PowerResult {
                            ip: target.ip_address,
                            requested_on: is_on,
                            success,
                        },
                    );
                });
            }
            Command::SetAllPower { targets, is_on } => {
                let service = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let mut set = JoinSet::new();
                    for target in targets {
                        let svc = service.clone();
                        set.spawn(async move {
                            let success = svc
                                .set_state(target.protocol, &target.ip_address, is_on)
                                .await;
                            (target.ip_address, success)
                        });
                    }
                    while let Some(Ok((ip, success))) = set.join_next().await {
                        if !success {
                            emit(
                                &event_tx,
                                &waker,
                                Event::PowerResult {
                                    ip,
                                    requested_on: is_on,
                                    success: false,
                                },
                            );
                        }
                    }
                });
            }
            Command::SetBrightness { target, brightness } => {
                let key = DebounceKey::Brightness(target.ip_address.clone());
                let svc = service.clone();
                schedule_debounced(&mut debouncers, key, async move {
                    let _ = svc
                        .set_brightness(target.protocol, &target.ip_address, brightness)
                        .await;
                });
            }
            Command::SetAllBrightness {
                targets,
                brightness,
            } => {
                let svc = service.clone();
                schedule_debounced(&mut debouncers, DebounceKey::AllBrightness, async move {
                    let mut set = JoinSet::new();
                    for target in targets {
                        let s = svc.clone();
                        set.spawn(async move {
                            let _ = s
                                .set_brightness(target.protocol, &target.ip_address, brightness)
                                .await;
                        });
                    }
                    while set.join_next().await.is_some() {}
                });
            }
            Command::SetColorTemperature { target, kelvin } => {
                let key = DebounceKey::ColorTemp(target.ip_address.clone());
                let svc = service.clone();
                schedule_debounced(&mut debouncers, key, async move {
                    let _ = svc
                        .set_color_temperature(target.protocol, &target.ip_address, kelvin)
                        .await;
                });
            }
            Command::SetRgb { target, rgb } => {
                let key = DebounceKey::Rgb(target.ip_address.clone());
                let svc = service.clone();
                schedule_debounced(&mut debouncers, key, async move {
                    let _ = svc
                        .set_rgb_color(target.protocol, &target.ip_address, rgb)
                        .await;
                });
            }
            Command::SetScene {
                target,
                scene_id,
                speed,
            } => {
                let svc = service.clone();
                tokio::spawn(async move {
                    let _ = svc
                        .set_scene(target.protocol, &target.ip_address, scene_id, speed)
                        .await;
                });
            }
            Command::SetSpeed { target, speed } => {
                let svc = service.clone();
                tokio::spawn(async move {
                    let _ = svc
                        .set_speed(target.protocol, &target.ip_address, speed)
                        .await;
                });
            }
            Command::PulseLight(target) => {
                let svc = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let success = svc.pulse_light(target.protocol, &target.ip_address).await;
                    emit(
                        &event_tx,
                        &waker,
                        Event::PulseResult {
                            ip: target.ip_address,
                            success,
                        },
                    );
                });
            }
            Command::RebootLight(target) => {
                let svc = service.clone();
                let event_tx = event_tx.clone();
                let waker = waker.clone();
                tokio::spawn(async move {
                    let success = svc.reboot_light(target.protocol, &target.ip_address).await;
                    emit(
                        &event_tx,
                        &waker,
                        Event::RebootResult {
                            ip: target.ip_address,
                            success,
                        },
                    );
                });
            }
            Command::SaveDevices(records) => {
                if let Err(err) = storage.save_devices(&records).await {
                    emit(&event_tx, &waker, Event::Error(err.to_string()));
                }
            }
            Command::SaveSettings(settings) => {
                if let Err(err) = storage.save_settings(&settings).await {
                    emit(&event_tx, &waker, Event::Error(err.to_string()));
                } else {
                    emit(&event_tx, &waker, Event::SettingsSaved);
                }
            }
        }
    }

    for (_, handle) in debouncers {
        handle.abort();
    }
}

fn schedule_debounced<F>(
    debouncers: &mut HashMap<DebounceKey, TokioTask<()>>,
    key: DebounceKey,
    fut: F,
) where
    F: std::future::Future<Output = ()> + Send + 'static,
{
    if let Some(prev) = debouncers.remove(&key) {
        prev.abort();
    }
    let handle = tokio::spawn(async move {
        tokio::time::sleep(DEBOUNCE_DELAY).await;
        fut.await;
    });
    debouncers.insert(key, handle);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::providers::LightProvider;
    use crate::service::tests::MockProvider;

    #[test]
    fn engine_coalesces_debounced_brightness_and_emits_events() {
        let dir = tempfile::tempdir().unwrap();
        let storage = Storage::new(
            dir.path().join("data"),
            dir.path().join("models"),
            Vec::new(),
        );

        let mock = Arc::new(MockProvider {
            proto: LightProtocol::WiZ,
            lights: vec![SmartLight {
                protocol: LightProtocol::WiZ,
                ip_address: "192.168.1.99".to_owned(),
                ..Default::default()
            }],
            ..Default::default()
        });
        let mut map: HashMap<LightProtocol, Arc<dyn LightProvider>> = HashMap::new();
        map.insert(LightProtocol::WiZ, mock.clone());
        let service = UniversalLightService::with_providers(map);

        let woke = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let woke_clone = woke.clone();
        let mut engine = LightEngine::spawn(
            storage,
            service,
            Arc::new(move || woke_clone.store(true, std::sync::atomic::Ordering::Relaxed)),
        );

        engine.send(Command::ScanNetwork);
        let target = DeviceTarget {
            protocol: LightProtocol::WiZ,
            ip_address: "192.168.1.99".to_owned(),
            ..Default::default()
        };
        for bri in [20, 40, 60, 85] {
            engine.send(Command::SetBrightness {
                target: target.clone(),
                brightness: bri,
            });
        }

        std::thread::sleep(Duration::from_millis(320));
        let calls = mock.calls.lock().unwrap().clone();
        assert_eq!(calls, vec!["bri:192.168.1.99:85".to_owned()]);

        let mut got_scan = false;
        while let Some(ev) = engine.try_recv() {
            if let Event::ScanCompleted(lights) = ev {
                assert_eq!(lights.len(), 1);
                got_scan = true;
            }
        }
        assert!(got_scan);
        assert!(woke.load(std::sync::atomic::Ordering::Relaxed));
        engine.shutdown();
    }

    #[test]
    fn refresh_all_recovers_device_by_mac_when_ip_changes() {
        let dir = tempfile::tempdir().unwrap();
        let storage = Storage::new(
            dir.path().join("data"),
            dir.path().join("models"),
            Vec::new(),
        );

        let mock = Arc::new(MockProvider {
            proto: LightProtocol::WiZ,
            lights: vec![SmartLight {
                protocol: LightProtocol::WiZ,
                ip_address: "192.168.1.55".to_owned(),
                mac_address: "98:77:d5:b8:20:ac".to_owned(),
                is_online: true,
                is_on: true,
                brightness: 77,
                ..Default::default()
            }],
            ..Default::default()
        });
        let mut map: HashMap<LightProtocol, Arc<dyn LightProvider>> = HashMap::new();
        map.insert(LightProtocol::WiZ, mock);
        let service = UniversalLightService::with_providers(map);

        let mut engine = LightEngine::spawn(storage, service, Arc::new(|| {}));
        engine.send(Command::RefreshAll(vec![DeviceTarget {
            protocol: LightProtocol::WiZ,
            ip_address: "192.168.1.14".to_owned(),
            mac_address: "9877d5b820ac".to_owned(),
        }]));

        std::thread::sleep(Duration::from_millis(250));
        let mut recovered = false;
        while let Some(ev) = engine.try_recv() {
            if let Event::RefreshCompleted(updates) = ev {
                assert_eq!(updates.len(), 1);
                let (old_ip, fresh) = &updates[0];
                assert_eq!(old_ip, "192.168.1.14");
                let light = fresh.as_ref().expect("expected MAC fallback recovery");
                assert_eq!(light.ip_address, "192.168.1.55");
                assert_eq!(light.brightness, 77);
                assert!(light.is_online);
                recovered = true;
            }
        }
        assert!(recovered);
        engine.shutdown();
    }
}
