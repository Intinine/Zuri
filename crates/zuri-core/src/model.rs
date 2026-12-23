use crate::color::{Rgb, kelvin_to_rgb};
use crate::icons::LightIconKind;
use crate::scenes::WizScene;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::path::Path;

/// Supported local smart lighting protocols.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum LightProtocol {
    #[default]
    WiZ = 0,
    Yeelight = 1,
    LIFX = 2,
    WLED = 3,
    PhilipsHue = 4,
    Govee = 5,
    Shelly = 6,
    Tasmota = 7,
    Kasa = 8,
    Matter = 9,
}

impl LightProtocol {
    pub const ALL: &'static [Self] = &[
        Self::WiZ,
        Self::Yeelight,
        Self::WLED,
        Self::LIFX,
        Self::PhilipsHue,
        Self::Govee,
        Self::Shelly,
        Self::Tasmota,
        Self::Kasa,
        Self::Matter,
    ];

    pub const fn display_name(self) -> &'static str {
        match self {
            Self::WiZ => "WiZ",
            Self::Yeelight => "Yeelight",
            Self::LIFX => "LIFX",
            Self::WLED => "WLED",
            Self::PhilipsHue => "Hue",
            Self::Govee => "Govee",
            Self::Shelly => "Shelly",
            Self::Tasmota => "Tasmota",
            Self::Kasa => "Kasa",
            Self::Matter => "Matter",
        }
    }

    pub const fn full_name(self) -> &'static str {
        match self {
            Self::WiZ => "WiZ Connected",
            Self::Yeelight => "Yeelight",
            Self::LIFX => "LIFX",
            Self::WLED => "WLED Lightstrip",
            Self::PhilipsHue => "Philips Hue",
            Self::Govee => "Govee LAN",
            Self::Shelly => "Shelly",
            Self::Tasmota => "Tasmota",
            Self::Kasa => "TP-Link Kasa",
            Self::Matter => "Matter",
        }
    }

    pub const fn badge_color(self) -> Rgb {
        match self {
            Self::WiZ => Rgb::new(124, 77, 255),
            Self::Yeelight => Rgb::new(255, 82, 82),
            Self::LIFX => Rgb::new(0, 188, 212),
            Self::WLED => Rgb::new(255, 152, 0),
            Self::PhilipsHue => Rgb::new(33, 150, 243),
            Self::Govee => Rgb::new(0, 176, 255),
            Self::Shelly => Rgb::new(66, 165, 245),
            Self::Tasmota => Rgb::new(102, 187, 106),
            Self::Kasa => Rgb::new(77, 208, 225),
            Self::Matter => Rgb::new(156, 39, 176),
        }
    }

    pub const fn from_ordinal(ord: u64) -> Option<Self> {
        match ord {
            0 => Some(Self::WiZ),
            1 => Some(Self::Yeelight),
            2 => Some(Self::LIFX),
            3 => Some(Self::WLED),
            4 => Some(Self::PhilipsHue),
            5 => Some(Self::Govee),
            6 => Some(Self::Shelly),
            7 => Some(Self::Tasmota),
            8 => Some(Self::Kasa),
            9 => Some(Self::Matter),
            _ => None,
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        match name.trim().to_ascii_lowercase().as_str() {
            "wiz" => Some(Self::WiZ),
            "yeelight" => Some(Self::Yeelight),
            "lifx" => Some(Self::LIFX),
            "wled" => Some(Self::WLED),
            "hue" | "philipshue" | "philips_hue" => Some(Self::PhilipsHue),
            "govee" => Some(Self::Govee),
            "shelly" => Some(Self::Shelly),
            "tasmota" => Some(Self::Tasmota),
            "kasa" | "tplink" => Some(Self::Kasa),
            "matter" => Some(Self::Matter),
            _ => None,
        }
    }
}

impl Serialize for LightProtocol {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.display_name())
    }
}

impl<'de> Deserialize<'de> for LightProtocol {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum RawProto {
            Int(u64),
            Str(String),
        }

        match RawProto::deserialize(deserializer)? {
            RawProto::Int(n) => Self::from_ordinal(n).ok_or_else(|| {
                serde::de::Error::custom(format!("unknown LightProtocol ordinal {n}"))
            }),
            RawProto::Str(s) => Self::from_name(&s).ok_or_else(|| {
                serde::de::Error::custom(format!("unknown LightProtocol name '{s}'"))
            }),
        }
    }
}

/// Active output mode of a luminaire.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum LightMode {
    #[default]
    White,
    Temperature,
    Color,
    Scene,
}

impl LightMode {
    pub fn from_str_lossy(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "color" => Self::Color,
            "temperature" => Self::Temperature,
            "scene" => Self::Scene,
            _ => Self::White,
        }
    }
}

