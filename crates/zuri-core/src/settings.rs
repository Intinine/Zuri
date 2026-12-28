use crate::automation::Automation;
use crate::color::Rgb;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;

/// Visual theme preference for the Zuri UI.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub enum ThemeMode {
    #[default]
    Dark,
    Light,
    System,
}

impl<'de> Deserialize<'de> for ThemeMode {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        match raw.trim().to_ascii_lowercase().as_str() {
            "light" | "frosted" => Ok(Self::Light),
            "system" | "auto" => Ok(Self::System),
            _ => Ok(Self::Dark),
        }
    }
}

impl ThemeMode {
    pub const ALL: &'static [Self] = &[Self::Dark, Self::Light, Self::System];

    pub const fn label(self) -> &'static str {
        match self {
            Self::Dark => "Dark",
            Self::Light => "Light",
            Self::System => "System",
        }
    }
}

/// Which design the window wears. `Glass` follows [`ThemeMode`]; the others have one
/// fixed palette each and paint an opaque window.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub enum Theme {
    #[default]
    Glass,
    Swiss,
    Revu,
    Poster,
}

impl<'de> Deserialize<'de> for Theme {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        match raw.trim().to_ascii_lowercase().as_str() {
            "swiss" => Ok(Self::Swiss),
            "revu" => Ok(Self::Revu),
            "poster" => Ok(Self::Poster),
            _ => Ok(Self::Glass),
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

/// User-configured metadata (custom name, room, icon) for non-light devices
/// such as fans and cast speakers, keyed by `"<kind>:<id>"`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
pub struct DeviceMeta {
    #[serde(alias = "custom_name")]
    pub custom_name: String,
    #[serde(alias = "room")]
    pub room: String,
    #[serde(alias = "icon_type")]
    pub icon_type: String,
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
    #[serde(alias = "theme")]
    pub theme: Theme,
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
    /// Show sample lights instead of real devices. Off by default.
    #[serde(alias = "demo_mode")]
    pub demo_mode: bool,
    /// Time-of-day routines, run while the app is open or in the tray.
    #[serde(alias = "automations")]
    pub automations: Vec<Automation>,
    /// Per-device overrides (name, room, icon) for fans and cast devices.
    #[serde(alias = "device_meta")]
    pub device_meta: BTreeMap<String, DeviceMeta>,
    /// Show devices on the left and open controls, automations, or settings on the right.
    #[serde(alias = "two_pane_layout")]
    pub two_pane_layout: bool,
    /// Persisted Philips Hue Bridge CLIP API application keys, keyed by normalized bridge MAC or IP.
    #[serde(alias = "hue_keys")]
    pub hue_keys: BTreeMap<String, String>,
    /// Whether the `zuri --mcp` server allows AI agent tool calls. On by default.
    #[serde(alias = "mcp_enabled")]
    pub mcp_enabled: bool,
    /// Custom device ordering keys (`"light:<ip>"`, `"fan:<id>"`, `"cast:<id>"`).
    #[serde(alias = "device_order")]
    pub device_order: Vec<String>,
    /// Custom room icons keyed by lowercase room name.
    #[serde(alias = "room_icons")]
    pub room_icons: BTreeMap<String, String>,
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
            theme: Theme::Glass,
            theme_mode: ThemeMode::Dark,
            ambient_tint_enabled: true,
            notifications_enabled: true,
            minimize_to_tray: true,
            acrylic_blur: 24.0,
            window_transparency: 0.35,
            transparency_enabled: true,
            window_opacity: 0.25,
            accent_color: Rgb::new(253, 253, 131),
            accent_tint_enabled: true,
            rooms: default_rooms(),
            custom_presets: Vec::new(),
            demo_mode: false,
            automations: Vec::new(),
            device_meta: BTreeMap::new(),
            two_pane_layout: false,
            hue_keys: BTreeMap::new(),
            mcp_enabled: true,
            device_order: Vec::new(),
            room_icons: BTreeMap::new(),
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
        assert_eq!(parsed.theme, Theme::Glass, "older settings keep the glass look");
        assert_eq!(parsed.rooms.len(), 4);
        assert!(!parsed.demo_mode, "demo mode must default to off");
        assert!(!parsed.two_pane_layout, "two-pane layout must default to off");
    }

    #[test]
    fn theme_round_trips_and_unknown_names_fall_back_to_glass() {
        for theme in [Theme::Glass, Theme::Swiss, Theme::Revu, Theme::Poster] {
            let saved = AppSettings {
                theme,
                ..AppSettings::default()
            };
            let raw = serde_json::to_string(&saved).unwrap();
            let parsed: AppSettings = serde_json::from_str(&raw).unwrap();
            assert_eq!(parsed.theme, theme);
        }
        let parsed: AppSettings = serde_json::from_str(r#"{"Theme": "Neon"}"#).unwrap();
        assert_eq!(parsed.theme, Theme::Glass);
    }
}
