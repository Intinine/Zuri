import React, { useRef, useState } from "react";
import {
  adaptiveMetricColor,
  contrastInk,
  isLightTheme,
  rgbEqual,
  rgbToCss,
} from "../lib/color";
import type { LightDto, Rgb, SettingsDto } from "../types";
import { ColorPopover } from "./ColorPopover";
import { Icon } from "./Icons";

interface LightDetailPaneProps {
  light: LightDto | null;
  settings: SettingsDto;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onBrightnessChange: (ip: string, brightness: number) => void;
  onTemperatureChange: (ip: string, kelvin: number) => void;
  onRgbChange: (ip: string, rgb: Rgb) => void;
  onOpenLightSettings: () => void;
}

const FIXED_PRESETS: { name: string; rgb: Rgb }[] = [
  { name: "Coral Red", rgb: { r: 255, g: 69, b: 69 } },
  { name: "Periwinkle", rgb: { r: 175, g: 180, b: 255 } },
  { name: "Lime Glow", rgb: { r: 156, g: 255, b: 85 } },
  { name: "Warm Amber", rgb: { r: 255, g: 179, b: 79 } },
  { name: "Orchid", rgb: { r: 231, g: 68, b: 210 } },
];

export const LightDetailPane: React.FC<LightDetailPaneProps> = ({
  light,
  settings,
  onTogglePower,
  onBrightnessChange,
  onTemperatureChange,
  onRgbChange,
  onOpenLightSettings,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const isLight = isLightTheme(settings.themeMode);

  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/65" : "text-white/65";

  if (!light) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6">
        <p className={`text-[17px] font-semibold ${primaryText}`}>No light selected</p>
        <p className={`text-[12.5px] mt-1.5 ${mutedText}`}>
          Click a light tile to toggle &amp; open it, or hold to open without toggling.
        </p>
      </div>
    );
  }

  const roomLabel = light.room.trim() || "Bedroom";
  const brightnessFill: Rgb =
    light.currentMode === "Color" ? light.color : { r: 253, g: 253, b: 131 };
  const activeSwatch = light.currentMode === "Color" ? light.color : null;
  const isCustomColorActive =
    activeSwatch !== null && !FIXED_PRESETS.some((p) => rgbEqual(p.rgb, activeSwatch));

  return (
    <div className="relative h-full flex flex-col gap-2.5 overflow-y-auto limelight-scroll p-1">
      {/* Top Header: Power button + Light Name + 2-bar Settings trigger */}
      <div className="flex items-center justify-between gap-3 shrink-0 pt-1 pl-1">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label={light.isOn ? "Turn off" : "Turn on"}
            onClick={() => onTogglePower(light.ipAddress, !light.isOn)}
            style={{
              boxShadow: light.isOn
                ? `0 0 0 5px ${rgbToCss(light.activeColor, isLight ? 0.28 : 0.22)}`
                : "none",
            }}
            className={`relative w-[44px] h-[44px] shrink-0 rounded-full border flex items-center justify-center transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.06] active:scale-[0.92] cursor-pointer ${
              light.isOn
                ? isLight
                  ? "bg-[#141418] text-white border-black/20"
                  : "bg-white/[0.95] text-[#111115] border-white/30"
                : isLight
                  ? "bg-black/[0.08] text-[#141418] border-black/15"
                  : "bg-white/[0.14] text-white border-white/25"
            }`}
          >
            <Icon name="power" className="w-[20px] h-[20px]" />
          </button>

          <div className="flex flex-col justify-center min-w-0">
            <h2
              className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight truncate ${primaryText}`}
            >
              {light.displayName}
            </h2>
            <p className={`text-[11.5px] leading-tight mt-0.5 truncate ${mutedText}`}>
              {roomLabel} · {light.protocolLabel} · {light.isOn ? "On" : "Off"}
            </p>
          </div>
        </div>

        <button
          type="button"
          title="Light settings & icon picker"
          aria-label="Light settings"
          onClick={onOpenLightSettings}
          className={`w-[32px] h-[32px] shrink-0 rounded-lg flex flex-col items-center justify-center gap-[3.5px] transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer ${
            isLight ? "hover:bg-black/[0.07]" : "hover:bg-white/[0.08]"
          }`}
        >
          <span
            className={`w-[18px] h-[3.5px] rounded-full ${
              isLight ? "bg-[#141418]/75" : "bg-[#d9d9d9]"
            }`}
          />
          <span
            className={`w-[18px] h-[3.5px] rounded-full ${
              isLight ? "bg-[#141418]/75" : "bg-[#d9d9d9]"
            }`}
          />
        </button>
      </div>

      {/* Brightness Card */}
      <div className={`rounded-2xl border px-3.5 py-2.5 shrink-0 ${cardSurface}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Brightness</span>
        </div>
        <ModernBrightnessSlider
          brightness={light.brightness}
          fillRgb={brightnessFill}
          isLight={isLight}
          enabled={light.isOn}
          onChange={(val) => onBrightnessChange(light.ipAddress, val)}
        />
      </div>

      {/* Temperature Card */}
      <div className={`rounded-2xl border px-3.5 py-2.5 shrink-0 ${cardSurface}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Temperature</span>
          <span
            className={`text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md ${
              isLight ? "bg-black/[0.07] text-[#141418]" : "bg-white/[0.11] text-white/90"
            }`}
          >
            {light.colorTemperature}K
          </span>
        </div>
        <ModernTemperatureSlider
          kelvin={light.colorTemperature}
          isLight={isLight}
          onChange={(val) => onTemperatureChange(light.ipAddress, val)}
        />
      </div>

      {/* Presets Card + Slidebar Color Picker */}
      <div
        className={`relative rounded-2xl border px-3.5 py-2.5 flex-1 min-h-[96px] flex flex-col justify-between ${cardSurface}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Presets</span>
          <span className={`text-[11px] font-medium ${mutedText}`}>
            {light.currentMode === "Color" ? "Custom Color" : "Tap a swatch"}
          </span>
        </div>

        <div className="grid grid-cols-6 gap-2.5 items-center my-auto">
          {FIXED_PRESETS.map((preset) => {
            const isActive = activeSwatch !== null && rgbEqual(activeSwatch, preset.rgb);
            return (
              <button
                key={preset.name}
                type="button"
                title={preset.name}
                aria-label={`Apply ${preset.name}`}
                onClick={() => onRgbChange(light.ipAddress, preset.rgb)}
                style={{ backgroundColor: rgbToCss(preset.rgb, 1) }}
                className={`h-[clamp(42px,6.8vh,56px)] w-full rounded-xl transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:scale-[1.04] active:scale-[0.95] cursor-pointer shadow-xs ${
                  isActive
                    ? isLight
                      ? "ring-2 ring-[#141418] ring-offset-2 ring-offset-white/60"
                      : "ring-2 ring-white ring-offset-2 ring-offset-[#141418]"
                    : isLight
                      ? "border border-black/15"
                      : "border border-white/15"
                }`}
              />
            );
          })}

          {/* Slidebar conic-gradient custom color trigger + '+' */}
          <button
            type="button"
            title="Custom color picker"
            aria-label="Open custom color picker"
            onClick={() => setPickerOpen((prev) => !prev)}
            style={{
              background:
                "conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)",
            }}
            className={`h-[clamp(42px,6.8vh,56px)] w-full rounded-xl border-2 border-white/40 flex items-center justify-center transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:scale-[1.04] active:scale-[0.95] cursor-pointer shadow-xs ${
              isCustomColorActive || pickerOpen
                ? isLight
                  ? "ring-2 ring-[#141418] ring-offset-2 ring-offset-white/60"
                  : "ring-2 ring-white ring-offset-2 ring-offset-[#141418]"
                : ""
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-black/45 border border-white/80 text-white flex items-center justify-center backdrop-blur-xs">
              <Icon name="plus" className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>

        {/* Slidebar Floating Color Popover */}
        {pickerOpen && (
          <div className="absolute left-0 right-0 bottom-0 z-30">
            <ColorPopover
              color={light.activeColor}
              accentColor={settings.accentColor}
              isLight={isLight}
              onChange={(rgb) => onRgbChange(light.ipAddress, rgb)}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
};

interface ModernBrightnessSliderProps {
  brightness: number;
  fillRgb: Rgb;
  isLight: boolean;
  enabled: boolean;
  onChange: (value: number) => void;
}

const ModernBrightnessSlider: React.FC<ModernBrightnessSliderProps> = ({
  brightness,
  fillRgb,
  isLight,
  enabled,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    if (!enabled || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0.01, (clientX - rect.left) / rect.width));
    const next = Math.min(100, Math.max(1, Math.round(ratio * 100)));
    if (next !== brightness) onChange(next);
  };

  const fillPct = Math.min(100, Math.max(4, brightness));
  const metricColor = adaptiveMetricColor(fillRgb, brightness, isLight, 82);
  const leftIconColor = brightness >= 12 ? contrastInk(fillRgb) : isLight ? "#141418" : "#FFFFFF";

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Brightness"
      aria-valuemin={1}
      aria-valuemax={100}
      aria-valuenow={brightness}
      aria-disabled={!enabled}
      tabIndex={enabled ? 0 : -1}
      onPointerDown={(e) => {
        if (!enabled) return;
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (draggingRef.current) updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (draggingRef.current) {
          draggingRef.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onKeyDown={(e) => {
        if (!enabled) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          onChange(Math.min(100, brightness + 2));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          onChange(Math.max(1, brightness - 2));
        }
      }}
      className={`group relative h-[40px] w-full rounded-xl border overflow-hidden select-none transition-opacity ${
        isLight
          ? "bg-black/[0.06] border-black/[0.11]"
          : "bg-white/[0.06] border-white/[0.12]"
      } ${enabled ? "cursor-pointer" : "opacity-55 cursor-default"}`}
    >
      <div
        className="absolute inset-y-0 left-0 rounded-r-lg transition-[width] duration-100 ease-out pointer-events-none flex items-center justify-end pr-1.5"
        style={{
          width: `${fillPct}%`,
          backgroundColor: rgbToCss(fillRgb, enabled ? 0.95 : 0.45),
        }}
      >
        <div
          className="w-[3px] h-4 rounded-full opacity-55"
          style={{ backgroundColor: contrastInk(fillRgb) }}
        />
      </div>

      <div className="relative z-10 h-full px-3 flex items-center justify-between pointer-events-none">
        <span style={{ color: leftIconColor }} className="flex items-center justify-center">
          <Icon name="Spotlight" className="w-4 h-4" />
        </span>
        <span
          className="text-[13px] font-semibold leading-none tabular-nums transition-colors duration-150"
          style={{ color: metricColor }}
        >
          {brightness}%
        </span>
      </div>
    </div>
  );
};

interface ModernTemperatureSliderProps {
  kelvin: number;
  isLight: boolean;
  onChange: (kelvin: number) => void;
}

const ModernTemperatureSlider: React.FC<ModernTemperatureSliderProps> = ({
  kelvin,
  isLight,
  onChange,
}) => {
  const minK = 2000;
  const maxK = 6500;
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = minK + ratio * (maxK - minK);
    const snapped = Math.min(maxK, Math.max(minK, Math.round(raw / 50) * 50));
    if (snapped !== kelvin) onChange(snapped);
  };

  const ratio = Math.min(1, Math.max(0, (kelvin - minK) / (maxK - minK)));

  return (
    <div>
      <div
        ref={trackRef}
        role="slider"
        aria-label="Color Temperature"
        aria-valuemin={minK}
        aria-valuemax={maxK}
        aria-valuenow={kelvin}
        tabIndex={0}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (draggingRef.current) {
            draggingRef.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(maxK, kelvin + 50));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(minK, kelvin - 50));
          }
        }}
        style={{
          background:
            "linear-gradient(90deg, #ffae42 0%, #ffe6b3 45%, #fff7eb 72%, #d8e9ff 100%)",
        }}
        className={`relative h-[38px] w-full rounded-xl border cursor-pointer select-none ${
          isLight ? "border-black/15" : "border-white/20"
        }`}
      >
        <div
          className="absolute top-1/2 -translate-y-1/2 w-[12px] h-[28px] rounded-[6px] bg-white border-2 border-[#141418]/80 shadow-md pointer-events-none transition-[left] duration-75 ease-out"
          style={{ left: `calc(${ratio} * (100% - 12px))` }}
        />
      </div>

      <div className="mt-1 flex items-center justify-between text-[11px] font-medium">
        <span className={isLight ? "text-[#141418]/65" : "text-white/65"}>2000K · Warm</span>
        <span className={isLight ? "text-[#141418]/65" : "text-white/65"}>6500K · Daylight</span>
      </div>
    </div>
  );
};
