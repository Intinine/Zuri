//! Shell glue for Atomberg fans: the snapshot field, the IPC command, and the bridge
//! that pushes a fresh snapshot whenever a fan appears or reports a change.

use crate::dto::{FanDto, FansDto};
use crate::{AppState, SharedState, emit_snapshot};
use limelight_atomberg::{FanCommand, FanController};
use limelight_core::DeviceMeta;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, State};

pub fn dto(controller: &FanController, device_meta: &BTreeMap<String, DeviceMeta>) -> FansDto {
    FansDto {
        fans: controller
            .fans()
            .into_iter()
            .map(|f| {
                let key = format!("fan:{}", f.id);
                FanDto::from_fan(&f, device_meta.get(&key))
            })
            .collect(),
        error: controller.listen_error(),
    }
}

pub fn spawn_bridge(
    app: AppHandle,
    state: Arc<Mutex<AppState>>,
    rx: std::sync::mpsc::Receiver<()>,
) {
    std::thread::Builder::new()
        .name("zuri-fans-bridge".into())
        .spawn(move || {
            while rx.recv().is_ok() {
                // Collapse a burst (beacons from several fans) into one snapshot.
                while rx.try_recv().is_ok() {}
                emit_snapshot(&app, &state);
            }
        })
        .expect("failed to spawn zuri-fans-bridge");
}

#[tauri::command]
pub fn fan_command(
    id: String,
    command: FanCommand,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<crate::dto::AppSnapshot, String> {
    state
        .0
        .lock()
        .expect("app state lock poisoned")
        .fans
        .send(&id, command)?;
    emit_snapshot(&app, &state.0);
    Ok(state.0.lock().expect("app state lock poisoned").snapshot())
}