/// Core state model for any discovered or manually added luminaire.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SmartLight {
    pub protocol: LightProtocol,
    pub ip_address: String,
    pub mac_address: String,
    pub custom_name: String,
    pub module_name: String,
    pub firmware_version: String,
    pub rssi: i32,
    pub is_online: bool,
    pub is_on: bool,
    /// `1..=100`
    pub brightness: u8,
    /// `2000..=6500` Kelvin (up to `9000` for LIFX)
    pub color_temperature: u16,
    pub color: Rgb,
    pub current_scene_id: u16,
    /// `10..=200`
    pub speed: u8,
    pub current_mode: LightMode,
    pub icon_type: LightIconKind,
    #[serde(default, alias = "room")]
    pub room: String,
    pub model_path: String,
    pub bulb_mesh_name: String,
    pub is_square_tile: bool,
}

impl Default for SmartLight {
    fn default() -> Self {
        Self {
            protocol: LightProtocol::WiZ,
            ip_address: String::new(),
            mac_address: String::new(),
            custom_name: String::new(),
            module_name: "Smart Light".to_owned(),
            firmware_version: String::new(),
            rssi: 0,
            is_online: true,
            is_on: false,
            brightness: 100,
            color_temperature: 2700,
            color: Rgb::WHITE,
            current_scene_id: 0,
            speed: 100,
            current_mode: LightMode::White,
            icon_type: LightIconKind::Bulb,
            room: "Bedroom".to_owned(),
            model_path: String::new(),
            bulb_mesh_name: String::new(),
            is_square_tile: false,
        }
    }
}

impl SmartLight {
    pub fn display_name(&self) -> String {
        if !self.custom_name.trim().is_empty() {
            return self.custom_name.clone();
        }
        if !self.module_name.trim().is_empty()
            && self.module_name != "Smart Light"
            && self.module_name != "WiZ Smart Light"
        {
            return format!("{} ({})", self.module_name, self.ip_address);
        }
        format!(
            "{} Light ({})",
            self.protocol.display_name(),
            self.ip_address
        )
    }

    pub fn scene_name(&self) -> String {
        if self.current_scene_id == 0 {
            return "Custom".to_owned();
        }
        WizScene::find(self.current_scene_id)
            .map(|s| s.name.to_owned())
            .unwrap_or_else(|| format!("Scene {}", self.current_scene_id))
    }

    pub fn active_color(&self) -> Rgb {
        match self.current_mode {
            LightMode::Temperature | LightMode::White => kelvin_to_rgb(self.color_temperature),
            LightMode::Color => self.color,
            LightMode::Scene => WizScene::find(self.current_scene_id)
                .map(|s| s.color)
                .unwrap_or(self.color),
        }
    }

    pub fn preview_color(&self) -> Rgb {
        if !self.is_on {
            return Rgb::new(60, 60, 65);
        }
        self.active_color()
    }

    pub fn status_summary(&self) -> String {
        if !self.is_online {
            return format!("Offline · {}", self.ip_address);
        }
        if !self.is_on {
            return format!("Off · {}", self.ip_address);
        }
        let detail = match self.current_mode {
            LightMode::Color => format!("RGB ({})", self.color.to_hex()),
            LightMode::Temperature | LightMode::White => format!("{}K", self.color_temperature),
            LightMode::Scene => self.scene_name(),
        };
        format!("On · {}% · {detail}", self.brightness)
    }

    pub fn model_display_name(&self) -> String {
        if self.model_path.trim().is_empty() {
            return "Default Studio Lamp".to_owned();
        }
        Path::new(&self.model_path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Custom Lamp")
            .to_owned()
    }

    /// Merges fresh network probe telemetry into an existing saved record while
    /// preserving user-customized name, icon, tile preset, and 3D model tags.
    pub fn apply_probe_update(&mut self, fresh: &Self) {
        self.protocol = fresh.protocol;
        self.ip_address = fresh.ip_address.clone();
        if !fresh.mac_address.is_empty() {
            self.mac_address = fresh.mac_address.clone();
        }
        if !fresh.module_name.is_empty() {
            self.module_name = fresh.module_name.clone();
        }
        if !fresh.firmware_version.is_empty() {
            self.firmware_version = fresh.firmware_version.clone();
        }
        if fresh.rssi != 0 {
            self.rssi = fresh.rssi;
        }
        self.is_online = true;
        self.is_on = fresh.is_on;
        self.brightness = fresh.brightness;
        self.color_temperature = fresh.color_temperature;
        self.color = fresh.color;
        self.current_scene_id = fresh.current_scene_id;
        self.speed = fresh.speed;
        self.current_mode = fresh.current_mode;
    }

    pub fn normalized_mac(raw: &str) -> String {
        raw.chars()
            .filter(|c| c.is_ascii_hexdigit())
            .map(|c| c.to_ascii_lowercase())
            .collect()
    }

    pub fn same_mac(&self, other_mac: &str) -> bool {
        let a = Self::normalized_mac(&self.mac_address);
        let b = Self::normalized_mac(other_mac);
        !a.is_empty() && a == b
    }
}

/// Normalized light snapshot (`0..=254` brightness) compatible with `Models/LightState.cs`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LightState {
    pub is_on: bool,
    pub brightness: u8,
    pub color: Rgb,
    pub color_temperature_kelvin: u16,
}

