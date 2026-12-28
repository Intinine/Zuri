use zuri_atomberg::{Fan, FanState};
use zuri_cast::{CastDevice, CastKind, CastProtocol};
use zuri_core::{
    ALL_SCENES, AppSettings, Automation, DeviceMeta, LightIconKind, LightMode,
    MatterDiscoveredDevice, Rgb, SmartLight, Theme, ThemeMode,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::net::Ipv4Addr;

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
            "Default".to_owned()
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
    pub theme: Theme,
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
    pub two_pane_layout: bool,
    pub mcp_enabled: bool,
    pub device_order: Vec<String>,
    pub room_icons: BTreeMap<String, String>,
}

impl From<&AppSettings> for SettingsDto {
    fn from(s: &AppSettings) -> Self {
        Self {
            theme: s.theme,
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
            two_pane_layout: s.two_pane_layout,
            mcp_enabled: s.mcp_enabled,
            device_order: s.device_order.clone(),
            room_icons: s.room_icons.clone(),
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub theme: Option<Theme>,
    pub theme_mode: Option<ThemeMode>,
    pub transparency_enabled: Option<bool>,
    pub window_opacity: Option<f64>,
    pub accent_color: Option<RgbDto>,
    pub accent_tint_enabled: Option<bool>,
    pub demo_mode: Option<bool>,
    pub minimize_to_tray: Option<bool>,
    pub start_with_os: Option<bool>,
    pub two_pane_layout: Option<bool>,
    pub mcp_enabled: Option<bool>,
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
    pub matter_discovered: Vec<MatterDiscoveredDevice>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FanDto {
    pub id: String,
    pub name: String,
    pub custom_name: String,
    pub display_name: String,
    pub room: String,
    pub icon_type: String,
    pub series: String,
    pub ip: Ipv4Addr,
    pub online: bool,
    pub dimmable: bool,
    pub light_modes: bool,
    pub state: Option<FanState>,
}

impl FanDto {
    pub fn from_fan(fan: &Fan, meta: Option<&DeviceMeta>) -> Self {
        let custom_name = meta.map(|m| m.custom_name.trim().to_owned()).unwrap_or_default();
        let display_name = if custom_name.is_empty() {
            fan.name.clone()
        } else {
            custom_name.clone()
        };
        let room = meta
            .map(|m| m.room.trim())
            .filter(|r| !r.is_empty())
            .unwrap_or("Default")
            .to_owned();
        let icon_type = meta
            .map(|m| m.icon_type.trim())
            .filter(|i| !i.is_empty())
            .unwrap_or("fan")
            .to_owned();
        Self {
            id: fan.id.clone(),
            name: fan.name.clone(),
            custom_name,
            display_name,
            room,
            icon_type,
            series: fan.series.clone(),
            ip: fan.ip,
            online: fan.online,
            dimmable: fan.dimmable,
            light_modes: fan.light_modes,
            state: fan.state,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FansDto {
    pub fans: Vec<FanDto>,
    /// Set when the app can't listen for fans (port in use, blocked).
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastDeviceDto {
    pub id: String,
    pub name: String,
    pub custom_name: String,
    pub display_name: String,
    pub room: String,
    pub icon_type: String,
    pub model: String,
    pub kind: CastKind,
    pub protocol: CastProtocol,
    pub raop_encryption: String,
    pub ip: String,
}

impl CastDeviceDto {
    pub fn from_device(d: &CastDevice, meta: Option<&DeviceMeta>) -> Self {
        let custom_name = meta.map(|m| m.custom_name.trim().to_owned()).unwrap_or_default();
        let display_name = if custom_name.is_empty() {
            d.name.clone()
        } else {
            custom_name.clone()
        };
        let room = meta
            .map(|m| m.room.trim())
            .filter(|r| !r.is_empty())
            .unwrap_or("Default")
            .to_owned();
        let default_icon = match d.kind {
            CastKind::Tv => "tv",
            CastKind::Group => "speakers",
            CastKind::Speaker => "speaker",
        };
        let icon_type = meta
            .map(|m| m.icon_type.trim())
            .filter(|i| !i.is_empty())
            .unwrap_or(default_icon)
            .to_owned();
        Self {
            id: d.id.clone(),
            name: d.name.clone(),
            custom_name,
            display_name,
            room,
            icon_type,
            model: d.model.clone(),
            kind: d.kind,
            protocol: d.protocol,
            raop_encryption: d.raop_encryption.clone(),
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
