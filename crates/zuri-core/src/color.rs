use serde::{Deserialize, Serialize};
use std::fmt;

/// 8-bit sRGB color triple.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb {
    pub const WHITE: Self = Self {
        r: 255,
        g: 255,
        b: 255,
    };
    pub const BLACK: Self = Self { r: 0, g: 0, b: 0 };

    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }

    /// Formats as uppercase `#RRGGBB`.
    pub fn to_hex(self) -> String {
        format!("#{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }

    /// Parses `#RRGGBB`, `RRGGBB`, or `#AARRGGBB` hex strings.
    pub fn from_hex(hex: &str) -> Option<Self> {
        let trimmed = hex.trim().trim_start_matches('#');
        let rgb_slice = match trimmed.len() {
            6 => trimmed,
            8 => &trimmed[2..8],
            _ => return None,
        };
        let r = u8::from_str_radix(&rgb_slice[0..2], 16).ok()?;
        let g = u8::from_str_radix(&rgb_slice[2..4], 16).ok()?;
        let b = u8::from_str_radix(&rgb_slice[4..6], 16).ok()?;
        Some(Self { r, g, b })
    }
}

impl Default for Rgb {
    fn default() -> Self {
        Self::WHITE
    }
}

impl fmt::Display for Rgb {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "#{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }
}

/// Curated quick-pick swatch definition.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ColorSwatch {
    pub name: &'static str,
    pub hex: &'static str,
    pub rgb: Rgb,
}

pub const PRESET_SWATCHES: &[ColorSwatch] = &[
    ColorSwatch {
        name: "Ruby Red",
        hex: "#FF3B30",
        rgb: Rgb::new(0xFF, 0x3B, 0x30),
    },
    ColorSwatch {
        name: "Amber Orange",
        hex: "#FF9500",
        rgb: Rgb::new(0xFF, 0x95, 0x00),
    },
    ColorSwatch {
        name: "Sun Yellow",
        hex: "#FFCC00",
        rgb: Rgb::new(0xFF, 0xCC, 0x00),
    },
    ColorSwatch {
        name: "Emerald Green",
        hex: "#34C759",
        rgb: Rgb::new(0x34, 0xC7, 0x59),
    },
    ColorSwatch {
        name: "Turquoise",
        hex: "#00C7BE",
        rgb: Rgb::new(0x00, 0xC7, 0xBE),
    },
    ColorSwatch {
        name: "Ocean Blue",
        hex: "#007AFF",
        rgb: Rgb::new(0x00, 0x7A, 0xFF),
    },
    ColorSwatch {
        name: "Royal Indigo",
        hex: "#5856D6",
        rgb: Rgb::new(0x58, 0x56, 0xD6),
    },
    ColorSwatch {
        name: "Vibrant Purple",
        hex: "#AF52DE",
        rgb: Rgb::new(0xAF, 0x52, 0xDE),
    },
    ColorSwatch {
        name: "Hot Pink",
        hex: "#FF2D55",
        rgb: Rgb::new(0xFF, 0x2D, 0x55),
    },
    ColorSwatch {
        name: "Candle Warm (2200K)",
        hex: "#FFE0B2",
        rgb: Rgb::new(0xFF, 0xE0, 0xB2),
    },
    ColorSwatch {
        name: "Soft White (3000K)",
        hex: "#FFF9C4",
        rgb: Rgb::new(0xFF, 0xF9, 0xC4),
    },
    ColorSwatch {
        name: "Daylight White (6500K)",
        hex: "#FFFFFF",
        rgb: Rgb::new(0xFF, 0xFF, 0xFF),
    },
];

/// Curated Kelvin temperature presets.
pub const KELVIN_PRESETS: &[(&str, u16)] = &[
    ("Candle", 2000),
    ("Warm", 2700),
    ("Soft", 3200),
    ("Neutral", 4000),
    ("Daylight", 5000),
    ("Cool", 6500),
];

/// Converts correlated color temperature in Kelvin (e.g. 2000K-6500K) to sRGB.
pub fn kelvin_to_rgb(kelvin: u16) -> Rgb {
    let temp = (kelvin.clamp(1000, 12000) as f64) / 100.0;

    let red = if temp <= 66.0 {
        255.0
    } else {
        (329.698727446 * (temp - 60.0).powf(-0.1332047592)).clamp(0.0, 255.0)
    };

    let green = if temp <= 66.0 {
        (99.4708025861 * temp.ln() - 161.1195681661).clamp(0.0, 255.0)
    } else {
        (288.1221695283 * (temp - 60.0).powf(-0.0755148492)).clamp(0.0, 255.0)
    };

    let blue = if temp >= 66.0 {
        255.0
    } else if temp <= 19.0 {
        0.0
    } else {
        (138.5177312231 * (temp - 10.0).ln() - 305.0447927307).clamp(0.0, 255.0)
    };

    Rgb {
        r: red as u8,
        g: green as u8,
        b: blue as u8,
    }
}

/// Converts sRGB to `(hue_deg [0..360), saturation [0..1], brightness [0..1])`.
pub fn rgb_to_hsb(rgb: Rgb) -> (f64, f64, f64) {
    let rd = f64::from(rgb.r) / 255.0;
    let gd = f64::from(rgb.g) / 255.0;
    let bd = f64::from(rgb.b) / 255.0;

    let max = rd.max(gd).max(bd);
    let min = rd.min(gd).min(bd);
    let delta = max - min;

    let mut hue = 0.0;
    if delta > f64::EPSILON {
        if (max - rd).abs() < f64::EPSILON {
            hue = 60.0 * (((gd - bd) / delta).rem_euclid(6.0));
        } else if (max - gd).abs() < f64::EPSILON {
            hue = 60.0 * (((bd - rd) / delta) + 2.0);
        } else {
            hue = 60.0 * (((rd - gd) / delta) + 4.0);
        }
    }

    let saturation = if max <= f64::EPSILON {
        0.0
    } else {
        delta / max
    };
    (hue, saturation, max)
}

