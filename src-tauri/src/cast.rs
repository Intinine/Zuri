//! Shell glue for casting laptop audio: state in the snapshot, IPC commands,
//! the tray "Cast laptop audio to" submenu, and the controller event bridge.

use crate::dto::{CastDeviceDto, CastDto};
use crate::{AppState, SharedState, TRAY_ID, emit_snapshot};
use limelight_cast::{CastCommand, CastController, CastDevice, CastEvent};
use limelight_core::DeviceMeta;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{CheckMenuItem, IsMenuItem, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Runtime, State};

pub const MENU_PREFIX: &str = "cast:";
pub const MENU_STOP: &str = "cast_stop";
pub const MENU_SEARCH: &str = "cast_search";
const REDISCOVER_EVERY: Duration = Duration::from_secs(120);

pub struct CastState {
    controller: CastController,
    devices: Vec<CastDevice>,
    active: Option<String>,
    connecting: Option<String>,
    searching: bool,
    message: Option<String>,
}

impl CastState {
    pub fn new(controller: CastController) -> Self {
        Self {
            controller,
            devices: Vec::new(),
            active: None,
            connecting: None,
            searching: false,
            message: None,
        }
    }

    pub fn take_events(&mut self) -> Option<tokio::sync::mpsc::UnboundedReceiver<CastEvent>> {
        self.controller.take_events()
    }

    pub fn dto(&self, device_meta: &BTreeMap<String, DeviceMeta>) -> CastDto {
        CastDto {
            devices: self
                .devices
                .iter()
                .map(|d| {
                    let key = format!("cast:{}", d.id);
                    CastDeviceDto::from_device(d, device_meta.get(&key))
                })
                .collect(),
            active_id: self.active.clone(),
            connecting_id: self.connecting.clone(),
            is_searching: self.searching,
            message: self.message.clone(),
        }
    }

    pub fn active_name(&self) -> Option<&str> {
        let id = self.active.as_deref()?;
        self.devices
            .iter()
            .find(|d| d.id == id)
            .map(|d| d.name.as_str())
    }

    pub fn search(&mut self) {
        self.searching = true;
        self.controller.send(CastCommand::Discover);
    }

    /// Starts casting to `id`, or stops if it is already the active/connecting device.
    pub fn toggle(&mut self, id: &str) -> Result<(), String> {
        if self.active.as_deref() == Some(id) || self.connecting.as_deref() == Some(id) {
            self.stop();
            return Ok(());
        }
        self.start(id)
    }

    /// Starts casting to `id` unless it is already playing or connecting there.
    pub fn start(&mut self, id: &str) -> Result<(), String> {
        if self.active.as_deref() == Some(id) || self.connecting.as_deref() == Some(id) {
            return Ok(());
        }
        let device = self
            .devices
            .iter()
            .find(|d| d.id == id)
            .cloned()
            .ok_or_else(|| "That speaker is no longer on the network".to_owned())?;
        self.connecting = Some(device.id.clone());
        self.message = Some(format!("Connecting to {}…", device.name));
        self.controller.send(CastCommand::Start(device));
        Ok(())
    }

    pub fn stop(&mut self) {
        if self.active.is_some() || self.connecting.is_some() {
            self.controller.send(CastCommand::Stop);
        }
    }

    fn apply(&mut self, event: CastEvent) {
        match event {
            CastEvent::Devices(devices) => {
                self.searching = false;
                // Keep the device being cast to listed even if it missed this mDNS round.
                for keep in [&self.active, &self.connecting].into_iter().flatten() {
                    if !devices.iter().any(|d| &d.id == keep)
                        && let Some(d) = self.devices.iter().find(|d| &d.id == keep)
                    {
                        let mut merged = devices.clone();
                        merged.push(d.clone());
                        self.devices = merged;
                        return;
                    }
                }
                self.devices = devices;
            }
            CastEvent::Connecting(d) => {
                self.active = None;
                self.connecting = Some(d.id);
                self.message = Some(format!("Connecting to {}…", d.name));
            }
            CastEvent::Casting(d) => {
                self.connecting = None;
                self.active = Some(d.id);
                self.message = Some(format!("Casting laptop audio to {}", d.name));
            }
            CastEvent::Stopped { error } => {
                self.active = None;
                self.connecting = None;
                self.message = Some(error.unwrap_or_else(|| "Stopped casting".to_owned()));
            }
        }
    }

    /// A copy of what the tray submenu shows, taken under the state lock.
    pub fn menu_view(&self) -> CastMenuView {
        CastMenuView {
            devices: self.devices.clone(),
            active: self.active.clone(),
            connecting: self.connecting.clone(),
            searching: self.searching,
        }
    }
}

/// Tray menus are built on the main thread, and building one from another thread blocks
/// until the main thread runs it. Building from this copy, after the state lock is
/// released, keeps a background thread from holding the lock while the main thread
/// waits for it.
pub struct CastMenuView {
    devices: Vec<CastDevice>,
    active: Option<String>,
    connecting: Option<String>,
    searching: bool,
}

