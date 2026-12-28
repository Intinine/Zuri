import React, { useEffect, useRef, useState } from "react";
import {
  getLightCapabilities,
  rgbEqual,
  rgbToCss,
  rgbToHex,
} from "../lib/color";
import type { LightDto, Rgb, SceneDto, SettingsDto } from "../types";
import { ColorPopover } from "./ColorPopover";
import { DeviceDetailHeader } from "./DeviceDetailHeader";
import { Icon } from "./Icons";
import { Slider } from "./Slider";

interface LightDetailPaneProps {
  light: LightDto;
  settings: SettingsDto;
  scenes: SceneDto[];
  onTogglePower: (ip: string, isOn: boolean) => void;
  onBrightnessChange: (ip: string, brightness: number) => void;
  onTemperatureChange: (ip: string, kelvin: number) => void;
  onRgbChange: (ip: string, rgb: Rgb) => void;
  onSceneChange: (ip: string, sceneId: number) => void;
  onSavePreset: (rgb: Rgb) => void;
  onRemovePreset: (rgb: Rgb) => void;
  onUpdateLightMeta: (ip: string, customName: string, room: string, iconType: string) => void;
  onPulseLight: (ip: string) => void;
  onRemoveLight: (ip: string) => void;
  onOpenLightSettings: () => void;
}

type UniversalScene = {
  id: string;
  name: string;
  description: string;
  brightness: number;
  swatch: string;
} & ({ kind: "temp"; kelvin: number } | { kind: "rgb"; rgb: Rgb });

