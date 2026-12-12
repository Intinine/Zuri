import type { Rgb, SettingsDto, ThemeMode } from "../types";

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

export function isLightTheme(mode: ThemeMode): boolean {
  return mode === "Light";
}

/** Computes window surface color matching Slidebar's Transparency toggle + Opacity slider model. */
export function windowSurfaceColor(settings: SettingsDto): string {
  const isLight = isLightTheme(settings.themeMode);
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
