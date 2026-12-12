import React, { useEffect, useRef, useState } from "react";
import {
  getLightCapabilities,
  isLightTheme,
  rgbEqual,
  rgbToCss,
  rgbToHex,
} from "../lib/color";
import type { LightDto, Rgb, SettingsDto } from "../types";
import { ColorPopover } from "./ColorPopover";
import { Icon } from "./Icons";
import { Slider } from "./Slider";

interface LightDetailPaneProps {
  light: LightDto | null;
  settings: SettingsDto;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onBrightnessChange: (ip: string, brightness: number) => void;
  onTemperatureChange: (ip: string, kelvin: number) => void;
  onRgbChange: (ip: string, rgb: Rgb) => void;
  onSavePreset: (rgb: Rgb) => void;
  onRemovePreset: (rgb: Rgb) => void;
  onUpdateLightMeta: (ip: string, customName: string, room: string, iconType: string) => void;
  onPulseLight: (ip: string) => void;
  onRemoveLight: (ip: string) => void;
  onOpenLightSettings: () => void;
}

const WHITE_PRESETS: { name: string; label: string; kelvin: number; rgb: Rgb }[] = [
  { name: "Candle 2200K", label: "2200K", kelvin: 2200, rgb: { r: 255, g: 176, b: 87 } },
  { name: "Warm 2700K", label: "2700K", kelvin: 2700, rgb: { r: 255, g: 204, b: 136 } },
  { name: "Neutral 4000K", label: "4000K", kelvin: 4000, rgb: { r: 255, g: 238, b: 212 } },
  { name: "Cool 6500K", label: "6500K", kelvin: 6500, rgb: { r: 214, g: 230, b: 255 } },
];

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
  onSavePreset,
  onRemovePreset,
  onUpdateLightMeta,
  onPulseLight,
  onRemoveLight,
  onOpenLightSettings,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [tempActivating, setTempActivating] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const isLight = isLightTheme(settings.themeMode);

  const cardSurface = isLight
    ? "bg-white/[0.76] border-black/[0.09] shadow-xs"
    : "bg-white/[0.075] border-white/[0.11]";
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/80" : "text-white/82";

  useEffect(() => {
    setMenuOpen(false);
    setMoveMenuOpen(false);
    setInfoOpen(false);
    setRenaming(false);
    setTempActivating(false);
  }, [light?.ipAddress]);

  useEffect(() => {
    if (light?.currentMode !== "Color") {
      setTempActivating(false);
    }
  }, [light?.currentMode]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setMoveMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setMoveMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  if (!light) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6">
        <p className={`text-[17px] font-semibold ${primaryText}`}>No light selected</p>
        <p className={`text-[12.5px] mt-1.5 ${mutedText}`}>
          Click a light tile to select it, or tap its icon to toggle power.
        </p>
      </div>
    );
  }

  const roomLabel = light.room.trim() || "Bedroom";
  const { supportsWhite, supportsColor } = getLightCapabilities(light);
  const isColorMode = light.currentMode === "Color" && supportsColor;
  const isWhiteMode = !isColorMode && light.currentMode !== "Scene";
  const tempInactive = isColorMode && !tempActivating;
  const brightnessFill: Rgb = isColorMode ? light.color : { r: 253, g: 253, b: 131 };

  // Filter out any duplicates between Colors and Saved so Saved only shows distinct user-created presets
  const savedPresets = settings.customPresets.filter(
    (saved) => !FIXED_PRESETS.some((fixed) => rgbEqual(fixed.rgb, saved))
  );

  const matchedWhite =
    isWhiteMode && supportsWhite
      ? WHITE_PRESETS.find((p) => Math.abs(light.colorTemperature - p.kelvin) <= 25)
      : undefined;
  const matchedFixed =
    isColorMode && supportsColor
      ? FIXED_PRESETS.find((p) => rgbEqual(p.rgb, light.color))
      : undefined;
  const matchedSaved =
    isColorMode && supportsColor && !matchedFixed
      ? savedPresets.find((p) => rgbEqual(p, light.color))
      : undefined;

  const presetHeaderState =
    light.currentMode === "Scene"
      ? "Scene"
      : matchedWhite
        ? matchedWhite.name
        : matchedFixed
          ? matchedFixed.name
          : matchedSaved
            ? `Saved ${rgbToHex(matchedSaved)}`
            : isColorMode
              ? "Custom Color"
              : `Custom ${light.colorTemperature}K`;

  const ringOffsetClass = isLight ? "ring-offset-white/80" : "ring-offset-[#141418]";

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const commitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== light.displayName) {
      onUpdateLightMeta(light.ipAddress, trimmed, roomLabel, light.iconType);
    }
    setRenaming(false);
  };

  const flyoutItemClass = `w-full px-3 py-1.5 rounded-lg text-left text-[12.5px] font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
    isLight
      ? "text-[#141418] hover:bg-black/[0.07]"
      : "text-white hover:bg-white/[0.10]"
  }`;

  return (
    <div className="relative h-full flex flex-col gap-[var(--space-stack)] overflow-y-auto limelight-scroll p-1 pr-1.5">
      {/* Top Header: Power button + Light Name + Kebab (⋯) flyout */}
      <div className="flex items-center justify-between gap-3 shrink-0 pt-1 pl-1">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            aria-label={light.isOn ? "Turn off" : "Turn on"}
            onClick={() => onTogglePower(light.ipAddress, !light.isOn)}
            style={{
              boxShadow: light.isOn
                ? `0 0 0 5px ${rgbToCss(light.activeColor, isLight ? 0.28 : 0.22)}`
                : "none",
            }}
            className={`relative w-[44px] h-[44px] shrink-0 rounded-full border flex items-center justify-center transition-[transform,background-color,border-color,box-shadow,color] duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] motion-reduce:transform-none cursor-pointer ${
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

          <div className="flex flex-col justify-center min-w-0 flex-1">
            {renaming ? (
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") setRenaming(false);
                }}
                aria-label="Rename light"
                className={`h-[30px] px-2 rounded-lg border text-[15px] font-semibold outline-none ${
                  isLight
                    ? "bg-white/90 border-black/25 text-[#141418]"
                    : "bg-black/40 border-white/25 text-white"
                }`}
              />
            ) : (
              <h2
                className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight truncate ${primaryText}`}
              >
                {light.displayName}
              </h2>
            )}
            <p className={`text-[11.5px] leading-tight mt-0.5 truncate ${mutedText}`}>
              {roomLabel} · {light.protocolLabel} · {light.isOn ? "On" : "Off"}
            </p>
          </div>
        </div>

        {/* Kebab (⋯) menu button + flyout */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            title="Device actions"
            aria-label="Device actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setMoveMenuOpen(false);
            }}
            className={`w-[32px] h-[32px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isLight
                ? "text-[#141418]/80 hover:bg-black/[0.08]"
                : "text-white/85 hover:bg-white/[0.10]"
            }`}
          >
            <Icon name="more" className="w-[18px] h-[18px]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Device actions menu"
              className={`absolute right-0 top-[calc(100%+6px)] w-[196px] rounded-xl border p-1.5 backdrop-blur-xl shadow-2xl z-40 flex flex-col gap-0.5 ${
                isLight
                  ? "bg-[#f8faff]/[0.96] border-black/[0.14]"
                  : "bg-[#151722]/[0.96] border-white/[0.16]"
              }`}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setRenameDraft(light.displayName);
                  setRenaming(true);
                }}
                className={flyoutItemClass}
              >
                <span>Rename</span>
              </button>

              <button
                type="button"
                role="menuitem"
                aria-expanded={moveMenuOpen}
                onClick={() => setMoveMenuOpen((prev) => !prev)}
                className={flyoutItemClass}
              >
                <span>Move to room</span>
                <span className={`text-[11px] ${mutedText}`}>{roomLabel}</span>
              </button>

              {moveMenuOpen && (
                <div
                  className={`mx-1 my-0.5 p-1 rounded-lg border flex flex-col gap-0.5 ${
                    isLight
                      ? "bg-black/[0.04] border-black/[0.08]"
                      : "bg-white/[0.05] border-white/[0.09]"
                  }`}
                >
                  {settings.rooms.map((r) => {
                    const isCurrent = r.toLowerCase() === roomLabel.toLowerCase();
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          onUpdateLightMeta(light.ipAddress, light.displayName, r, light.iconType);
                          setMenuOpen(false);
                          setMoveMenuOpen(false);
                        }}
                        className={`w-full px-2 py-1 rounded-md text-left text-[11.5px] font-medium flex items-center justify-between cursor-pointer ${
                          isLight
                            ? "text-[#141418] hover:bg-black/[0.08]"
                            : "text-white hover:bg-white/[0.10]"
                        }`}
                      >
                        <span>{r}</span>
                        {isCurrent && <Icon name="check" className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onPulseLight(light.ipAddress);
                  setMenuOpen(false);
                }}
                className={flyoutItemClass}
              >
                <span>Identify</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setInfoOpen((prev) => !prev);
                  setMenuOpen(false);
                }}
                className={flyoutItemClass}
              >
                <span>Device info</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLightSettings();
                }}
                className={flyoutItemClass}
              >
                <span>Icon &amp; settings…</span>
              </button>

              <div
                className={`my-0.5 h-[1px] ${
                  isLight ? "bg-black/[0.09]" : "bg-white/[0.10]"
                }`}
              />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onRemoveLight(light.ipAddress);
                }}
                className={`w-full px-3 py-1.5 rounded-lg text-left text-[12.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isLight
                    ? "text-red-700 hover:bg-red-500/10"
                    : "text-red-300 hover:bg-red-500/15"
                }`}
              >
                <span>Remove</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact Device Info Drawer (toggled from kebab flyout) */}
      {infoOpen && (
        <div
          className={`rounded-[20px] border px-[var(--space-card-x)] py-4 shrink-0 flex flex-col gap-1.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[12.5px] font-semibold ${primaryText}`}>Device Info</span>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className={`text-[11px] font-semibold cursor-pointer ${mutedText} hover:underline`}
            >
              Hide
            </button>
          </div>
          <div className={`grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px] ${mutedText}`}>
            <div>IP: <span className={`font-mono ${primaryText}`}>{light.ipAddress}</span></div>
            <div>Protocol: <span className={primaryText}>{light.protocolLabel}</span></div>
            <div>MAC: <span className={`font-mono ${primaryText}`}>{light.macAddress || "—"}</span></div>
            <div>Firmware: <span className={primaryText}>{light.firmwareVersion || "—"}</span></div>
            <div>Module: <span className={primaryText}>{light.moduleName || "—"}</span></div>
            <div>Signal: <span className={`tabular-nums ${primaryText}`}>{light.rssi} dBm</span></div>
          </div>
        </div>
      )}

      {/* Brightness Card */}
      <div className={`rounded-[20px] border px-[var(--space-card-x)] py-4 shrink-0 ${cardSurface}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Brightness</span>
          <span
            className={`text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md ${
              isLight ? "bg-black/[0.07] text-[#141418]" : "bg-white/[0.11] text-white/90"
            }`}
          >
            {light.brightness}%
          </span>
        </div>
        <Slider
          label="Brightness"
          value={light.brightness}
          min={1}
          max={100}
          step={1}
          variant="fill"
          fillColor={rgbToCss(brightnessFill, light.isOn ? 1 : 0.45)}
          disabled={!light.isOn}
          formatValue={(v) => `${v}%`}
          onChange={(val) => onBrightnessChange(light.ipAddress, val)}
        />
      </div>

      {/* Temperature Card (hidden for color-only lights) */}
      {supportsWhite && (
        <div className={`rounded-[20px] border px-[var(--space-card-x)] py-4 shrink-0 ${cardSurface}`}>
          <div className="flex items-center justify-between mb-1.5 gap-2">
            <span className={`text-[14px] font-semibold ${primaryText}`}>Temperature</span>
            <span
              style={{
                transition:
                  "opacity var(--tile-transition-duration) var(--tile-transition-easing)",
              }}
              className={`text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md motion-reduce:transition-none ${
                tempInactive
                  ? `${mutedText} opacity-75`
                  : isLight
                    ? "bg-black/[0.07] text-[#141418]"
                    : "bg-white/[0.11] text-white/90"
              }`}
            >
              {tempInactive ? "Not in use" : `${light.colorTemperature}K`}
            </span>
          </div>
          <Slider
            label="Color Temperature"
            value={light.colorTemperature}
            min={2000}
            max={6500}
            step={50}
            variant="gradient"
            inactive={tempInactive}
            formatValue={(v) => `${v}K`}
            onInteractStart={() => setTempActivating(true)}
            onChange={(val) => onTemperatureChange(light.ipAddress, val)}
          />
          <div
            style={{
              opacity: tempInactive ? 0.55 : 1,
              transition:
                "opacity var(--tile-transition-duration) var(--tile-transition-easing)",
            }}
            className="mt-1 flex items-center justify-between text-[11px] font-medium motion-reduce:transition-none"
          >
            <span className={mutedText}>2000K · Warm</span>
            <span className={mutedText}>6500K · Daylight</span>
          </div>
        </div>
      )}

      {/* Presets Card + Color Wheel Picker */}
      <div
        className={`relative rounded-[20px] border px-[var(--space-card-x)] py-4 shrink-0 flex flex-col gap-3 ${cardSurface}`}
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Presets</span>
          <span className={`text-[11.5px] font-semibold ${mutedText}`}>
            {presetHeaderState}
          </span>
        </div>

        {/* Whites (hidden for color-only lights) */}
        {supportsWhite && (
          <div className="flex flex-col gap-1.5">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
              Whites
            </span>
            <div className="flex flex-wrap gap-3 items-start">
              {WHITE_PRESETS.map((preset) => {
                const isActive = matchedWhite?.kelvin === preset.kelvin;
                return (
                  <div key={preset.name} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      title={preset.name}
                      aria-label={preset.name}
                      aria-pressed={isActive}
                      onClick={() => onTemperatureChange(light.ipAddress, preset.kelvin)}
                      style={{
                        width: "var(--swatch-size)",
                        height: "var(--swatch-size)",
                        borderRadius: "var(--swatch-radius)",
                        backgroundColor: rgbToCss(preset.rgb, 1),
                      }}
                      className={`relative shrink-0 transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] active:duration-[var(--dur-fast)] motion-reduce:transform-none cursor-pointer shadow-xs ${
                        isActive
                          ? `ring-2 ring-[var(--accent-color)] ring-offset-2 ${ringOffsetClass}`
                          : isLight
                            ? "border border-black/15"
                            : "border border-white/15"
                      }`}
                    />
                    <span className={`text-[10.5px] font-medium tabular-nums ${mutedText}`}>
                      {preset.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Colors & Saved (hidden for white-only lights) */}
        {supportsColor && (
          <>
            <div className="flex flex-col gap-1.5">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                Colors
              </span>
              <div className="flex flex-wrap gap-2.5 items-center">
                {FIXED_PRESETS.map((preset) => {
                  const hex = rgbToHex(preset.rgb);
                  const isActive = matchedFixed?.name === preset.name;
                  const tooltipLabel = `${preset.name} ${hex}`;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      title={tooltipLabel}
                      aria-label={tooltipLabel}
                      aria-pressed={isActive}
                      onClick={() => onRgbChange(light.ipAddress, preset.rgb)}
                      style={{
                        width: "var(--swatch-size)",
                        height: "var(--swatch-size)",
                        borderRadius: "var(--swatch-radius)",
                        backgroundColor: rgbToCss(preset.rgb, 1),
                      }}
                      className={`relative shrink-0 transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] active:duration-[var(--dur-fast)] motion-reduce:transform-none cursor-pointer shadow-xs ${
                        isActive
                          ? `ring-2 ring-[var(--accent-color)] ring-offset-2 ${ringOffsetClass}`
                          : isLight
                            ? "border border-black/15"
                            : "border border-white/15"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Saved (user-created presets only) */}
            <div className="flex flex-col gap-1.5">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                Saved
              </span>
              <div className="flex flex-wrap gap-2.5 items-center">
                {savedPresets.map((rgb) => {
                  const hex = rgbToHex(rgb);
                  const isActive = matchedSaved !== undefined && rgbEqual(matchedSaved, rgb);
                  const tooltipLabel = `Saved ${hex}`;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={`${tooltipLabel} (Right-click or hold to remove)`}
                      aria-label={tooltipLabel}
                      aria-pressed={isActive}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onRemovePreset(rgb);
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        longPressTriggeredRef.current = false;
                        clearLongPress();
                        longPressTimerRef.current = window.setTimeout(() => {
                          longPressTriggeredRef.current = true;
                          onRemovePreset(rgb);
                        }, 480);
                      }}
                      onPointerUp={() => clearLongPress()}
                      onPointerLeave={() => clearLongPress()}
                      onPointerCancel={() => clearLongPress()}
                      onClick={() => {
                        if (longPressTriggeredRef.current) {
                          longPressTriggeredRef.current = false;
                          return;
                        }
                        onRgbChange(light.ipAddress, rgb);
                      }}
                      style={{
                        width: "var(--swatch-size)",
                        height: "var(--swatch-size)",
                        borderRadius: "var(--swatch-radius)",
                        backgroundColor: rgbToCss(rgb, 1),
                      }}
                      className={`relative shrink-0 transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] active:duration-[var(--dur-fast)] motion-reduce:transform-none cursor-pointer shadow-xs ${
                        isActive
                          ? `ring-2 ring-[var(--accent-color)] ring-offset-2 ${ringOffsetClass}`
                          : isLight
                            ? "border border-black/15"
                            : "border border-white/15"
                      }`}
                    />
                  );
                })}

                {/* Rainbow '+' swatch */}
                <button
                  type="button"
                  title="Add custom preset"
                  aria-label="Add custom preset"
                  onClick={() => setPickerOpen((prev) => !prev)}
                  style={{
                    width: "var(--swatch-size)",
                    height: "var(--swatch-size)",
                    borderRadius: "var(--swatch-radius)",
                    background:
                      "conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)",
                  }}
                  className={`relative shrink-0 border-2 border-white/40 flex items-center justify-center transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] active:duration-[var(--dur-fast)] motion-reduce:transform-none cursor-pointer shadow-xs ${
                    pickerOpen
                      ? `ring-2 ring-[var(--accent-color)] ring-offset-2 ${ringOffsetClass}`
                      : ""
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-black/45 border border-white/80 text-white flex items-center justify-center backdrop-blur-xs">
                    <Icon name="plus" className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* Color Wheel Picker Popover */}
        {supportsColor && pickerOpen && (
          <div className="absolute left-0 right-0 bottom-0 z-30">
            <ColorPopover
              color={light.activeColor}
              accentColor={settings.accentColor}
              isLight={isLight}
              mode="wheel"
              confirmLabel="Save"
              onChange={(rgb) => onRgbChange(light.ipAddress, rgb)}
              onConfirm={(rgb) => onSavePreset(rgb)}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
};
