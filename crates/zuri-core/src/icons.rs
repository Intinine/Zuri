use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Supported luminaire glyph types (matches the 12 WinUI `LightIcons` entries).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum LightIconKind {
    #[default]
    Bulb,
    TableLamp,
    FloorLamp,
    CeilingLamp,
    DeskLamp,
    Chandelier,
    WallSconce,
    LightStrip,
    Spotlight,
    Candle,
    Nightlight,
    ScreenBar,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LightIconMeta {
    pub kind: LightIconKind,
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub category: &'static str,
}

impl LightIconKind {
    pub const ALL: &'static [LightIconMeta] = &[
        LightIconMeta {
            kind: Self::Bulb,
            id: "Bulb",
            name: "Bulb",
            description: "Standard light bulb",
            category: "General",
        },
        LightIconMeta {
            kind: Self::TableLamp,
            id: "TableLamp",
            name: "Table",
            description: "Table & bedside lamp",
            category: "Lamps",
        },
        LightIconMeta {
            kind: Self::FloorLamp,
            id: "FloorLamp",
            name: "Floor",
            description: "Standing floor lamp",
            category: "Lamps",
        },
        LightIconMeta {
            kind: Self::CeilingLamp,
            id: "CeilingLamp",
            name: "Ceiling",
            description: "Ceiling pendant lamp",
            category: "Ceiling",
        },
        LightIconMeta {
            kind: Self::DeskLamp,
            id: "DeskLamp",
            name: "Desk",
            description: "Adjustable task desk lamp",
            category: "Lamps",
        },
        LightIconMeta {
            kind: Self::Chandelier,
            id: "Chandelier",
            name: "Chandelier",
            description: "Multi-light chandelier fixture",
            category: "Ceiling",
        },
        LightIconMeta {
            kind: Self::WallSconce,
            id: "WallSconce",
            name: "Sconce",
            description: "Wall-mounted sconce",
            category: "Wall",
        },
        LightIconMeta {
            kind: Self::LightStrip,
            id: "LightStrip",
            name: "Strip",
            description: "LED light strip / ribbon",
            category: "Accent",
        },
        LightIconMeta {
            kind: Self::Spotlight,
            id: "Spotlight",
            name: "Spotlight",
            description: "Recessed ceiling downlight",
            category: "Ceiling",
        },
        LightIconMeta {
            kind: Self::Candle,
            id: "Candle",
            name: "Candle",
            description: "Candle flame & mood lantern",
            category: "Ambient",
        },
        LightIconMeta {
            kind: Self::Nightlight,
            id: "Nightlight",
            name: "Night",
            description: "Nightlight / Bedside moon",
            category: "Ambient",
        },
        LightIconMeta {
            kind: Self::ScreenBar,
            id: "ScreenBar",
            name: "Screen",
            description: "Monitor light bar / TV backlight",
            category: "Accent",
        },
    ];

    pub fn meta(self) -> &'static LightIconMeta {
        Self::ALL
            .iter()
            .find(|m| m.kind == self)
            .unwrap_or(&Self::ALL[0])
    }

    pub fn id(self) -> &'static str {
        self.meta().id
    }

    pub fn name(self) -> &'static str {
        self.meta().name
    }

    pub fn description(self) -> &'static str {
        self.meta().description
    }

    pub fn from_id(raw: &str) -> Self {
        let needle = raw.trim();
        Self::ALL
            .iter()
            .find(|m| m.id.eq_ignore_ascii_case(needle))
            .map(|m| m.kind)
            .unwrap_or(Self::Bulb)
    }
}

impl Serialize for LightIconKind {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.id())
    }
}

impl<'de> Deserialize<'de> for LightIconKind {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = String::deserialize(deserializer)?;
        Ok(Self::from_id(&s))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_case_insensitively_and_defaults_to_bulb() {
        assert_eq!(
            LightIconKind::from_id("tablelamp"),
            LightIconKind::TableLamp
        );
        assert_eq!(
            LightIconKind::from_id("ScreenBar"),
            LightIconKind::ScreenBar
        );
        assert_eq!(LightIconKind::from_id("unknown"), LightIconKind::Bulb);
        assert_eq!(LightIconKind::ALL.len(), 12);
    }
}
