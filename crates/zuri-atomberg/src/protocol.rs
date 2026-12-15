//! Atomberg's local UDP protocol.
//!
//! Fans announce themselves on UDP 5625 about once a second with a plain-text beacon
//! (`<mac>_<series>`, or `<mac><series>` on older firmware). After every change they
//! also send a state packet on 5625: hex-encoded JSON whose `state_string` field starts
//! with a packed bit field. Commands are plain JSON sent to the fan's IP on UDP 5600.
//! None of it needs a cloud account or a key.

use serde::{Deserialize, Serialize};

pub const LISTEN_PORT: u16 = 5625;
pub const COMMAND_PORT: u16 = 5600;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LightMode {
    Warm,
    Cool,
    Daylight,
}

impl LightMode {
    fn wire(self) -> &'static str {
        match self {
            Self::Warm => "warm",
            Self::Cool => "cool",
            Self::Daylight => "daylight",
        }
    }
}

/// What a fan last reported about itself.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FanState {
    pub power: bool,
    /// `1..=6` while running.
    pub speed: u8,
    pub sleep: bool,
    /// The fan's light, or its indicator LED on models without one.
    pub led: bool,
    pub timer_hours: u8,
    pub timer_elapsed_mins: u16,
    pub brightness: u8,
    pub light_mode: Option<LightMode>,
}

impl FanState {
    /// Decodes the packed first field of `state_string`, per Atomberg's developer docs.
    pub fn from_bits(v: u32) -> Self {
        let cool = v & 0x08 != 0;
        let warm = v & 0x8000 != 0;
        Self {
            power: v & 0x10 != 0,
            speed: (v & 0x07) as u8,
            sleep: v & 0x80 != 0,
            led: v & 0x20 != 0,
            timer_hours: ((v & 0x0F_0000) >> 16) as u8,
            timer_elapsed_mins: (((v & 0xFF00_0000) >> 24) * 4) as u16,
            brightness: ((v & 0x7F00) >> 8) as u8,
            light_mode: match (cool, warm) {
                (true, true) => Some(LightMode::Daylight),
                (true, false) => Some(LightMode::Cool),
                (false, true) => Some(LightMode::Warm),
                (false, false) => None,
            },
        }
    }

    /// Reflects a command we just sent, until the fan's own state packet arrives.
    pub fn apply(&mut self, cmd: &FanCommand) {
        match *cmd {
            FanCommand::Power(on) => self.power = on,
            FanCommand::Speed(s) => {
                self.speed = s;
                self.power = true;
            }
            FanCommand::Sleep(on) => self.sleep = on,
            FanCommand::Led(on) => self.led = on,
            FanCommand::Timer(t) => {
                self.timer_hours = TIMER_HOURS[t as usize];
                self.timer_elapsed_mins = 0;
            }
            FanCommand::Brightness(b) => self.brightness = b,
            FanCommand::LightMode(m) => self.light_mode = Some(m),
        }
    }
}

/// Timer command values `0..=4` mean off, 1, 2, 3 and 6 hours.
pub const TIMER_HOURS: [u8; 5] = [0, 1, 2, 3, 6];

/// A command for one fan. Values are checked before anything is sent.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum FanCommand {
    Power(bool),
    /// `1..=6`
    Speed(u8),
    Sleep(bool),
    Led(bool),
    /// `0..=4`: off, 1 h, 2 h, 3 h, 6 h.
    Timer(u8),
    /// `10..=100` percent.
    Brightness(u8),
    LightMode(LightMode),
}

impl FanCommand {
    pub fn validate(&self) -> Result<(), String> {
        match *self {
            Self::Speed(s) if !(1..=6).contains(&s) => Err("Speed must be 1 to 6".into()),
            Self::Timer(t) if t > 4 => Err("Timer must be 0 (off), 1, 2, 3 or 4 (6 hours)".into()),
            Self::Brightness(b) if !(10..=100).contains(&b) => {
                Err("Brightness must be 10 to 100".into())
            }
            _ => Ok(()),
        }
    }

    /// The JSON payload the fan expects on UDP 5600.
    pub fn payload(&self) -> String {
        let v = match *self {
            Self::Power(on) => serde_json::json!({ "power": on }),
            Self::Speed(s) => serde_json::json!({ "speed": s }),
            Self::Sleep(on) => serde_json::json!({ "sleep": on }),
            Self::Led(on) => serde_json::json!({ "led": on }),
            Self::Timer(t) => serde_json::json!({ "timer": t }),
            Self::Brightness(b) => serde_json::json!({ "brightness": b }),
            Self::LightMode(m) => serde_json::json!({ "light_mode": m.wire() }),
        };
        v.to_string()
    }
}

/// One datagram received on the listen port.
#[derive(Debug, PartialEq, Eq)]
pub enum Packet {
    Beacon { id: String, series: String },
    State { id: String, state: FanState },
}

