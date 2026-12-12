import type { LightDto, Rgb, SettingsDto, ThemeMode } from "../types";

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function rgbToCss(rgb: Rgb, alpha = 1): string {
  if (alpha >= 0.999) {
    return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  }
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`;
}

export function rgbToHex(rgb: Rgb): string {
  const hex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (full.length !== 6) {
    return { r: 253, g: 253, b: 131 };
  }
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
  };
}

export function rgbEqual(a: Rgb, b: Rgb): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

/** Converts HSB (h: 0..360, s: 0..1, v: 0..1) to sRGB. */
export function hsbToRgb(h: number, s: number, v: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const val = clamp(v, 0, 1);
  const sector = Math.floor(hue / 60) % 6;
  const f = hue / 60 - Math.floor(hue / 60);
  const p = Math.round(val * (1 - sat) * 255);
  const q = Math.round(val * (1 - f * sat) * 255);
  const t = Math.round(val * (1 - (1 - f) * sat) * 255);
  const max = Math.round(val * 255);

  switch (sector) {
    case 0:
      return { r: max, g: t, b: p };
    case 1:
      return { r: q, g: max, b: p };
    case 2:
      return { r: p, g: max, b: t };
    case 3:
      return { r: p, g: q, b: max };
    case 4:
      return { r: t, g: p, b: max };
    default:
      return { r: max, g: p, b: q };
  }
}

/** Converts sRGB to [hue 0..360, saturation 0..1, brightness 0..1]. */
export function rgbToHsb(rgb: Rgb): [number, number, number] {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-5) {
    if (max === r) h = 60 * (((g - b) / delta + 6) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  const s = max <= 1e-5 ? 0 : delta / max;
  return [h, s, max];
}

/** WCAG 2.1 relative luminance in [0.0, 1.0]. */
export function relativeLuminance(rgb: Rgb): number {
  const linearize = (c: number) => {
    const s = c / 255.0;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b);
}

/** Picks dark or light ink with strong contrast on top of `bg`. */
export function contrastInk(bg: Rgb): string {
  return relativeLuminance(bg) > 0.38 ? "#141418" : "#FFFFFF";
}

/** Adaptive foreground color for brightness percentage text. */
export function adaptiveMetricColor(
  fillColor: Rgb,
  brightnessPct: number,
  isLight: boolean,
  threshold = 82
): string {
  if (brightnessPct >= threshold) {
    return contrastInk(fillColor);
  }
  return isLight ? "#141418" : "#FFFFFF";
}

export function isLightTheme(mode: ThemeMode, systemPrefersLight?: boolean): boolean {
  if (mode === "Light") return true;
  if (mode === "Dark") return false;
  if (typeof systemPrefersLight === "boolean") return systemPrefersLight;
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
  );
}

/** Computes window surface color matching Slidebar's Transparency toggle + Opacity slider model. */
export function windowSurfaceColor(settings: SettingsDto, systemPrefersLight?: boolean): string {
  const isLight = isLightTheme(settings.themeMode, systemPrefersLight);
  const base: Rgb = isLight ? { r: 242, g: 244, b: 249 } : { r: 12, g: 13, b: 18 };
  const surface = settings.accentTintEnabled
    ? mixRgb(base, settings.accentColor, isLight ? 0.14 : 0.12)
    : base;
  const opacity = settings.transparencyEnabled ? clamp(settings.windowOpacity, 0.0, 0.90) : 1.0;
  return rgbToCss(surface, opacity);
}

export function tileAmbientBg(
  activeRgb: Rgb,
  isOn: boolean,
  isLight: boolean
): string {
  if (isLight) {
    if (isOn) {
      const tinted = mixRgb({ r: 255, g: 255, b: 255 }, activeRgb, 0.24);
      return rgbToCss(tinted, 0.88);
    }
    return "rgba(20, 22, 28, 0.065)";
  }
  if (isOn) {
    const tinted = mixRgb({ r: 28, g: 29, b: 36 }, activeRgb, 0.28);
    return rgbToCss(tinted, 0.74);
  }
  return "rgba(255, 255, 255, 0.075)";
}

const KELVIN_STOPS: Array<{ k: number; rgb: Rgb }> = [
  { k: 2000, rgb: { r: 255, g: 168, b: 74 } },  // #FFA84A
  { k: 2900, rgb: { r: 255, g: 196, b: 122 } }, // #FFC47A
  { k: 4000, rgb: { r: 255, g: 231, b: 194 } }, // #FFE7C2
  { k: 6500, rgb: { r: 220, g: 232, b: 255 } }, // #DCE8FF
];

/** Maps Kelvin colour temperature to a display sRGB colour by piecewise linear interpolation. */
export function kelvinToDisplayRgb(kelvin: number): Rgb {
  if (kelvin <= KELVIN_STOPS[0].k) return KELVIN_STOPS[0].rgb;
  const last = KELVIN_STOPS[KELVIN_STOPS.length - 1];
  if (kelvin >= last.k) return last.rgb;

  for (let i = 0; i < KELVIN_STOPS.length - 1; i++) {
    const a = KELVIN_STOPS[i];
    const b = KELVIN_STOPS[i + 1];
    if (kelvin >= a.k && kelvin <= b.k) {
      const t = (kelvin - a.k) / (b.k - a.k);
      return mixRgb(a.rgb, b.rgb, t);
    }
  }
  return last.rgb;
}

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

function srgbToLinear(c255: number): number {
  const s = clamp(c255 / 255, 0, 1);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearToSrgb255(lin: number): number {
  const c = clamp(lin, 0, 1);
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(clamp(s * 255, 0, 255));
}

function oklchToLinearSrgb(l: number, c: number, hDeg: number): [number, number, number] {
  const hRad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.2914855480 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const r = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3;
  return [r, g, bl];
}

/** Converts sRGB to OKLCH (L in [0,1], C >= 0, H in [0,360)). */
export function rgbToOklch(rgb: Rgb): Oklch {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const l = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const bv = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;

  const c = Math.sqrt(a * a + bv * bv);
  let h = (Math.atan2(bv, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l, c, h };
}

/** Converts OKLCH to sRGB, preserving lightness and hue while keeping chroma as high as sRGB gamut allows. */
export function oklchToRgb(l: number, c: number, h: number): Rgb {
  const clampedL = clamp(l, 0, 1);
  const inGamut = (r: number, g: number, b: number) =>
    r >= -0.0005 && r <= 1.0005 && g >= -0.0005 && g <= 1.0005 && b >= -0.0005 && b <= 1.0005;

  let [r, g, b] = oklchToLinearSrgb(clampedL, c, h);
  if (!inGamut(r, g, b)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      const [tr, tg, tb] = oklchToLinearSrgb(clampedL, mid, h);
      if (inGamut(tr, tg, tb)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    [r, g, b] = oklchToLinearSrgb(clampedL, lo, h);
  }

  return {
    r: linearToSrgb255(r),
    g: linearToSrgb255(g),
    b: linearToSrgb255(b),
  };
}

export interface TileColors {
  displayColor: Rgb;
  iconColor: Rgb;
  tileColor: Rgb;
  bodyTintColor: string;
}

/** Computes display, icon-circle (L 0.70–0.85), tile-gradient (L 0.30–0.40), and 16% body tint colours. */
export function computeTileColors(
  light: Pick<LightDto, "currentMode" | "color" | "activeColor" | "colorTemperature">,
  isLightMode = false
): TileColors {
  const displayColor =
    light.currentMode === "Color"
      ? light.color
      : light.currentMode === "Scene"
        ? light.activeColor
        : kelvinToDisplayRgb(light.colorTemperature);

  const { l, c, h } = rgbToOklch(displayColor);
  const iconL = clamp(l, 0.70, 0.85);
  const tileL = clamp(l, 0.30, 0.40);

  // Keep chroma high on warm/tinted hues so darkening to 0.30–0.40 stays vibrant rather than muddy brown.
  const iconColor = oklchToRgb(iconL, c, h);
  const tileColor = oklchToRgb(tileL, c, h);

  const glassBase: Rgb = isLightMode ? { r: 246, g: 247, b: 251 } : { r: 18, g: 19, b: 25 };
  const bodyTintColor = rgbToCss(mixRgb(glassBase, displayColor, 0.16), isLightMode ? 0.84 : 0.80);

  return { displayColor, iconColor, tileColor, bodyTintColor };
}

/** Shortest angular hue distance in degrees [0, 180] in OKLCH (returns 180 if either colour is near-achromatic). */
export function hueDistanceDeg(a: Rgb, b: Rgb): number {
  const oa = rgbToOklch(a);
  const ob = rgbToOklch(b);
  if (oa.c < 0.03 || ob.c < 0.03) return 180;
  const diff = Math.abs(oa.h - ob.h) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export interface LightCapabilities {
  supportsWhite: boolean;
  supportsColor: boolean;
}

/** Infers whether a luminaire supports tunable white and/or RGB colour from its module metadata. */
export function getLightCapabilities(
  light: Pick<LightDto, "protocol" | "moduleName">
): LightCapabilities {
  const mod = light.moduleName.toLowerCase();
  const hasColorWord = mod.includes("rgb") || mod.includes("color") || mod.includes("colour");
  const isWhiteOnly =
    !hasColorWord &&
    /(tunable|shtw|_tw\b|shdw|_dw\b|white[-_ ]?only|warm[-_ ]?white|filament)/i.test(mod);
  const isColorOnly =
    /(rgb[-_ ]?only|color[-_ ]?only|colour[-_ ]?only|ws2812|neopixel)/i.test(mod);

  return {
    supportsWhite: !isColorOnly,
    supportsColor: !isWhiteOnly,
  };
}
