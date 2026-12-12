import React, { useEffect, useRef, useState } from "react";
import { contrastInk, isLightTheme, rgbEqual, rgbToCss, rgbToHex } from "../lib/color";
import type { Rgb, SettingsDto, SettingsPatch, ThemeMode } from "../types";
import { ColorPopover } from "./ColorPopover";
import { Slider } from "./Slider";

interface SettingsPaneProps {
  settings: SettingsDto;
  onUpdateSettings: (patch: SettingsPatch) => void;
  onAddRoom: (name: string) => void;
  onRemoveRoom: (name: string) => void;
}

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: "Dark", label: "Dark" },
  { mode: "Light", label: "Light" },
  { mode: "System", label: "System" },
];

const ACCENT_PALETTE: { name: string; rgb: Rgb }[] = [
  { name: "Warm Gold", rgb: { r: 253, g: 253, b: 131 } },
  { name: "Amber", rgb: { r: 255, g: 159, b: 67 } },
  { name: "Coral", rgb: { r: 255, g: 94, b: 91 } },
  { name: "Violet", rgb: { r: 139, g: 92, b: 246 } },
  { name: "Sky", rgb: { r: 56, g: 189, b: 248 } },
  { name: "Mint", rgb: { r: 52, g: 211, b: 153 } },
];