impl Default for LightState {
    fn default() -> Self {
        Self {
            is_on: true,
            brightness: 254,
            color: Rgb::WHITE,
            color_temperature_kelvin: 2700,
        }
    }
}

impl From<&SmartLight> for LightState {
    fn from(light: &SmartLight) -> Self {
        let brightness =
            ((f64::from(light.brightness) * 254.0 / 100.0).round() as i32).clamp(0, 254) as u8;
        let color = match light.current_mode {
            LightMode::Temperature | LightMode::White => kelvin_to_rgb(light.color_temperature),
            LightMode::Color | LightMode::Scene => light.color,
        };
        Self {
            is_on: light.is_on,
            brightness,
            color,
            color_temperature_kelvin: light.color_temperature.clamp(2000, 6500),
        }
    }
}

impl LightState {
    pub fn apply_to(&self, light: &mut SmartLight) {
        light.is_on = self.is_on;
        light.brightness =
            ((f64::from(self.brightness) * 100.0 / 254.0).round() as i32).clamp(1, 100) as u8;
        light.color = self.color;
        light.color_temperature = self.color_temperature_kelvin.clamp(2000, 6500);
    }
}

/// Serializable device record compatible with both legacy WinUI `PascalCase` JSON
/// and modern Rust serialization.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
pub struct SavedDeviceRecord {
    #[serde(alias = "ip_address")]
    pub ip_address: String,
    #[serde(alias = "mac_address")]
    pub mac_address: String,
    #[serde(alias = "custom_name")]
    pub custom_name: String,
    #[serde(alias = "module_name")]
    pub module_name: String,
    #[serde(alias = "protocol")]
    pub protocol: LightProtocol,
    #[serde(alias = "model_path")]
    pub model_path: String,
    #[serde(alias = "bulb_mesh_name")]
    pub bulb_mesh_name: String,
    #[serde(alias = "is_square_tile")]
    pub is_square_tile: bool,
    #[serde(alias = "icon_type")]
    pub icon_type: LightIconKind,
    #[serde(default, alias = "room")]
    pub room: String,
}

impl From<&SmartLight> for SavedDeviceRecord {
    fn from(light: &SmartLight) -> Self {
        Self {
            ip_address: light.ip_address.clone(),
            mac_address: light.mac_address.clone(),
            custom_name: light.custom_name.clone(),
            module_name: light.module_name.clone(),
            protocol: light.protocol,
            model_path: light.model_path.clone(),
            bulb_mesh_name: light.bulb_mesh_name.clone(),
            is_square_tile: light.is_square_tile,
            icon_type: light.icon_type,
            room: light.room.clone(),
        }
    }
}

impl From<SavedDeviceRecord> for SmartLight {
    fn from(rec: SavedDeviceRecord) -> Self {
        let module_name = if rec.module_name.trim().is_empty() {
            format!("{} Light", rec.protocol.display_name())
        } else {
            rec.module_name
        };
        let room = if rec.room.trim().is_empty() {
            "Bedroom".to_owned()
        } else {
            rec.room
        };
        Self {
            protocol: rec.protocol,
            ip_address: rec.ip_address,
            mac_address: rec.mac_address,
            custom_name: rec.custom_name,
            module_name,
            model_path: rec.model_path,
            bulb_mesh_name: rec.bulb_mesh_name,
            is_square_tile: rec.is_square_tile,
            icon_type: rec.icon_type,
            room,
            is_online: false,
            ..Default::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_csharp_saved_device_json_deserializes_cleanly() {
        let legacy_json = r#"[
          {
            "IpAddress": "192.168.1.42",
            "MacAddress": "a8bb50112233",
            "CustomName": "Desk Lamp",
            "ModuleName": "ESP01_SHRGB_03",
            "Protocol": 0,
            "ModelPath": "",
            "BulbMeshName": "",
            "IsSquareTile": true,
            "IconType": "DeskLamp"
          }
        ]"#;

        let records: Vec<SavedDeviceRecord> = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].protocol, LightProtocol::WiZ);
        assert_eq!(records[0].icon_type, LightIconKind::DeskLamp);
        assert!(records[0].is_square_tile);
    }

    #[test]
    fn light_state_round_trip_scales_brightness() {
        let light = SmartLight {
            is_on: true,
            brightness: 50,
            color_temperature: 3200,
            current_mode: LightMode::Temperature,
            ..Default::default()
        };
        let state = LightState::from(&light);
        assert_eq!(state.brightness, 127);

        let mut target = SmartLight::default();
        state.apply_to(&mut target);
        assert_eq!(target.brightness, 50);
        assert_eq!(target.color_temperature, 3200);
    }
}
