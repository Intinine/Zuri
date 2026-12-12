use crate::model::SavedDeviceRecord;
use crate::settings::AppSettings;
use serde::Serialize;
use serde::de::DeserializeOwned;
use std::path::{Path, PathBuf};

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("I/O error accessing {path}: {source}")]
    Io {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("JSON serialization error for {path}: {source}")]
    Json {
        path: PathBuf,
        source: serde_json::Error,
    },
}

/// Atomic JSON persistence for `devices.json` and `settings.json`.
#[derive(Clone, Debug)]
pub struct Storage {
    data_dir: PathBuf,
    default_model_dir: PathBuf,
    legacy_devices_paths: Vec<PathBuf>,
}

impl Storage {
    pub fn new(
        data_dir: PathBuf,
        default_model_dir: PathBuf,
        legacy_devices_paths: Vec<PathBuf>,
    ) -> Self {
        Self {
            data_dir,
            default_model_dir,
            legacy_devices_paths,
        }
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn devices_file(&self) -> PathBuf {
        self.data_dir.join("devices.json")
    }

    pub fn settings_file(&self) -> PathBuf {
        self.data_dir.join("settings.json")
    }

    pub async fn load_settings(&self) -> AppSettings {
        let mut settings: AppSettings = self
            .read_json_or_default(&self.settings_file())
            .await
            .unwrap_or_default();
        if settings.model_directory.trim().is_empty() {
            settings.model_directory = self.default_model_dir.to_string_lossy().into_owned();
        }
        settings
    }

    pub async fn save_settings(&self, settings: &AppSettings) -> Result<(), StorageError> {
        self.write_json_atomic(&self.settings_file(), settings)
            .await
    }

    pub async fn load_devices(&self) -> Vec<SavedDeviceRecord> {
        let primary = self.devices_file();
        if primary.exists() {
            return self
                .read_json_or_default(&primary)
                .await
                .unwrap_or_default();
        }
        for fallback in &self.legacy_devices_paths {
            if fallback.exists()
                && let Some(records) = self.read_json_or_default(fallback).await
            {
                return records;
            }
        }
        Vec::new()
    }

    pub async fn save_devices(&self, records: &[SavedDeviceRecord]) -> Result<(), StorageError> {
        self.write_json_atomic(&self.devices_file(), records).await
    }

    async fn read_json_or_default<T: DeserializeOwned>(&self, path: &Path) -> Option<T> {
        let raw = tokio::fs::read_to_string(path).await.ok()?;
        serde_json::from_str::<T>(&raw).ok()
    }

    async fn write_json_atomic<T: Serialize + ?Sized>(
        &self,
        path: &Path,
        value: &T,
    ) -> Result<(), StorageError> {
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|source| StorageError::Io {
                    path: parent.to_path_buf(),
                    source,
                })?;
        }

        let json = serde_json::to_string_pretty(value).map_err(|source| StorageError::Json {
            path: path.to_path_buf(),
            source,
        })?;

        let tmp = path.with_extension("json.tmp");
        tokio::fs::write(&tmp, json.as_bytes())
            .await
            .map_err(|source| StorageError::Io {
                path: tmp.clone(),
                source,
            })?;

        // Rename atomically; on Windows replace if destination already exists.
        #[cfg(windows)]
        if path.exists() {
            let _ = tokio::fs::remove_file(path).await;
        }
        tokio::fs::rename(&tmp, path)
            .await
            .map_err(|source| StorageError::Io {
                path: path.to_path_buf(),
                source,
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::icons::LightIconKind;
    use crate::model::LightProtocol;

    #[tokio::test]
    async fn saves_and_loads_settings_and_devices_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let data_dir = dir.path().join("data");
        let models_dir = dir.path().join("models");
        let storage = Storage::new(data_dir, models_dir.clone(), Vec::new());

        let settings = storage.load_settings().await;
        assert_eq!(settings.model_directory, models_dir.to_string_lossy());

        let mut custom = settings.clone();
        custom.auto_refresh_interval_seconds = 25;
        storage.save_settings(&custom).await.unwrap();
        let reloaded = storage.load_settings().await;
        assert_eq!(reloaded.auto_refresh_interval_seconds, 25);

        let devices = vec![SavedDeviceRecord {
            ip_address: "192.168.1.50".to_owned(),
            custom_name: "Studio Key".to_owned(),
            protocol: LightProtocol::WLED,
            icon_type: LightIconKind::LightStrip,
            ..Default::default()
        }];
        storage.save_devices(&devices).await.unwrap();
        assert_eq!(storage.load_devices().await, devices);
    }

    #[tokio::test]
    async fn falls_back_to_legacy_devices_file_when_primary_missing() {
        let dir = tempfile::tempdir().unwrap();
        let legacy = dir.path().join("legacy_devices.json");
        tokio::fs::write(
            &legacy,
            r#"[{"IpAddress":"10.0.0.12","Protocol":1,"CustomName":"Bedside"}]"#,
        )
        .await
        .unwrap();

        let storage = Storage::new(
            dir.path().join("new_data"),
            dir.path().join("models"),
            vec![legacy],
        );
        let loaded = storage.load_devices().await;
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].protocol, LightProtocol::Yeelight);
        assert_eq!(loaded[0].custom_name, "Bedside");
    }
}
