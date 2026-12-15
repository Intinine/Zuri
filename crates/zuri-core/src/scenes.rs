use crate::color::Rgb;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SceneCategory {
    Relax,
    White,
    Mood,
    Party,
    Routine,
}

impl SceneCategory {
    pub const ALL: &'static [Self] = &[
        Self::Relax,
        Self::White,
        Self::Mood,
        Self::Party,
        Self::Routine,
    ];

    pub const fn label(self) -> &'static str {
        match self {
            Self::Relax => "Relax",
            Self::White => "White",
            Self::Mood => "Mood",
            Self::Party => "Party",
            Self::Routine => "Routine",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WizScene {
    pub id: u16,
    pub name: &'static str,
    pub category: SceneCategory,
    pub color: Rgb,
}

impl WizScene {
    pub fn find(id: u16) -> Option<&'static Self> {
        ALL_SCENES.iter().find(|s| s.id == id)
    }

    pub fn by_category(category: Option<SceneCategory>) -> impl Iterator<Item = &'static Self> {
        ALL_SCENES
            .iter()
            .filter(move |s| category.is_none_or(|c| s.category == c))
    }
}

/// Complete 33-scene WiZ factory catalog ported from `Models/WizScene.cs`.
pub const ALL_SCENES: &[WizScene] = &[
    // Relax
    WizScene {
        id: 6,
        name: "Cozy",
        category: SceneCategory::Relax,
        color: Rgb::new(0xFF, 0xA7, 0x26),
    },
    WizScene {
        id: 16,
        name: "Relax",
        category: SceneCategory::Relax,
        color: Rgb::new(0xFF, 0xCC, 0x80),
    },
    WizScene {
        id: 29,
        name: "Candlelight",
        category: SceneCategory::Relax,
        color: Rgb::new(0xFF, 0x98, 0x00),
    },
    WizScene {
        id: 5,
        name: "Fireplace",
        category: SceneCategory::Relax,
        color: Rgb::new(0xF4, 0x51, 0x1E),
    },
    WizScene {
        id: 18,
        name: "TV Time",
        category: SceneCategory::Relax,
        color: Rgb::new(0x7E, 0x57, 0xC2),
    },
    WizScene {
        id: 14,
        name: "Night Light",
        category: SceneCategory::Relax,
        color: Rgb::new(0x5C, 0x6B, 0xC0),
    },
    // White
    WizScene {
        id: 11,
        name: "Warm White",
        category: SceneCategory::White,
        color: Rgb::new(0xFF, 0xE0, 0x82),
    },
    WizScene {
        id: 30,
        name: "Golden White",
        category: SceneCategory::White,
        color: Rgb::new(0xFF, 0xD5, 0x4F),
    },
    WizScene {
        id: 12,
        name: "Daylight",
        category: SceneCategory::White,
        color: Rgb::new(0xFF, 0xF9, 0xC4),
    },
    WizScene {
        id: 13,
        name: "Cool White",
        category: SceneCategory::White,
        color: Rgb::new(0xE0, 0xF7, 0xFA),
    },
    WizScene {
        id: 15,
        name: "Focus",
        category: SceneCategory::White,
        color: Rgb::new(0x80, 0xDE, 0xEA),
    },
    WizScene {
        id: 17,
        name: "True Colors",
        category: SceneCategory::White,
        color: Rgb::new(0xFF, 0xFF, 0xFF),
    },
    // Mood
    WizScene {
        id: 3,
        name: "Sunset",
        category: SceneCategory::Mood,
        color: Rgb::new(0xFF, 0x57, 0x22),
    },
    WizScene {
        id: 1,
        name: "Ocean",
        category: SceneCategory::Mood,
        color: Rgb::new(0x02, 0x88, 0xD1),
    },
    WizScene {
        id: 7,
        name: "Forest",
        category: SceneCategory::Mood,
        color: Rgb::new(0x2E, 0x7D, 0x32),
    },
    WizScene {
        id: 23,
        name: "Deep Dive",
        category: SceneCategory::Mood,
        color: Rgb::new(0x15, 0x65, 0xC0),
    },
    WizScene {
        id: 24,
        name: "Jungle",
        category: SceneCategory::Mood,
        color: Rgb::new(0x38, 0x8E, 0x3C),
    },
    WizScene {
        id: 25,
        name: "Mojito",
        category: SceneCategory::Mood,
        color: Rgb::new(0x8B, 0xC3, 0x4A),
    },
    WizScene {
        id: 20,
        name: "Spring",
        category: SceneCategory::Mood,
        color: Rgb::new(0x81, 0xC7, 0x84),
    },
    WizScene {
        id: 21,
        name: "Summer",
        category: SceneCategory::Mood,
        color: Rgb::new(0xFF, 0xD5, 0x4F),
    },
    WizScene {
        id: 22,
        name: "Fall",
        category: SceneCategory::Mood,
        color: Rgb::new(0xE6, 0x51, 0x00),
    },
    WizScene {
        id: 19,
        name: "Plant Growth",
        category: SceneCategory::Mood,
        color: Rgb::new(0xAB, 0x47, 0xBC),
    },
    // Party
    WizScene {
        id: 2,
        name: "Romance",
        category: SceneCategory::Party,
        color: Rgb::new(0xE9, 0x1E, 0x63),
    },
    WizScene {
        id: 4,
        name: "Party",
        category: SceneCategory::Party,
        color: Rgb::new(0x9C, 0x27, 0xB0),
    },
    WizScene {
        id: 26,
        name: "Club",
        category: SceneCategory::Party,
        color: Rgb::new(0x67, 0x3A, 0xB7),
    },
    WizScene {
        id: 8,
        name: "Pastel Colors",
        category: SceneCategory::Party,
        color: Rgb::new(0xF4, 0x8F, 0xB1),
    },
    WizScene {
        id: 31,
        name: "Pulse",
        category: SceneCategory::Party,
        color: Rgb::new(0x00, 0xE6, 0x76),
    },
    WizScene {
        id: 32,
        name: "Steampunk",
        category: SceneCategory::Party,
        color: Rgb::new(0x8D, 0x6E, 0x63),
    },
    WizScene {
        id: 27,
        name: "Christmas",
        category: SceneCategory::Party,
        color: Rgb::new(0xD3, 0x2F, 0x2F),
    },
    WizScene {
        id: 28,
        name: "Halloween",
        category: SceneCategory::Party,
        color: Rgb::new(0xFF, 0x6F, 0x00),
    },
    WizScene {
        id: 33,
        name: "Diwali",
        category: SceneCategory::Party,
        color: Rgb::new(0xFF, 0xB3, 0x00),
    },
    // Routine
    WizScene {
        id: 9,
        name: "Wake Up",
        category: SceneCategory::Routine,
        color: Rgb::new(0xFF, 0xE0, 0x82),
    },
    WizScene {
        id: 10,
        name: "Bedtime",
        category: SceneCategory::Routine,
        color: Rgb::new(0x3F, 0x51, 0xB5),
    },
];

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn all_33_wiz_scenes_have_unique_ids() {
        assert_eq!(ALL_SCENES.len(), 33);
        let ids: HashSet<u16> = ALL_SCENES.iter().map(|s| s.id).collect();
        assert_eq!(ids.len(), 33);
        assert_eq!(WizScene::find(33).map(|s| s.name), Some("Diwali"));
    }
}
