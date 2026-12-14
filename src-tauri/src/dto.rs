use limelight_cast::{CastDevice, CastKind};
use limelight_core::{
    ALL_SCENES, AppSettings, Automation, LightIconKind, LightMode, Rgb, SmartLight, ThemeMode,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RgbDto {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl From<Rgb> for RgbDto {
    fn from(value: Rgb) -> Self {
        Self {
            r: value.r,
            g: value.g,
            b: value.b,
        }
    }
}

impl From<RgbDto> for Rgb {
    fn from(value: RgbDto) -> Self {
        Self::new(value.r, value.g, value.b)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LightDto {
    pub protocol: String,
    pub protocol_label: String,
    pub ip_address: String,
    pub mac_address: String,
    pub custom_name: String,
    pub display_name: String,
    pub module_name: String,
    pub firmware_version: String,
    pub rssi: i32,
    pub is_online: bool,
    pub is_on: bool,
    pub brightness: u8,
    pub color_temperature: u16,
    pub color: RgbDto,
    pub active_color: RgbDto,
    pub current_scene_id: u16,
    pub speed: u8,
    pub current_mode: LightMode,
    pub icon_type: LightIconKind,
    pub room: String,
}

impl From<&SmartLight> for LightDto {
    fn from(light: &SmartLight) -> Self {
        let room = if light.room.trim().is_empty() {
            "Bedroom".to_owned()
        } else {
            light.room.clone()
        };
        Self {
            protocol: light.protocol.display_name().to_owned(),
            protocol_label: light.protocol.display_name().to_owned(),
            ip_address: light.ip_address.clone(),
            mac_address: light.mac_address.clone(),
            custom_name: light.custom_name.clone(),
            display_name: light.display_name(),
            module_name: light.module_name.clone(),
            firmware_version: light.firmware_version.clone(),
            rssi: light.rssi,
            is_online: light.is_online,
            is_on: light.is_on,
            brightness: light.brightness,
            color_temperature: light.color_temperature,
            color: light.color.into(),
            active_color: light.active_color().into(),
            current_scene_id: light.current_scene_id,
            speed: light.speed,
            current_mode: light.current_mode,
            icon_type: light.icon_type,
            room,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsDto {
    pub theme_mode: ThemeMode,
    pub transparency_enabled: bool,
    pub window_opacity: f64,
    pub accent_color: RgbDto,
    pub accent_tint_enabled: bool,
    pub rooms: Vec<String>,
    pub custom_presets: Vec<RgbDto>,
    pub demo_mode: bool,
    pub minimize_to_tray: bool,
    /// Zuri starts hidden in the tray when you sign in. Read from the OS, not settings.
    pub start_with_os: bool,
    pub automations: Vec<Automation>,
}

impl From<&AppSettings> for SettingsDto {
    fn from(s: &AppSettings) -> Self {
        Self {
            theme_mode: s.theme_mode,
            transparency_enabled: s.transparency_enabled,
            window_opacity: s.window_opacity,
            accent_color: RgbDto::from(s.accent_color),
            accent_tint_enabled: s.accent_tint_enabled,
            rooms: s.rooms.clone(),
            custom_presets: s.custom_presets.iter().copied().map(RgbDto::from).collect(),
            demo_mode: s.demo_mode,
            minimize_to_tray: s.minimize_to_tray,
            start_with_os: false,
            automations: s.automations.clone(),
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub theme_mode: Option<ThemeMode>,
    pub transparency_enabled: Option<bool>,
    pub window_opacity: Option<f64>,
    pub accent_color: Option<RgbDto>,
    pub accent_tint_enabled: Option<bool>,
    pub demo_mode: Option<bool>,
    pub minimize_to_tray: Option<bool>,
    pub start_with_os: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDto {
    pub id: u16,
    pub name: &'static str,
    pub category: &'static str,
    pub color: RgbDto,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IconMetaDto {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub category: &'static str,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSnapshot {
    pub lights: Vec<LightDto>,
    pub settings: SettingsDto,
    pub selected_ip: Option<String>,
    pub is_scanning: bool,
    pub is_refreshing: bool,
    pub status_message: Option<String>,
    pub demo_mode: bool,
    /// Demo was forced with `--demo`; the settings switch cannot turn it off.
    pub demo_locked: bool,
    pub scenes: Vec<SceneDto>,
    pub icon_kinds: Vec<IconMetaDto>,
    pub cast: CastDto,
    pub fans: FansDto,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FansDto {
    pub fans: Vec<limelight_atomberg::Fan>,
    /// Set when the app can't listen for fans (port in use, blocked).
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastDeviceDto {
    pub id: String,
    pub name: String,
    pub model: String,
    pub kind: CastKind,
    pub ip: String,
}

impl From<&CastDevice> for CastDeviceDto {
    fn from(d: &CastDevice) -> Self {
        Self {
            id: d.id.clone(),
            name: d.name.clone(),
            model: d.model.clone(),
            kind: d.kind,
            ip: d.ip.to_string(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastDto {
    pub devices: Vec<CastDeviceDto>,
    pub active_id: Option<String>,
    pub connecting_id: Option<String>,
    pub is_searching: bool,
    pub message: Option<String>,
}

pub fn all_scenes_dto() -> Vec<SceneDto> {
    ALL_SCENES
        .iter()
        .map(|s| SceneDto {
            id: s.id,
            name: s.name,
            category: s.category.label(),
            color: s.color.into(),
        })
        .collect()
}

pub fn all_icons_dto() -> Vec<IconMetaDto> {
    LightIconKind::ALL
        .iter()
        .map(|m| IconMetaDto {
            id: m.id,
            name: m.name,
            description: m.description,
            category: m.category,
        })
        .collect()
}