export const SettingsPane: React.FC<SettingsPaneProps> = ({
  settings,
  onUpdateSettings,
  onAddRoom,
  onRemoveRoom,
}) => {
  const [roomInput, setRoomInput] = useState("");
  const [accentPickerOpen, setAccentPickerOpen] = useState(false);
  const [pendingDeleteRoom, setPendingDeleteRoom] = useState<string | null>(null);
  const [undoRoom, setUndoRoom] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const isLight = isLightTheme(settings.themeMode);
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/80" : "text-white/82";
  const cardSurface = isLight
    ? "bg-white/[0.76] border-black/[0.09] shadow-xs"
    : "bg-white/[0.075] border-white/[0.11]";

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const confirmRemoveRoom = (room: string) => {
    onRemoveRoom(room);
    setPendingDeleteRoom(null);
    setUndoRoom(room);
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoRoom(null);
    }, 6000);
  };

  const handleUndoRemoveRoom = () => {
    if (!undoRoom) return;
    onAddRoom(undoRoom);
    setUndoRoom(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const accentHex = rgbToHex(settings.accentColor);
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);
  const opacityPct = Math.round(settings.windowOpacity * 100);
  const isCustomAccent = !ACCENT_PALETTE.some((s) => rgbEqual(s.rgb, settings.accentColor));

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomInput.trim();
    if (!trimmed) return;
    onAddRoom(trimmed);
    setRoomInput("");
  };

  return (
    <div className="relative h-full flex flex-col p-1">
      <h2
        className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight mb-2.5 ${primaryText}`}
      >
        Settings
      </h2>

      <div className="flex-1 min-h-0 overflow-y-auto limelight-scroll pr-1 flex flex-col gap-2.5 pb-1">
        {/* Appearance Card */}
        <div className={`relative rounded-2xl border px-3.5 py-3 flex flex-col gap-3 ${cardSurface}`}>
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Appearance</h3>

          {/* Light & Dark Mode */}
          <div className="flex items-center justify-between gap-3">
            <span className={`text-[13px] font-medium ${primaryText}`}>Mode</span>
            <div
              className={`p-0.5 rounded-xl border flex items-center gap-0.5 ${
                isLight
                  ? "bg-black/[0.06] border-black/[0.09]"
                  : "bg-white/[0.06] border-white/[0.10]"
              }`}
            >
              {THEME_OPTIONS.map((opt) => {
                const active = settings.themeMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onUpdateSettings({ themeMode: opt.mode })}
                    style={
                      active
                        ? { backgroundColor: accentCss, color: accentInk }
                        : undefined
                    }
                    className={`h-[26px] px-3 rounded-[9px] text-[12px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "shadow-xs"
                        : isLight
                          ? "text-[#141418]/80 hover:text-[#141418]"
                          : "text-white/82 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Transparency Toggle */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className={`text-[13px] font-medium ${primaryText}`}>Transparency</div>
              <div className={`text-[11px] ${mutedText}`}>
                Enable blurred Acrylic glass backdrop
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.transparencyEnabled}
              aria-label="Transparency"
              onClick={() =>
                onUpdateSettings({ transparencyEnabled: !settings.transparencyEnabled })
              }
              style={settings.transparencyEnabled ? { backgroundColor: accentCss } : undefined}
              className={`relative w-[38px] h-[21px] shrink-0 rounded-full transition-colors duration-200 cursor-pointer ${
                settings.transparencyEnabled
                  ? ""
                  : isLight
                    ? "bg-black/[0.18]"
                    : "bg-white/[0.20]"
              }`}
            >
              <span
                className={`absolute top-[2px] left-[2px] w-[17px] h-[17px] rounded-full bg-white shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  settings.transparencyEnabled ? "translate-x-[17px]" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Opacity Slider (Slidebar-style) */}
          <div
            className={`flex flex-col gap-1.5 transition-opacity ${
              settings.transparencyEnabled ? "" : "opacity-45 pointer-events-none"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[13px] font-medium ${primaryText}`}>Opacity</span>
              <span
                className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                  isLight
                    ? "bg-black/[0.06] border-black/10 text-[#141418]"
                    : "bg-white/[0.08] border-white/15 text-white"
                }`}
              >
                {opacityPct}%
              </span>
            </div>
            <Slider
              label="Window Opacity"
              value={opacityPct}
              min={0}
              max={90}
              step={1}
              variant="fill"
              fillColor={accentCss}
              disabled={!settings.transparencyEnabled}
              formatValue={(v) => `${v}%`}
              onChange={(pct) => onUpdateSettings({ windowOpacity: pct / 100 })}
            />
          </div>

          {/* Accent Color Selector */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className={`text-[13px] font-medium ${primaryText}`}>Accent Color</span>
              <span
                className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                  isLight
                    ? "bg-black/[0.06] border-black/10 text-[#141418]"
                    : "bg-white/[0.08] border-white/15 text-white"
                }`}
              >
                {accentHex}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-2 items-center">
              {ACCENT_PALETTE.map((swatch) => {
                const active = rgbEqual(settings.accentColor, swatch.rgb);
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    title={swatch.name}
                    aria-label={swatch.name}
                    onClick={() => onUpdateSettings({ accentColor: swatch.rgb })}
                    style={{ backgroundColor: rgbToCss(swatch.rgb, 1) }}
                    className={`w-full aspect-square max-w-[30px] rounded-[10px] transition-transform hover:-translate-y-0.5 hover:scale-105 cursor-pointer border ${
                      active
                        ? isLight
                          ? "ring-2 ring-[#141418] ring-offset-2 ring-offset-white/80 border-black/20"
                          : "ring-2 ring-white ring-offset-2 ring-offset-[#141418] border-white/30"
                        : isLight
                          ? "border-black/15"
                          : "border-white/20"
                    }`}
                  />
                );
              })}

              <button
                type="button"
                title="Custom accent color"
                aria-label="Custom accent color"
                onClick={() => setAccentPickerOpen((prev) => !prev)}
                style={{
                  background:
                    "conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)",
                }}
                className={`w-full aspect-square max-w-[30px] rounded-[10px] border border-white/40 flex items-center justify-center transition-transform hover:-translate-y-0.5 hover:scale-105 cursor-pointer ${
                  isCustomAccent || accentPickerOpen
                    ? isLight
                      ? "ring-2 ring-[#141418] ring-offset-2 ring-offset-white/80"
                      : "ring-2 ring-white ring-offset-2 ring-offset-[#141418]"
                    : ""
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-black/35 border-2 border-white pointer-events-none" />
              </button>
            </div>
          </div>

          {accentPickerOpen && (
            <ColorPopover
              color={settings.accentColor}
              accentColor={settings.accentColor}
              isLight={isLight}
              onChange={(rgb) => onUpdateSettings({ accentColor: rgb })}
              onClose={() => setAccentPickerOpen(false)}
            />
          )}

          {/* Tint Window with Accent */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className={`text-[13px] font-medium ${primaryText}`}>
                Tint Window with Accent
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                Theme window glass surface with the selected accent color
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.accentTintEnabled}
              aria-label="Tint Window with Accent"
              onClick={() =>
                onUpdateSettings({ accentTintEnabled: !settings.accentTintEnabled })
              }
              style={settings.accentTintEnabled ? { backgroundColor: accentCss } : undefined}
              className={`relative w-[38px] h-[21px] shrink-0 rounded-full transition-colors duration-200 cursor-pointer ${
                settings.accentTintEnabled
                  ? ""
                  : isLight
                    ? "bg-black/[0.18]"
                    : "bg-white/[0.20]"
              }`}
            >
              <span
                className={`absolute top-[2px] left-[2px] w-[17px] h-[17px] rounded-full bg-white shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  settings.accentTintEnabled ? "translate-x-[17px]" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* Rooms Management Card */}
        <div className={`rounded-2xl border px-3.5 py-3 flex flex-col gap-2.5 ${cardSurface}`}>
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Rooms</h3>

          <form onSubmit={handleAddRoom} className="flex items-center gap-2">
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="New room name (e.g. Studio)"
              className={`flex-1 h-[30px] px-2.5 rounded-xl border text-[12.5px] outline-none transition-colors ${
                isLight
                  ? "bg-white/80 border-black/15 text-[#141418] placeholder:text-black/40 focus:border-black/40"
                  : "bg-black/25 border-white/15 text-white placeholder:text-white/40 focus:border-white/40"
              }`}
            />
            <button
              type="submit"
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="h-[30px] px-3.5 rounded-xl text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer shrink-0"
            >
              Add
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {settings.rooms.map((room) => (
              <div
                key={room}
                className={`h-[28px] pl-2.5 pr-1.5 rounded-lg border inline-flex items-center gap-1.5 text-[12px] font-medium ${
                  isLight
                    ? "bg-black/[0.06] border-black/[0.10] text-[#141418]"
                    : "bg-white/[0.08] border-white/[0.12] text-white"
                }`}
              >
                <span className="leading-none">{room}</span>
                {settings.rooms.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${room}`}
                    title={`Remove ${room}`}
                    onClick={() => setPendingDeleteRoom(room)}
                    className={`w-4 h-4 rounded flex items-center justify-center transition-colors cursor-pointer ${
                      isLight
                        ? "hover:bg-black/[0.12] text-[#141418]/75"
                        : "hover:bg-white/[0.18] text-white/80"
                    }`}
                  >
                    <svg width="9" height="9" viewBox="0 0 10 10" className="block">
                      <line x1="1.5" y1="1.5" x2="8.5" y2="8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      <line x1="8.5" y1="1.5" x2="1.5" y2="8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </button>
                )}
              </div>
            ))}
          </div>

          {pendingDeleteRoom && (
            <div
              role="alertdialog"
              aria-label={`Confirm deleting ${pendingDeleteRoom}`}
              className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-[12px] ${
                isLight
                  ? "bg-black/[0.05] border-black/[0.12] text-[#141418]"
                  : "bg-white/[0.06] border-white/[0.14] text-white"
              }`}
            >
              <span className="min-w-0 truncate">
                Delete <strong>{pendingDeleteRoom}</strong>?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingDeleteRoom(null)}
                  className={`h-[26px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer ${
                    isLight
                      ? "bg-black/[0.08] hover:bg-black/[0.14] text-[#141418]"
                      : "bg-white/[0.12] hover:bg-white/[0.20] text-white"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => confirmRemoveRoom(pendingDeleteRoom)}
                  className="h-[26px] px-2.5 rounded-lg text-[11.5px] font-semibold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {undoRoom && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-16 right-5 z-40 rounded-xl border px-3 py-2 backdrop-blur-xl shadow-xl flex items-center gap-3 text-[12.5px] font-medium ${
            isLight
              ? "bg-[#f8faff]/[0.95] border-black/[0.14] text-[#141418]"
              : "bg-[#151722]/[0.95] border-white/[0.16] text-white"
          }`}
        >
          <span>Removed &ldquo;{undoRoom}&rdquo;</span>
          <button
            type="button"
            onClick={handleUndoRemoveRoom}
            style={{ backgroundColor: accentCss, color: accentInk }}
            className="h-[24px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer hover:opacity-90"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
};