/** Vendor-independent presets that work on every light using standard brightness/temp/RGB commands. */
const UNIVERSAL_SCENES: UniversalScene[] = [
  {
    id: "cozy",
    name: "Cozy",
    description: "Warm 2400K · 55%",
    kind: "temp",
    kelvin: 2400,
    brightness: 55,
    swatch: "linear-gradient(135deg, #ff9d42, #ffd28d)",
  },
  {
    id: "energize",
    name: "Energize",
    description: "Crisp 6500K · 100%",
    kind: "temp",
    kelvin: 6500,
    brightness: 100,
    swatch: "linear-gradient(135deg, #cfe3ff, #ffffff)",
  },
  {
    id: "focus",
    name: "Focus",
    description: "Daylight 4500K · 90%",
    kind: "temp",
    kelvin: 4500,
    brightness: 90,
    swatch: "linear-gradient(135deg, #ffe8c8, #e4f0ff)",
  },
  {
    id: "sunset",
    name: "Sunset",
    description: "Coral glow · 70%",
    kind: "rgb",
    rgb: { r: 255, g: 104, b: 64 },
    brightness: 70,
    swatch: "linear-gradient(135deg, #ff4b5c, #ffb347)",
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Deep cyan · 65%",
    kind: "rgb",
    rgb: { r: 24, g: 148, b: 224 },
    brightness: 65,
    swatch: "linear-gradient(135deg, #0072ff, #00c6ff)",
  },
  {
    id: "forest",
    name: "Forest",
    description: "Emerald calm · 60%",
    kind: "rgb",
    rgb: { r: 52, g: 168, b: 96 },
    brightness: 60,
    swatch: "linear-gradient(135deg, #1b5e20, #66bb6a)",
  },
  {
    id: "romance",
    name: "Romance",
    description: "Soft rose · 45%",
    kind: "rgb",
    rgb: { r: 235, g: 64, b: 128 },
    brightness: 45,
    swatch: "linear-gradient(135deg, #d81b60, #f48fb1)",
  },
  {
    id: "nightlight",
    name: "Nightlight",
    description: "Ultra dim amber · 10%",
    kind: "temp",
    kelvin: 2000,
    brightness: 10,
    swatch: "linear-gradient(135deg, #3a2314, #c9722a)",
  },
];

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
  scenes,
  onTogglePower,
  onBrightnessChange,
  onTemperatureChange,
  onRgbChange,
  onSceneChange,
  onSavePreset,
  onRemovePreset,
  onUpdateLightMeta,
  onPulseLight,
  onRemoveLight,
  onOpenLightSettings,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [presetsTab, setPresetsTab] = useState<"colors" | "scenes">(() =>
    light.currentMode === "Scene" ? "scenes" : "colors"
  );
  const [sceneCategory, setSceneCategory] = useState<string>("All");
  const [tempActivating, setTempActivating] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const cardSurface = "surface";
  const primaryText = "text-ink";
  const mutedText = "text-ink/80";

  useEffect(() => {
    setTempActivating(false);
    setSceneCategory("All");
    setPresetsTab(light.currentMode === "Scene" ? "scenes" : "colors");
  }, [light.ipAddress]);

  useEffect(() => {
    if (light.currentMode !== "Color") {
      setTempActivating(false);
    }
  }, [light.currentMode]);

  const roomLabel = light.room.trim() || "Default";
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

  const isWiz = light.protocol.toLowerCase().includes("wiz");
  const activeWizScene =
    light.currentMode === "Scene"
      ? scenes.find((s) => s.id === light.currentSceneId)
      : undefined;

  const sceneCategories = ["All", ...Array.from(new Set(scenes.map((s) => s.category)))];
  const filteredWizScenes =
    sceneCategory === "All" ? scenes : scenes.filter((s) => s.category === sceneCategory);
  const availableUniversalScenes = UNIVERSAL_SCENES.filter((s) =>
    s.kind === "rgb" ? supportsColor : supportsWhite
  );

  const applyUniversalScene = (scene: UniversalScene) => {
    if (!light.isOn) onTogglePower(light.ipAddress, true);
    onBrightnessChange(light.ipAddress, scene.brightness);
    if (scene.kind === "temp") {
      onTemperatureChange(light.ipAddress, scene.kelvin);
    } else {
      onRgbChange(light.ipAddress, scene.rgb);
    }
  };

  const presetHeaderState =
    light.currentMode === "Scene"
      ? activeWizScene
        ? activeWizScene.name
        : "Scene"
      : matchedWhite
        ? matchedWhite.name
        : matchedFixed
          ? matchedFixed.name
          : matchedSaved
            ? `Saved ${rgbToHex(matchedSaved)}`
            : isColorMode
              ? "Custom Color"
              : `Custom ${light.colorTemperature}K`;

  const ringOffsetClass = "ring-offset-halo";

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div className="relative h-full flex flex-col gap-[var(--space-stack)] overflow-y-auto zuri-scroll p-1 pr-1.5">
      <DeviceDetailHeader
        deviceKey={`light:${light.ipAddress}`}
        displayName={light.displayName}
        room={roomLabel}
        subtitle={`${light.protocolLabel} · ${light.isOn ? "On" : "Off"}`}
        settings={settings}
        infoItems={[
          { label: "IP", value: light.ipAddress, mono: true },
          { label: "Protocol", value: light.protocolLabel },
          { label: "MAC", value: light.macAddress, mono: true },
          { label: "Firmware", value: light.firmwareVersion },
          { label: "Module", value: light.moduleName },
          { label: "Signal", value: `${light.rssi} dBm` },
        ]}
        leftSlot={
          <button
            type="button"
            aria-label={light.isOn ? "Turn off" : "Turn on"}
            onClick={() => onTogglePower(light.ipAddress, !light.isOn)}
            style={{
              boxShadow: light.isOn
                ? `0 0 0 5px ${rgbToCss(light.activeColor, 0.25)}`
                : "none",
            }}
            className={`relative w-[44px] h-[44px] shrink-0 rounded-knob border flex items-center justify-center transition-[transform,background-color,border-color,box-shadow,color] duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] motion-reduce:transform-none cursor-pointer ${
              light.isOn
                ? "bg-ink text-on-ink border-ink/20"
                : "bg-wash text-ink border-ink/15"
            }`}
          >
            <Icon name="power" className="w-[20px] h-[20px]" />
          </button>
        }
        onRename={(nextName) =>
          onUpdateLightMeta(light.ipAddress, nextName, roomLabel, light.iconType)
        }
        onMoveRoom={(nextRoom) =>
          onUpdateLightMeta(light.ipAddress, light.displayName, nextRoom, light.iconType)
        }
        onIdentify={() => onPulseLight(light.ipAddress)}
        onOpenSettings={onOpenLightSettings}
        onRemove={() => onRemoveLight(light.ipAddress)}
      />

      {/* Brightness Card */}
      <div className={`rounded-card border px-[var(--space-card-x)] py-4 shrink-0 ${cardSurface}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-[14px] font-semibold ${primaryText}`}>Brightness</span>
          <span
            className="text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-wash text-ink"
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
        <div className={`rounded-card border px-[var(--space-card-x)] py-4 shrink-0 ${cardSurface}`}>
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
                  : "bg-wash text-ink"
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

      {/* Presets & Scenes Card + Color Wheel Picker */}
      <div
        className={`relative rounded-card border px-[var(--space-card-x)] py-4 shrink-0 flex flex-col gap-3 ${cardSurface}`}
      >
        <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div
            role="tablist"
            aria-label="Color and scene presets"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-control bg-wash"
          >
            <button
              type="button"
              role="tab"
              aria-selected={presetsTab === "colors"}
              onClick={() => setPresetsTab("colors")}
              style={
                presetsTab === "colors"
                  ? { backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }
                  : undefined
              }
              className={`press h-[26px] px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                presetsTab === "colors" ? "" : `${mutedText} hover:text-ink`
              }`}
            >
              Colors
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={presetsTab === "scenes"}
              onClick={() => {
                setPresetsTab("scenes");
                setPickerOpen(false);
              }}
              style={
                presetsTab === "scenes"
                  ? { backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }
                  : undefined
              }
              className={`press h-[26px] px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                presetsTab === "scenes" ? "" : `${mutedText} hover:text-ink`
              }`}
            >
              <Icon name="sparkles" className="w-[12px] h-[12px]" />
              Scenes
            </button>
          </div>
          <span className={`text-[11.5px] font-semibold ${mutedText}`}>
            {presetHeaderState}
          </span>
        </div>

        {presetsTab === "colors" ? (
          <>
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
                              : "border border-ink/15"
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
                              : "border border-ink/15"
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
                              : "border border-ink/15"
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
                  mode="wheel"
                  confirmLabel="Save"
                  onChange={(rgb) => onRgbChange(light.ipAddress, rgb)}
                  onConfirm={(rgb) => onSavePreset(rgb)}
                  onClose={() => setPickerOpen(false)}
                />
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Vendor-independent scenes */}
            <div className="flex flex-col gap-1.5">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                Universal
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {availableUniversalScenes.map((scene) => {
                  const isActive =
                    light.currentMode !== "Scene" &&
                    Math.abs(light.brightness - scene.brightness) <= 2 &&
                    (scene.kind === "temp"
                      ? isWhiteMode && Math.abs(light.colorTemperature - scene.kelvin) <= 50
                      : isColorMode && rgbEqual(light.color, scene.rgb));
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => applyUniversalScene(scene)}
                      style={
                        isActive
                          ? { borderColor: "var(--accent-color)" }
                          : undefined
                      }
                      className={`press px-2.5 py-2 rounded-control border flex items-center gap-2 text-left cursor-pointer transition-colors ${
                        isActive
                          ? "bg-wash-strong"
                          : "bg-wash/60 hover:bg-wash border-hairline"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{ background: scene.swatch }}
                        className="w-6 h-6 rounded-full shrink-0 border border-white/25 shadow-xs"
                      />
                      <div className="min-w-0">
                        <div className={`text-[12px] font-semibold truncate ${primaryText}`}>
                          {scene.name}
                        </div>
                        <div className={`text-[10px] truncate ${mutedText}`}>
                          {scene.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vendor-specific native WiZ scenes */}
            {isWiz && scenes.length > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                    WiZ scenes
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {sceneCategories.map((cat) => {
                      const active = sceneCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSceneCategory(cat)}
                          style={
                            active
                              ? { backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }
                              : undefined
                          }
                          className={`press h-[22px] px-2 rounded-full text-[10.5px] font-semibold cursor-pointer ${
                            active ? "" : "bg-wash text-ink/75 hover:text-ink"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[210px] overflow-y-auto zuri-scroll pr-0.5">
                  {filteredWizScenes.map((scene) => {
                    const isActive =
                      light.currentMode === "Scene" && light.currentSceneId === scene.id;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onSceneChange(light.ipAddress, scene.id)}
                        style={
                          isActive
                            ? { borderColor: "var(--accent-color)" }
                            : undefined
                        }
                        className={`press px-2.5 py-2 rounded-control border flex items-center gap-2 text-left cursor-pointer transition-colors ${
                          isActive
                            ? "bg-wash-strong"
                            : "bg-wash/50 hover:bg-wash border-hairline"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: rgbToCss(scene.color, 1) }}
                          className="w-4 h-4 rounded-full shrink-0 border border-white/25 shadow-xs"
                        />
                        <span className={`text-[12px] font-medium truncate ${primaryText}`}>
                          {scene.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className={`text-[11.5px] leading-snug ${mutedText}`}>
                Universal scenes work across every light brand. Native firmware scenes are shown
                automatically for lights that support them (such as WiZ).
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