impl CastMenuView {
    /// The tray submenu listing every speaker as a check item.
    pub fn submenu<R: Runtime>(&self, app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
        let checks = self
            .devices
            .iter()
            .map(|d| {
                let busy = self.connecting.as_deref() == Some(d.id.as_str());
                let label = match (busy, d.model.is_empty()) {
                    (true, _) => format!("{} (connecting…)", d.name),
                    (false, true) => d.name.clone(),
                    (false, false) => format!("{} · {}", d.name, d.model),
                };
                let checked = self.active.as_deref() == Some(d.id.as_str()) || busy;
                CheckMenuItem::with_id(
                    app,
                    format!("{MENU_PREFIX}{}", d.id),
                    label,
                    true,
                    checked,
                    None::<&str>,
                )
            })
            .collect::<tauri::Result<Vec<_>>>()?;
        let empty = MenuItem::with_id(
            app,
            "cast_none",
            if self.searching {
                "Searching…"
            } else {
                "No speakers found"
            },
            false,
            None::<&str>,
        )?;
        let separator = PredefinedMenuItem::separator(app)?;
        let search = MenuItem::with_id(
            app,
            MENU_SEARCH,
            "Search for speakers",
            !self.searching,
            None::<&str>,
        )?;
        let stop = MenuItem::with_id(
            app,
            MENU_STOP,
            "Stop casting",
            self.active.is_some() || self.connecting.is_some(),
            None::<&str>,
        )?;

        let mut items: Vec<&dyn IsMenuItem<R>> =
            checks.iter().map(|c| c as &dyn IsMenuItem<R>).collect();
        if items.is_empty() {
            items.push(&empty);
        }
        items.extend([&separator as &dyn IsMenuItem<R>, &search, &stop]);
        Submenu::with_items(app, "Cast laptop audio to", true, &items)
    }
}

/// Handles a tray menu id if it belongs to casting. Returns false for other ids.
pub fn handle_menu(app: &AppHandle, state: &Arc<Mutex<AppState>>, id: &str) -> bool {
    {
        let mut guard = state.lock().expect("app state lock poisoned");
        if let Some(device_id) = id.strip_prefix(MENU_PREFIX) {
            if let Err(e) = guard.cast.toggle(device_id) {
                guard.cast.message = Some(e);
            }
        } else if id == MENU_STOP {
            guard.cast.stop();
        } else if id == MENU_SEARCH {
            guard.cast.search();
        } else {
            return false;
        }
    }
    refresh_tray_menu(app, state);
    emit_snapshot(app, state);
    true
}

pub fn refresh_tray_menu(app: &AppHandle, state: &Arc<Mutex<AppState>>) {
    let view = state
        .lock()
        .expect("app state lock poisoned")
        .cast
        .menu_view();
    let menu = crate::tray_menu(app, &view);
    if let (Ok(menu), Some(tray)) = (menu, app.tray_by_id(TRAY_ID)) {
        let _ = tray.set_menu(Some(menu));
    }
}

pub fn spawn_bridge(
    app: AppHandle,
    state: Arc<Mutex<AppState>>,
    mut rx: tokio::sync::mpsc::UnboundedReceiver<CastEvent>,
) {
    std::thread::Builder::new()
        .name("limelight-cast-bridge".into())
        .spawn(move || {
            while let Some(event) = rx.blocking_recv() {
                let notification = {
                    let mut guard = state.lock().expect("app state lock poisoned");
                    let note = match &event {
                        CastEvent::Stopped { error: Some(e) } => {
                            Some(("Casting stopped".to_owned(), e.clone()))
                        }
                        _ => None,
                    };
                    guard.cast.apply(event);
                    note.filter(|_| guard.settings.notifications_enabled)
                };
                if let Some((title, body)) = notification {
                    let guard = state.lock().expect("app state lock poisoned");
                    use limelight_platform::Notifier;
                    guard.notifier.notify(&title, &body);
                }
                refresh_tray_menu(&app, &state);
                emit_snapshot(&app, &state);
            }
        })
        .expect("failed to spawn limelight-cast-bridge");
}

/// Keeps the speaker list fresh (speakers come and go, DHCP leases change) while the
/// window is open. In the tray it searches once at startup and then only when asked
/// (tray "Search for speakers", an automation, or opening the window).
pub fn spawn_rediscovery(app: AppHandle, state: Arc<Mutex<AppState>>) {
    std::thread::Builder::new()
        .name("limelight-cast-rediscover".into())
        .spawn(move || {
            state.lock().expect("app state lock poisoned").cast.search();
            loop {
                std::thread::sleep(REDISCOVER_EVERY);
                if app.get_webview_window(crate::MAIN_WINDOW).is_some() {
                    state.lock().expect("app state lock poisoned").cast.search();
                }
            }
        })
        .expect("failed to spawn limelight-cast-rediscover");
}

#[tauri::command]
pub fn cast_search(app: AppHandle, state: State<'_, SharedState>) -> crate::dto::AppSnapshot {
    state
        .0
        .lock()
        .expect("app state lock poisoned")
        .cast
        .search();
    refresh_tray_menu(&app, &state.0);
    state.0.lock().expect("app state lock poisoned").snapshot()
}

#[tauri::command]
pub fn cast_toggle(
    id: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<crate::dto::AppSnapshot, String> {
    state
        .0
        .lock()
        .expect("app state lock poisoned")
        .cast
        .toggle(&id)?;
    refresh_tray_menu(&app, &state.0);
    emit_snapshot(&app, &state.0);
    Ok(state.0.lock().expect("app state lock poisoned").snapshot())
}

#[tauri::command]
pub fn cast_stop(app: AppHandle, state: State<'_, SharedState>) -> crate::dto::AppSnapshot {
    state.0.lock().expect("app state lock poisoned").cast.stop();
    refresh_tray_menu(&app, &state.0);
    state.0.lock().expect("app state lock poisoned").snapshot()
}
