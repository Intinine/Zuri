import type { CSSProperties } from "react";
import type { NavTab, Rgb, SettingsDto, Theme } from "../types";
import { clamp, contrastInk, hexToRgb, isLightTheme, relativeLuminance, rgbToCss, rgbToHex } from "./color";

export const THEMES: { id: Theme; label: string; blurb: string }[] = [
  { id: "Glass", label: "Default", blurb: "Acrylic with your accent colour" },
  { id: "Swiss", label: "Swiss", blurb: "Grid, grotesk and a glow from your lights" },
  { id: "Revu", label: "Revu", blurb: "Paper sheets and serif figures" },
  { id: "Poster", label: "Poster", blurb: "Loud colour, huge type" },
];

const INK = "#0B0B0B";
const PAPER = "#F4F2EC";
const POSTER_SCREENS: Record<NavTab, string> = {
  devices: "#FFD83A",
  automations: "#A6E35A",
  settings: PAPER,
};

/** The colours fans and speakers take while they are on. */
export const FAN_GLOW: Rgb = { r: 127, g: 217, b: 196 };
export const CAST_GLOW: Rgb = { r: 255, g: 142, b: 94 };

/** A light's colour pushed to poster strength: same hue, strong saturation, middling lightness. */
export function loudColor({ r, g, b }: Rgb): string {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const delta = max - min;
  if (delta < 0.04) return PAPER;
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const sector =
    max === R ? ((G - B) / delta + 6) % 6 : max === G ? (B - R) / delta + 2 : (R - G) / delta + 4;
  const hue = sector * 60;
  const sat0 = delta / Math.max(1e-3, 1 - Math.abs(max + min - 1));
  const sat = clamp(0.72 + 0.2 * sat0, 0.72, 0.92);
  const l = hue >= 40 && hue <= 170 ? 0.58 : hue >= 190 && hue <= 290 ? 0.5 : 0.53;
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (l - sat * Math.min(l, 1 - l) * clamp(Math.min(k - 3, 9 - k), -1, 1)));
  };
  return rgbToHex({ r: channel(0), g: channel(8), b: channel(4) });
}

/** Black on a loud colour, or paper where black would not read. */
const inkOn = (hex: string) => (relativeLuminance(hexToRgb(hex)) > 0.18 ? INK : "#F6F4EE");

const vars = (v: Record<string, string>) => v as CSSProperties;

/** Custom properties for a device that is on; each theme's tile rules choose what to do with them. */
export const glowVars = (glow: Rgb): CSSProperties => {
  const loud = loudColor(glow);
  return vars({
    "--glow": rgbToCss(glow),
    "--glow-ink": inkOn(rgbToHex(glow)),
    "--loud": loud,
    "--loud-ink": inkOn(loud),
  });
};

/** Poster derives its whole palette (index.css) from a screen colour and its ink. */
const posterVars = (screen: string) => vars({ "--screen": screen, "--ink": inkOn(screen) });

/** Root attributes for the chosen theme. Glass keeps its accent; the others use their own ink.
 * `glow` is the open device's colour, which Poster fills the window with. */
export function rootTheme(
  settings: SettingsDto,
  tab: NavTab,
  systemPrefersLight: boolean,
  glow: Rgb | null
) {
  const glass = settings.theme === "Glass";
  return {
    glass,
    "data-theme": settings.theme.toLowerCase(),
    isLight: !glass || isLightTheme(settings.themeMode, systemPrefersLight),
    style: glass
      ? vars({
          "--accent-color": rgbToHex(settings.accentColor),
          "--on-accent": contrastInk(settings.accentColor),
        })
      : settings.theme === "Poster"
        ? posterVars(glow ? loudColor(glow) : POSTER_SCREENS[tab])
        : {},
  };
}
