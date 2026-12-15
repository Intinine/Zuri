//! Time-of-day automations: what runs, and when. The app shell executes them, since
//! they reach lights, fans and speakers that this crate doesn't own.

use serde::{Deserialize, Serialize};

pub const MINUTES_PER_DAY: u16 = 24 * 60;
/// Bits 0..=6 are Monday..=Sunday.
pub const EVERY_DAY: u8 = 0b111_1111;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Automation {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    /// Local time, minutes after midnight.
    pub minute_of_day: u16,
    /// Bit 0 is Monday, bit 6 Sunday.
    pub days: u8,
    pub actions: Vec<AutomationAction>,
}

/// Which lights a light action changes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum LightScope {
    All,
    Room(String),
    /// A light's MAC address, or its IP address when the MAC is unknown.
    Light(String),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum AutomationAction {
    Lights {
        scope: LightScope,
        power: bool,
        /// `1..=100`; only applies when `power` is on.
        brightness: Option<u8>,
        /// `2000..=6500`; only applies when `power` is on.
        kelvin: Option<u16>,
    },
    Fan {
        id: String,
        power: bool,
        /// `1..=6`; only applies when `power` is on.
        speed: Option<u8>,
    },
    /// Cast laptop audio to a speaker or TV.
    CastStart { device_id: String },
    CastStop,
}

impl Automation {
    /// True when the automation should run at `minute` on `weekday` (0 = Monday).
    pub fn is_due(&self, weekday: u8, minute: u16) -> bool {
        self.enabled && self.minute_of_day == minute && self.days & (1 << weekday) != 0
    }

    /// Clamps every field into range so a stored automation is always runnable.
    /// Returns an error for input that can't be repaired sensibly.
    pub fn sanitized(mut self) -> Result<Self, String> {
        self.name = self.name.trim().to_owned();
        if self.name.is_empty() {
            self.name = "Automation".to_owned();
        }
        if self.id.trim().is_empty() {
            return Err("Automation has no id".to_owned());
        }
        if self.minute_of_day >= MINUTES_PER_DAY {
            return Err("Time must be between 00:00 and 23:59".to_owned());
        }
        self.days &= EVERY_DAY;
        if self.days == 0 {
            return Err("Pick at least one day".to_owned());
        }
        if self.actions.is_empty() {
            return Err("Add at least one action".to_owned());
        }
        for action in &mut self.actions {
            match action {
                AutomationAction::Lights {
                    brightness, kelvin, ..
                } => {
                    *brightness = brightness.map(|b| b.clamp(1, 100));
                    *kelvin = kelvin.map(|k| k.clamp(2000, 6500));
                }
                AutomationAction::Fan { speed, .. } => {
                    *speed = speed.map(|s| s.clamp(1, 6));
                }
                AutomationAction::CastStart { device_id } if device_id.trim().is_empty() => {
                    return Err("Choose a speaker or TV to cast to".to_owned());
                }
                AutomationAction::CastStart { .. } | AutomationAction::CastStop => {}
            }
        }
        Ok(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Automation {
        Automation {
            id: "a1".into(),
            name: " Wake up ".into(),
            enabled: true,
            minute_of_day: 7 * 60 + 30,
            days: 0b001_1111, // weekdays
            actions: vec![AutomationAction::Lights {
                scope: LightScope::All,
                power: true,
                brightness: Some(250),
                kelvin: Some(1000),
            }],
        }
    }

    #[test]
    fn due_only_on_its_days_minute_and_when_enabled() {
        let a = sample();
        assert!(a.is_due(0, 450), "Monday 07:30");
        assert!(a.is_due(4, 450), "Friday 07:30");
        assert!(!a.is_due(5, 450), "Saturday is off");
        assert!(!a.is_due(0, 451));
        let off = Automation { enabled: false, ..a };
        assert!(!off.is_due(0, 450));
    }

    #[test]
    fn sanitizing_clamps_and_rejects() {
        let a = sample().sanitized().unwrap();
        assert_eq!(a.name, "Wake up");
        assert_eq!(
            a.actions[0],
            AutomationAction::Lights {
                scope: LightScope::All,
                power: true,
                brightness: Some(100),
                kelvin: Some(2000),
            }
        );
        assert!(Automation { days: 0, ..sample() }.sanitized().is_err());
        assert!(Automation { minute_of_day: 1440, ..sample() }.sanitized().is_err());
        assert!(Automation { actions: vec![], ..sample() }.sanitized().is_err());
    }

    #[test]
    fn json_shape_matches_the_frontend() {
        let action: AutomationAction = serde_json::from_str(
            r#"{"kind":"lights","scope":{"kind":"room","value":"Bedroom"},"power":false,"brightness":null,"kelvin":null}"#,
        )
        .unwrap();
        assert_eq!(
            action,
            AutomationAction::Lights {
                scope: LightScope::Room("Bedroom".into()),
                power: false,
                brightness: None,
                kelvin: None,
            }
        );
        let cast: AutomationAction =
            serde_json::from_str(r#"{"kind":"castStart","deviceId":"abc"}"#).unwrap();
        assert_eq!(cast, AutomationAction::CastStart { device_id: "abc".into() });
    }
}
