use crate::color::Rgb;
use serde::{Deserialize, Deserializer, Serialize};

/// Visual theme preference for the Limelight UI.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub enum ThemeMode {
    #[default]
    Dark,
    Light,
}

impl<'de> Deserialize<'de> for ThemeMode {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        match raw.trim().to_ascii_lowercase().as_str() {
            "light" | "frosted" => Ok(Self::Light),
            _ => Ok(Self::Dark),
        }
    }
}

impl ThemeMode {
    pub const ALL: &'static [Self] = &[Self::Dark, Self::Light];

    pub const fn label(self) -> &'static str {
        match self {
            Self::Dark => "Dark",
            Self::Light => "Light",
        }
    }
}

/// Studio background preset for legacy compatibility.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StudioBackground {
    #[default]
    Dark,
    Studio,
    Warm,
}

pub fn default_rooms() -> Vec<String> {
    vec![
        "Bedroom".to_owned(),
        "Kitchen".to_owned(),
        "Living Room".to_owned(),
        "Office".to_owned(),
    ]
}

/// Persistent application settings with backward-compatible field aliases.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
pub struct AppSettings {
    #[serde(alias = "model_directory")]
    pub model_directory: String,
    #[serde(alias = "auto_refresh_interval_seconds")]
    pub auto_refresh_interval_seconds: u32,
    #[serde(alias = "bloom_intensity")]
    pub bloom_intensity: f64,
    #[serde(alias = "studio_exposure")]
    pub studio_exposure: f64,
    #[serde(alias = "studio_background")]
    pub studio_background: StudioBackground,
    #[serde(alias = "last_loaded_model_path")]
    pub last_loaded_model_path: String,
    #[serde(alias = "selected_bulb_mesh_name")]
    pub selected_bulb_mesh_name: String,
    #[serde(alias = "theme_mode")]
    pub theme_mode: ThemeMode,
    #[serde(alias = "ambient_tint_enabled")]
    pub ambient_tint_enabled: bool,
    #[serde(alias = "notifications_enabled")]
    pub notifications_enabled: bool,
    #[serde(alias = "minimize_to_tray")]
    pub minimize_to_tray: bool,
    #[serde(alias = "acrylic_blur")]
    pub acrylic_blur: f64,
    #[serde(alias = "window_transparency")]
    pub window_transparency: f64,
    #[serde(alias = "transparency_enabled")]
    pub transparency_enabled: bool,
    #[serde(alias = "window_opacity")]
    pub window_opacity: f64,
    #[serde(alias = "accent_color")]
    pub accent_color: Rgb,
    #[serde(alias = "accent_tint_enabled")]
    pub accent_tint_enabled: bool,
    #[serde(alias = "rooms")]
    pub rooms: Vec<String>,
    #[serde(alias = "custom_presets")]
    pub custom_presets: Vec<Rgb>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            model_directory: String::new(),
            auto_refresh_interval_seconds: 10,
            bloom_intensity: 1.5,
            studio_exposure: 1.0,
            studio_background: StudioBackground::Dark,
            last_loaded_model_path: String::new(),
            selected_bulb_mesh_name: String::new(),
            theme_mode: ThemeMode::Dark,
            ambient_tint_enabled: true,
            notifications_enabled: true,
            minimize_to_tray: false,
            acrylic_blur: 24.0,
            window_transparency: 0.35,
            transparency_enabled: true,
            window_opacity: 0.25,
            accent_color: Rgb::new(253, 253, 131),
            accent_tint_enabled: true,
            rooms: default_rooms(),
            custom_presets: vec![
                Rgb::new(255, 69, 69),   // #ff4545
                Rgb::new(175, 180, 255), // #afb4ff
                Rgb::new(156, 255, 85),  // #9cff55
                Rgb::new(255, 179, 79),  // #ffb34f
                Rgb::new(231, 68, 210),  // #e744d2
            ],
        }
    }
}

impl AppSettings {
    /// Clamps auto-refresh interval to the supported `[5, 60]` second range.
    pub fn refresh_interval_secs(&self) -> u64 {
        u64::from(self.auto_refresh_interval_seconds.clamp(5, 60))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_legacy_winui_settings_json() {
        let raw = r#"{
          "ModelDirectory": "C:\\Users\\test\\Models",
          "AutoRefreshIntervalSeconds": 15,
          "BloomIntensity": 1.8,
          "StudioExposure": 1.1,
          "StudioBackground": "warm",
          "LastLoadedModelPath": "",
          "SelectedBulbMeshName": "",
          "ThemeMode": "Midnight"
        }"#;
        let parsed: AppSettings = serde_json::from_str(raw).unwrap();
        assert_eq!(parsed.auto_refresh_interval_seconds, 15);
        assert_eq!(parsed.studio_background, StudioBackground::Warm);
        assert_eq!(parsed.theme_mode, ThemeMode::Dark);
        assert_eq!(parsed.rooms.len(), 4);
    }
}
