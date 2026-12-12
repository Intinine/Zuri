//! Runs automations at their time of day. One thread sleeps until the next minute
//! starts (or not at all while no automation is on) and runs whatever is due then.
//! Automations missed while the laptop slept or Zuri was closed are skipped, not run late.

use crate::dto::AppSnapshot;
use crate::{AppState, SharedState, cast, emit_snapshot};
use chrono::{Datelike, Local, NaiveDate, Timelike};
use limelight_atomberg::FanCommand;
use limelight_core::{Automation, AutomationAction, LightScope};
use limelight_platform::Notifier;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, State};

/// How long to wait for speakers to answer when an automation casts to one not seen yet.
const CAST_SEARCH_WAIT: Duration = Duration::from_secs(4);

pub fn spawn_scheduler(app: AppHandle, state: Arc<Mutex<AppState>>, changed: Receiver<()>) {
    std::thread::Builder::new()
        .name("zuri-automations".into())
        .spawn(move || {
            let mut last_checked: Option<(NaiveDate, u16)> = None;
            loop {
                let now = Local::now();
                let minute = (now.hour() * 60 + now.minute()) as u16;
                let key = (now.date_naive(), minute);
                let (due, any_enabled) = {
                    let guard = state.lock().expect("app state lock poisoned");
                    let automations = &guard.settings.automations;
                    let due: Vec<Automation> = if last_checked == Some(key) {
                        Vec::new()
                    } else {
                        let weekday = now.weekday().num_days_from_monday() as u8;
                        automations
                            .iter()
                            .filter(|a| a.is_due(weekday, minute))
                            .cloned()
                            .collect()
                    };
                    (due, automations.iter().any(|a| a.enabled))
                };
                last_checked = Some(key);
                for automation in &due {
                    execute(&app, &state, automation);
                }

                let woke = if any_enabled {
                    let into_minute = Duration::from_secs(u64::from(now.second()))
                        + Duration::from_nanos(u64::from(now.nanosecond() % 1_000_000_000));
                    // A little past the boundary so `Local::now()` is surely in the new minute.
                    let until_next = Duration::from_secs(60).saturating_sub(into_minute)
                        + Duration::from_millis(250);
                    changed.recv_timeout(until_next)
                } else {
                    changed.recv().map_err(|_| RecvTimeoutError::Disconnected)
                };
                if let Err(RecvTimeoutError::Disconnected) = woke {
                    break;
                }
            }
        })
        .expect("failed to spawn zuri-automations");
}

/// Runs every action of `automation`, then reports anything that didn't work.
/// May block for a few seconds (to find a speaker), so never call it on the main thread.
fn execute(app: &AppHandle, state: &Arc<Mutex<AppState>>, automation: &Automation) {
    let mut problems = Vec::new();
    let mut cast_changed = false;
    let mut cast_retry = None;
    {
        let mut guard = state.lock().expect("app state lock poisoned");
        for action in &automation.actions {
            match action {
                AutomationAction::Lights {
                    scope,
                    power,
                    brightness,
                    kelvin,
                } => {
                    let changed = match scope {
                        LightScope::All => {
                            guard.apply_lights(|_| true, *power, *brightness, *kelvin)
                        }
                        LightScope::Room(room) => guard.apply_lights(
                            |l| AppState::room_of(l).eq_ignore_ascii_case(room.trim()),
                            *power,
                            *brightness,
                            *kelvin,
                        ),
                        LightScope::Light(id) => guard.apply_lights(
                            |l| l.same_mac(id) || l.ip_address == *id,
                            *power,
                            *brightness,
                            *kelvin,
                        ),
                    };
                    if changed == 0 {
                        problems.push(match scope {
                            LightScope::All => "No lights are set up".to_owned(),
                            LightScope::Room(room) => format!("No lights are in {room}"),
                            LightScope::Light(_) => "That light was removed".to_owned(),
                        });
                    }
                }
                AutomationAction::Fan { id, power, speed } => {
                    let mut result = guard.fans.send(id, FanCommand::Power(*power));
                    if let (Ok(()), true, Some(speed)) = (&result, *power, speed) {
                        result = guard.fans.send(id, FanCommand::Speed(*speed));
                    }
                    if let Err(e) = result {
                        problems.push(e);
                    }
                }
                AutomationAction::CastStart { device_id } => {
                    cast_changed = true;
                    if guard.cast.start(device_id).is_err() {
                        // Not seen since the last search (common while in the tray): look again.
                        guard.cast.search();
                        cast_retry = Some(device_id.clone());
                    }
                }
                AutomationAction::CastStop => {
                    cast_changed = true;
                    guard.cast.stop();
                }
            }
        }
    }

    if let Some(device_id) = cast_retry {
        std::thread::sleep(CAST_SEARCH_WAIT);
        let mut guard = state.lock().expect("app state lock poisoned");
        if let Err(e) = guard.cast.start(&device_id) {
            problems.push(e);
        }
    }
    if cast_changed {
        cast::refresh_tray_menu(app, state);
    }
    emit_snapshot(app, state);

    if !problems.is_empty() {
        tracing::warn!("automation {:?}: {}", automation.name, problems.join("; "));
        let guard = state.lock().expect("app state lock poisoned");
        if guard.settings.notifications_enabled {
            guard.notifier.notify(
                &format!("“{}” didn't fully run", automation.name),
                &problems.join(". "),
            );
        }
    }
}

/// Adds a new automation or replaces the one with the same id.
#[tauri::command]
pub fn save_automation(
    automation: Automation,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<AppSnapshot, String> {
    let automation = automation.sanitized()?;
    let snapshot = {
        let mut guard = state.0.lock().expect("app state lock poisoned");
        let list = &mut guard.settings.automations;
        match list.iter_mut().find(|a| a.id == automation.id) {
            Some(existing) => *existing = automation,
            None => list.push(automation),
        }
        guard.save_settings();
        let _ = guard.automations_changed.send(());
        guard.snapshot()
    };
    emit_snapshot(&app, &state.0);
    Ok(snapshot)
}

#[tauri::command]
pub fn delete_automation(
    id: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> AppSnapshot {
    let snapshot = {
        let mut guard = state.0.lock().expect("app state lock poisoned");
        guard.settings.automations.retain(|a| a.id != id);
        guard.save_settings();
        let _ = guard.automations_changed.send(());
        guard.snapshot()
    };
    emit_snapshot(&app, &state.0);
    snapshot
}

/// Runs an automation now, whatever its schedule says.
#[tauri::command]
pub fn run_automation(
    id: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let automation = state
        .0
        .lock()
        .expect("app state lock poisoned")
        .settings
        .automations
        .iter()
        .find(|a| a.id == id)
        .cloned()
        .ok_or_else(|| "That automation was deleted".to_owned())?;
    let state = state.0.clone();
    std::thread::spawn(move || execute(&app, &state, &automation));
    Ok(())
}