/// Converts HSB (`hue_deg`, `saturation [0..1]`, `brightness [0..1]`) to sRGB.
pub fn hsb_to_rgb(hue_deg: f64, saturation: f64, brightness: f64) -> Rgb {
    let hue = hue_deg.rem_euclid(360.0);
    let sat = saturation.clamp(0.0, 1.0);
    let val = brightness.clamp(0.0, 1.0);

    let sector = (hue / 60.0).floor() as i32 % 6;
    let f = (hue / 60.0) - (hue / 60.0).floor();

    let v = (val * 255.0).round() as u8;
    let p = (val * (1.0 - sat) * 255.0).round() as u8;
    let q = (val * (1.0 - f * sat) * 255.0).round() as u8;
    let t = (val * (1.0 - (1.0 - f) * sat) * 255.0).round() as u8;

    match sector {
        0 => Rgb::new(v, t, p),
        1 => Rgb::new(q, v, p),
        2 => Rgb::new(p, v, t),
        3 => Rgb::new(p, q, v),
        4 => Rgb::new(t, p, v),
        _ => Rgb::new(v, p, q),
    }
}

/// Computes WCAG 2.1 relative luminance in `[0.0, 1.0]`.
pub fn relative_luminance(rgb: Rgb) -> f64 {
    fn linearize(channel: u8) -> f64 {
        let srgb = f64::from(channel) / 255.0;
        if srgb <= 0.03928 {
            srgb / 12.92
        } else {
            ((srgb + 0.055) / 1.055).powf(2.4)
        }
    }
    0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b)
}

/// Computes WCAG contrast ratio between two sRGB colors (`1.0` to `21.0`).
pub fn contrast_ratio(a: Rgb, b: Rgb) -> f64 {
    let la = relative_luminance(a);
    let lb = relative_luminance(b);
    let (bright, dark) = if la >= lb { (la, lb) } else { (lb, la) };
    (bright + 0.05) / (dark + 0.05)
}

/// Returns `preferred` if it satisfies `min_ratio` contrast on `background`;
/// otherwise chooses whichever of dark `#18181C` or light `#FFFFFF` maximizes readability.
pub fn readable_on(background: Rgb, preferred: Rgb, min_ratio: f64) -> Rgb {
    if contrast_ratio(background, preferred) >= min_ratio {
        return preferred;
    }
    let dark = Rgb::new(24, 24, 28);
    let light = Rgb::WHITE;
    if contrast_ratio(background, dark) >= contrast_ratio(background, light) {
        dark
    } else {
        light
    }
}

/// Linearly interpolates between two colors (`t` clamped to `[0.0, 1.0]`).
pub fn blend(a: Rgb, b: Rgb, t: f32) -> Rgb {
    let t = t.clamp(0.0, 1.0);
    let lerp = |c0: u8, c1: u8| -> u8 {
        (f32::from(c0) + (f32::from(c1) - f32::from(c0)) * t).round() as u8
    };
    Rgb::new(lerp(a.r, b.r), lerp(a.g, b.g), lerp(a.b, b.b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_round_trip_and_argb_parsing() {
        let c = Rgb::new(0x7C, 0x4D, 0xFF);
        assert_eq!(c.to_hex(), "#7C4DFF");
        assert_eq!(Rgb::from_hex("#7c4dff"), Some(c));
        assert_eq!(Rgb::from_hex("FF7C4DFF"), Some(c));
        assert_eq!(Rgb::from_hex("bad"), None);
    }

    #[test]
    fn kelvin_warm_is_amber_and_cool_is_blue_white() {
        let candle = kelvin_to_rgb(2000);
        assert!(candle.r > candle.g && candle.g > candle.b);

        let daylight = kelvin_to_rgb(6500);
        assert!(daylight.r > 240 && daylight.g > 240 && daylight.b > 240);
    }

    #[test]
    fn rgb_hsb_round_trip_preserves_primary_colors() {
        for sample in [
            Rgb::new(255, 0, 0),
            Rgb::new(0, 255, 0),
            Rgb::new(0, 0, 255),
            Rgb::new(124, 77, 255),
            Rgb::new(255, 179, 0),
        ] {
            let (h, s, b) = rgb_to_hsb(sample);
            let reconstructed = hsb_to_rgb(h, s, b);
            assert!(
                (i16::from(sample.r) - i16::from(reconstructed.r)).abs() <= 1
                    && (i16::from(sample.g) - i16::from(reconstructed.g)).abs() <= 1
                    && (i16::from(sample.b) - i16::from(reconstructed.b)).abs() <= 1,
                "expected {sample:?}, got {reconstructed:?}"
            );
        }
    }

    #[test]
    fn readable_on_picks_dark_text_on_bright_white_bulb() {
        let chosen = readable_on(Rgb::WHITE, Rgb::WHITE, 4.5);
        assert_eq!(chosen, Rgb::new(24, 24, 28));
        assert!(contrast_ratio(Rgb::WHITE, chosen) >= 4.5);
    }
}