pub fn parse(data: &[u8]) -> Option<Packet> {
    let text = std::str::from_utf8(data).ok()?.trim();
    // Proxied packets carry a "PROXY TCP4 <src> <dst> <sport> <dport>\r\n" prefix.
    let text = match text.strip_prefix("PROXY ") {
        Some(rest) => rest.split_once('\n').map(|(_, body)| body.trim())?,
        None => text,
    };
    parse_state(text).or_else(|| parse_beacon(text))
}

fn parse_state(text: &str) -> Option<Packet> {
    let bytes = decode_hex(text)?;
    let json: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    let id = mac(json.get("device_id")?.as_str()?)?;
    let first = json
        .get("state_string")?
        .as_str()?
        .split(',')
        .next()?
        .trim();
    let bits = first
        .parse::<u32>()
        .ok()
        .or_else(|| u32::from_str_radix(first.trim_start_matches("0x"), 16).ok())?;
    Some(Packet::State {
        id,
        state: FanState::from_bits(bits),
    })
}

fn parse_beacon(text: &str) -> Option<Packet> {
    let (id, series) = match text.split_once('_') {
        Some((id, series)) => (id, series),
        None => (text.get(..12)?, text.get(12..).unwrap_or("")),
    };
    let series: String = series
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .take(8)
        .collect();
    Some(Packet::Beacon {
        id: mac(id)?,
        series: series.to_ascii_uppercase(),
    })
}

/// A device id is the fan's MAC: exactly 12 hex digits.
fn mac(raw: &str) -> Option<String> {
    let raw = raw.trim();
    (raw.len() == 12 && raw.bytes().all(|b| b.is_ascii_hexdigit()))
        .then(|| raw.to_ascii_lowercase())
}

fn decode_hex(text: &str) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(2) || !text.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok())
        .collect()
}

/// Series with a dimmable light, and those that also switch colour temperature.
pub fn has_dimmable_light(series: &str) -> bool {
    matches!(series, "I1" | "I5" | "M1" | "S1" | "S2")
}

pub fn has_light_modes(series: &str) -> bool {
    matches!(series, "I1" | "I5")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(s: &str) -> String {
        s.bytes().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn decodes_state_bits() {
        // power, led, speed 4, cool+warm (daylight), brightness 50, 2 h timer, 20 min elapsed.
        let v = 0x10 | 0x20 | 4 | 0x08 | 0x8000 | (50 << 8) | (2 << 16) | (5 << 24);
        let s = FanState::from_bits(v);
        assert!(s.power && s.led && !s.sleep);
        assert_eq!(s.speed, 4);
        assert_eq!(s.brightness, 50);
        assert_eq!(s.timer_hours, 2);
        assert_eq!(s.timer_elapsed_mins, 20);
        assert_eq!(s.light_mode, Some(LightMode::Daylight));
    }

    #[test]
    fn parses_state_and_beacons() {
        let state =
            hex(r#"{"device_id":"A1B2C3D4E5F6","message_id":"9","state_string":"147,0,0"}"#);
        assert_eq!(
            parse(state.as_bytes()),
            Some(Packet::State {
                id: "a1b2c3d4e5f6".into(),
                state: FanState::from_bits(147),
            })
        );
        assert_eq!(
            parse(b"a1b2c3d4e5f6_R1"),
            Some(Packet::Beacon {
                id: "a1b2c3d4e5f6".into(),
                series: "R1".into()
            })
        );
        assert_eq!(
            parse(b"a1b2c3d4e5f6I1"),
            Some(Packet::Beacon {
                id: "a1b2c3d4e5f6".into(),
                series: "I1".into()
            })
        );
        // A bare 12-digit MAC is valid hex but not JSON: still a beacon.
        assert_eq!(
            parse(b"a1b2c3d4e5f6"),
            Some(Packet::Beacon {
                id: "a1b2c3d4e5f6".into(),
                series: String::new()
            })
        );
        assert_eq!(parse(b"hello"), None);
        assert_eq!(parse(b"zzzzzzzzzzzz_R1"), None);
    }

    #[test]
    fn commands_validate_and_encode() {
        assert_eq!(FanCommand::Speed(3).payload(), r#"{"speed":3}"#);
        assert_eq!(
            FanCommand::LightMode(LightMode::Warm).payload(),
            r#"{"light_mode":"warm"}"#
        );
        assert!(FanCommand::Speed(0).validate().is_err());
        assert!(FanCommand::Speed(7).validate().is_err());
        assert!(FanCommand::Timer(5).validate().is_err());
        assert!(FanCommand::Brightness(5).validate().is_err());
        assert!(FanCommand::Power(true).validate().is_ok());
        let parsed: FanCommand = serde_json::from_str(r#"{"kind":"speed","value":5}"#).unwrap();
        assert_eq!(parsed, FanCommand::Speed(5));
    }
}
