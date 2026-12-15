use std::path::{Path, PathBuf};

/// Resolves OS-appropriate storage, config, log, and model directories.
pub trait AppPaths: Send + Sync {
    fn data_dir(&self) -> &Path;
    fn model_dir(&self) -> &Path;
    fn log_file(&self) -> PathBuf;
    fn legacy_devices_paths(&self) -> Vec<PathBuf>;
}

#[derive(Clone, Debug)]
pub struct OsAppPaths {
    data_dir: PathBuf,
    model_dir: PathBuf,
    legacy_paths: Vec<PathBuf>,
}

impl Default for OsAppPaths {
    fn default() -> Self {
        Self::new()
    }
}

impl OsAppPaths {
    pub fn new() -> Self {
        let proj = directories::ProjectDirs::from("io", "zuri", "Zuri");

        #[cfg(target_os = "windows")]
        let (data_dir, legacy_paths) = {
            let local = std::env::var_os("LOCALAPPDATA")
                .map(PathBuf::from)
                .or_else(|| proj.as_ref().map(|p| p.data_local_dir().to_path_buf()))
                .unwrap_or_else(|| PathBuf::from("."));
            let current = local.join("Zuri");
            let legacy = vec![local.join("Limelight").join("devices.json"), local.join("WiZLightControl").join("devices.json")];
            (current, legacy)
        };

        #[cfg(not(target_os = "windows"))]
        let (data_dir, legacy_paths) = {
            let current = proj
                .as_ref()
                .map(|p| p.data_local_dir().to_path_buf())
                .unwrap_or_else(|| PathBuf::from(".zuri"));
            (current, Vec::new())
        };

        let model_dir = data_dir.join("Models");
        Self {
            data_dir,
            model_dir,
            legacy_paths,
        }
    }

    pub fn from_root(root: PathBuf) -> Self {
        let model_dir = root.join("Models");
        Self {
            data_dir: root,
            model_dir,
            legacy_paths: Vec::new(),
        }
    }
}

impl AppPaths for OsAppPaths {
    fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    fn model_dir(&self) -> &Path {
        &self.model_dir
    }

    fn log_file(&self) -> PathBuf {
        self.data_dir.join("zuri.log")
    }

    fn legacy_devices_paths(&self) -> Vec<PathBuf> {
        self.legacy_paths.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_root_paths_isolate_files() {
        let paths = OsAppPaths::from_root(PathBuf::from("/tmp/zuri-test"));
        assert!(paths.model_dir().ends_with("Models"));
        assert!(paths.log_file().ends_with("zuri.log"));
        assert!(paths.legacy_devices_paths().is_empty());
    }
}
