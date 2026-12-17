use crate::SharedState;
use serde::Serialize;
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

pub const UPDATE_EVENT: &str = "zuri://update";
const INITIAL_CHECK_DELAY: Duration = Duration::from_secs(3);
const PERIODIC_CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UpdateStage {
    Idle,
    Checking,
    UpToDate,
    Available,
    Downloading,
    Installing,
    Error,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStateDto {
    pub app_name: String,
    pub current_version: String,
    pub stage: UpdateStage,
    pub available_version: Option<String>,
    pub release_notes: Option<String>,
    pub progress: Option<u8>,
    pub error: Option<String>,
    pub last_checked_ms: Option<u64>,
}

pub struct UpdaterManager {
    state: Arc<Mutex<UpdateStateDto>>,
    pending: Arc<tokio::sync::Mutex<Option<Update>>>,
    op_lock: Arc<tokio::sync::Mutex<()>>,
    last_attempt: Arc<Mutex<Option<Instant>>>,
}

impl UpdaterManager {
    pub fn new(app_name: impl Into<String>, current_version: impl Into<String>) -> Self {
        Self {
            state: Arc::new(Mutex::new(UpdateStateDto {
                app_name: app_name.into(),
                current_version: current_version.into(),
                stage: UpdateStage::Idle,
                available_version: None,
                release_notes: None,
                progress: None,
                error: None,
                last_checked_ms: None,
            })),
            pending: Arc::new(tokio::sync::Mutex::new(None)),
            op_lock: Arc::new(tokio::sync::Mutex::new(())),
            last_attempt: Arc::new(Mutex::new(None)),
        }
    }

    pub fn snapshot(&self) -> UpdateStateDto {
        self.state.lock().expect("updater state lock poisoned").clone()
    }

    /// Returns true when opening the window should kick off a fresh update check.
    pub fn should_check_on_open(&self) -> bool {
        let stage = self.state.lock().expect("updater state lock poisoned").stage;
        if matches!(
            stage,
            UpdateStage::Checking
                | UpdateStage::Available
                | UpdateStage::Downloading
                | UpdateStage::Installing
        ) {
            return false;
        }
        let guard = self.last_attempt.lock().expect("updater attempt lock poisoned");
        match *guard {
            None => true,
            Some(at) => at.elapsed() >= PERIODIC_CHECK_INTERVAL,
        }
    }

    fn emit_snapshot(&self, app: &AppHandle) -> UpdateStateDto {
        let dto = self.snapshot();
        let _ = app.emit(UPDATE_EVENT, &dto);
        dto
    }

    pub async fn check(&self, app: &AppHandle, background: bool) -> UpdateStateDto {
        let _guard = self.op_lock.lock().await;
        {
            let mut st = self.state.lock().expect("updater state lock poisoned");
            if matches!(st.stage, UpdateStage::Downloading | UpdateStage::Installing) {
                return st.clone();
            }
            if !background || st.stage != UpdateStage::Available {
                st.stage = UpdateStage::Checking;
                st.error = None;
                st.progress = None;
            }
        }
        *self.last_attempt.lock().expect("updater attempt lock poisoned") = Some(Instant::now());
        if !background {
            self.emit_snapshot(app);
        }

        let outcome = match app.updater() {
            Ok(updater) => updater.check().await.map_err(|e| format_updater_error(&e)),
            Err(e) => Err(format_updater_error(&e)),
        };

        let now = now_epoch_ms();
        match outcome {
            Ok(Some(update)) => {
                let version = update.version.clone();
                let notes = update.body.clone();
                *self.pending.lock().await = Some(update);
                let mut st = self.state.lock().expect("updater state lock poisoned");
                st.stage = UpdateStage::Available;
                st.available_version = Some(version);
                st.release_notes = notes;
                st.progress = None;
                st.error = None;
                st.last_checked_ms = Some(now);
            }
            Ok(None) => {
                *self.pending.lock().await = None;
                let mut st = self.state.lock().expect("updater state lock poisoned");
                st.stage = UpdateStage::UpToDate;
                st.available_version = None;
                st.release_notes = None;
                st.progress = None;
                st.error = None;
                st.last_checked_ms = Some(now);
            }
            Err(msg) => {
                let has_pending = self.pending.lock().await.is_some();
                let mut st = self.state.lock().expect("updater state lock poisoned");
                if background && has_pending {
                    st.last_checked_ms = Some(now);
                } else {
                    st.stage = UpdateStage::Error;
                    st.progress = None;
                    st.error = Some(msg);
                    st.last_checked_ms = Some(now);
                }
            }
        }

        self.emit_snapshot(app)
    }

    pub async fn install(&self, app: &AppHandle) -> Result<UpdateStateDto, String> {
        let _guard = self.op_lock.lock().await;
        let maybe_update = self.pending.lock().await.take();
        let update = match maybe_update {
            Some(u) => u,
            None => {
                let updater = app.updater().map_err(|e| format_updater_error(&e))?;
                match updater.check().await.map_err(|e| format_updater_error(&e))? {
                    Some(u) => u,
                    None => {
                        let mut st = self.state.lock().expect("updater state lock poisoned");
                        st.stage = UpdateStage::UpToDate;
                        st.available_version = None;
                        st.release_notes = None;
                        st.progress = None;
                        st.error = None;
                        st.last_checked_ms = Some(now_epoch_ms());
                        drop(st);
                        return Ok(self.emit_snapshot(app));
                    }
                }
            }
        };

        let available_version = update.version.clone();
        let release_notes = update.body.clone();
        {
            let mut st = self.state.lock().expect("updater state lock poisoned");
            st.stage = UpdateStage::Downloading;
            st.available_version = Some(available_version);
            st.release_notes = release_notes;
            st.progress = Some(0);
            st.error = None;
        }
        self.emit_snapshot(app);

        let downloaded = Arc::new(AtomicU64::new(0));
        let last_pct = Arc::new(AtomicU8::new(0));
        let state_dl = self.state.clone();
        let app_dl = app.clone();
        let state_fin = self.state.clone();
        let app_fin = app.clone();

        let install_res = update
            .download_and_install(
                move |chunk_len, content_len| {
                    let total_dl =
                        downloaded.fetch_add(chunk_len as u64, Ordering::Relaxed) + chunk_len as u64;
                    if let Some(total) = content_len
                        && total > 0
                    {
                        let pct = ((total_dl.saturating_mul(100)) / total).min(100) as u8;
                        let prev = last_pct.load(Ordering::Relaxed);
                        if pct > prev {
                            last_pct.store(pct, Ordering::Relaxed);
                            let dto = {
                                let mut st = state_dl.lock().expect("updater state lock poisoned");
                                st.progress = Some(pct);
                                st.clone()
                            };
                            let _ = app_dl.emit(UPDATE_EVENT, &dto);
                        }
                    }
                },
                move || {
                    let dto = {
                        let mut st = state_fin.lock().expect("updater state lock poisoned");
                        st.stage = UpdateStage::Installing;
                        st.progress = Some(100);
                        st.clone()
                    };
                    let _ = app_fin.emit(UPDATE_EVENT, &dto);
                },
            )
            .await;

        match install_res {
            Ok(()) => {
                if let Some(shared) = app.try_state::<SharedState>()
                    && let Ok(mut guard) = shared.0.lock()
                {
                    guard.cast.stop();
                }
                app.restart();
            }
            Err(err) => {
                let msg = format_updater_error(&err);
                {
                    let mut st = self.state.lock().expect("updater state lock poisoned");
                    st.stage = UpdateStage::Error;
                    st.progress = None;
                    st.error = Some(msg.clone());
                }
                self.emit_snapshot(app);
                Err(msg)
            }
        }
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

fn format_updater_error(err: &tauri_plugin_updater::Error) -> String {
    let raw = err.to_string();
    let lower = raw.to_ascii_lowercase();
    if lower.contains("404") || lower.contains("not found") || lower.contains("could not fetch a valid release json") {
        "No published update manifest found yet".to_owned()
    } else if lower.contains("dns") || lower.contains("connect") || lower.contains("timed out") {
        "Could not reach the update server".to_owned()
    } else {
        raw
    }
}

/// Runs an initial update check shortly after launch and repeats periodically in the background.
pub fn spawn_background_checks(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(INITIAL_CHECK_DELAY).await;
        if let Some(manager) = app.try_state::<UpdaterManager>() {
            let _ = manager.check(&app, true).await;
        }
        let mut interval = tokio::time::interval(PERIODIC_CHECK_INTERVAL);
        interval.tick().await;
        loop {
            interval.tick().await;
            if let Some(manager) = app.try_state::<UpdaterManager>() {
                let _ = manager.check(&app, true).await;
            }
        }
    });
}

/// Triggers a non-blocking update check when the window is reopened after sitting in the tray.
pub fn trigger_check_if_stale(app: &AppHandle) {
    let Some(manager) = app.try_state::<UpdaterManager>() else {
        return;
    };
    if !manager.should_check_on_open() {
        return;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(mgr) = handle.try_state::<UpdaterManager>() {
            let _ = mgr.check(&handle, true).await;
        }
    });
}

#[tauri::command]
pub fn get_update_state(manager: State<'_, UpdaterManager>) -> UpdateStateDto {
    manager.snapshot()
}

#[tauri::command]
pub async fn check_for_updates(
    app: AppHandle,
    manager: State<'_, UpdaterManager>,
) -> Result<UpdateStateDto, String> {
    Ok(manager.check(&app, false).await)
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    manager: State<'_, UpdaterManager>,
) -> Result<UpdateStateDto, String> {
    manager.install(&app).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initial_state_and_stale_check_defaults() {
        let mgr = UpdaterManager::new("Zuri", "2.0.0");
        let snap = mgr.snapshot();
        assert_eq!(snap.app_name, "Zuri");
        assert_eq!(snap.current_version, "2.0.0");
        assert_eq!(snap.stage, UpdateStage::Idle);
        assert!(mgr.should_check_on_open());
    }
}
