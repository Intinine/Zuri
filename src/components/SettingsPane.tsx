import React, { useEffect, useRef, useState } from "react";
import { rgbEqual, rgbToCss, rgbToHex } from "../lib/color";
import type { Rgb, SettingsDto, SettingsPatch, ThemeMode, UpdateStateDto } from "../types";
import { THEMES } from "../lib/theme";
import { ColorPopover } from "./ColorPopover";
import { PageHeader } from "./PageHeader";
import { Slider } from "./Slider";
import { Switch } from "./Switch";

interface SettingsPaneProps {
  settings: SettingsDto;
  /** Demo was forced with --demo on the command line, so the switch is fixed on. */
  demoLocked: boolean;
  showBrand?: boolean;
  updateState: UpdateStateDto | null;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
  onUpdateSettings: (patch: SettingsPatch) => void;
  onAddRoom: (name: string) => void;
  onRemoveRoom: (name: string) => void;
}

const MODE_OPTIONS: { mode: ThemeMode; label: string }[] = [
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
  demoLocked,
  showBrand = true,
  updateState,
  onCheckForUpdates,
  onInstallUpdate,
  onUpdateSettings,
  onAddRoom,
  onRemoveRoom,
}) => {
  const [roomInput, setRoomInput] = useState("");
  const [accentPickerOpen, setAccentPickerOpen] = useState(false);
  const [pendingDeleteRoom, setPendingDeleteRoom] = useState<string | null>(null);
  const [undoRoom, setUndoRoom] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const primaryText = "text-ink";
  const mutedText = "text-ink/80";
  const cardSurface = "surface";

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
  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";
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
      <PageHeader theme={settings.theme} title="Settings" showBrand={showBrand} />

      <div className="flex-1 min-h-0 overflow-y-auto zuri-scroll pr-1.5 flex flex-col gap-[var(--space-stack)] pb-[var(--dock-clearance)]">
        {/* Appearance Card */}
        <div className={`animate-rise relative rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-4 ${cardSurface}`}>
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Appearance</h3>

          <div role="group" aria-label="Theme" className="grid grid-cols-4 gap-2.5">
            {THEMES.map(({ id }) => (
              <button
                key={id}
                type="button"
                aria-pressed={settings.theme === id}
                onClick={() => onUpdateSettings({ theme: id })}
                className="theme-card press"
              >
                <span aria-hidden="true" className="theme-swatch" data-preview={id.toLowerCase()}>
                  <span>Aa</span>
                  <i />
                </span>
                <span className="text-[12px] font-semibold text-ink">{id}</span>
              </button>
            ))}
          </div>
          <p className={`text-[11.5px] -mt-1.5 ${mutedText}`}>
            {THEMES.find((t) => t.id === settings.theme)?.blurb}
          </p>

          {/* Two-pane Layout Toggle */}
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-hairline">
            <div className="min-w-0">
              <div className={`text-[13px] font-medium ${primaryText}`}>Two-pane layout</div>
              <div className={`text-[11px] ${mutedText}`}>
                Keep devices on the left and open controls, automations, or settings on the right
              </div>
            </div>
            <Switch
              checked={settings.twoPaneLayout}
              label="Two-pane layout"
              accentCss={accentCss}
              onChange={(next) => onUpdateSettings({ twoPaneLayout: next })}
            />
          </div>

          {settings.theme === "Glass" && (
            <>
              {/* Light & Dark Mode */}
              <div className="flex items-center justify-between gap-3">
                <span className={`text-[13px] font-medium ${primaryText}`}>Mode</span>
                <div
                  className="p-0.5 rounded-xl border flex items-center gap-0.5 bg-ink/6 border-hairline"
                >
                  {MODE_OPTIONS.map((opt) => {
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
                        className={`press h-[28px] px-3.5 rounded-control text-[12px] font-semibold cursor-pointer ${
                          active
                            ? "shadow-xs"
                            : "text-ink/80 hover:text-ink"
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
                <Switch
                  checked={settings.transparencyEnabled}
                  label="Transparency"
                  accentCss={accentCss}
                  onChange={(next) => onUpdateSettings({ transparencyEnabled: next })}
                />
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
                    className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-wash border-hairline text-ink"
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
                    className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-wash border-hairline text-ink"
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
                        className={`w-full aspect-square max-w-[30px] rounded-control transition-transform hover:-translate-y-0.5 hover:scale-105 cursor-pointer border ${
                          active
                            ? "ring-2 ring-ink ring-offset-2 ring-offset-halo border-ink/20"
                            : "border-ink/15"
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
                    className={`w-full aspect-square max-w-[30px] rounded-control border border-white/40 flex items-center justify-center transition-transform hover:-translate-y-0.5 hover:scale-105 cursor-pointer ${
                      isCustomAccent || accentPickerOpen
                        ? "ring-2 ring-ink ring-offset-2 ring-offset-halo"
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
                <Switch
                  checked={settings.accentTintEnabled}
                  label="Tint Window with Accent"
                  accentCss={accentCss}
                  onChange={(next) => onUpdateSettings({ accentTintEnabled: next })}
                />
              </div>
            </>
          )}
        </div>

        {/* Rooms Management Card */}
        <div
          style={{ "--i": 1 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-3.5 ${cardSurface}`}
        >
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Rooms</h3>

          <form onSubmit={handleAddRoom} className="flex items-center gap-2">
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="New room name (e.g. Studio)"
              className="flex-1 h-[30px] px-2.5 rounded-xl border text-[12.5px] outline-none transition-colors field"
            />
            <button
              type="submit"
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="h-[30px] px-3.5 rounded-xl text-[12px] font-semibold press hover:opacity-90 cursor-pointer shrink-0"
            >
              Add
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {settings.rooms.map((room) => (
              <div
                key={room}
                className="h-[28px] pl-2.5 pr-1.5 rounded-lg border inline-flex items-center gap-1.5 text-[12px] font-medium bg-ink/7 border-hairline text-ink"
              >
                <span className="leading-none">{room}</span>
                {settings.rooms.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${room}`}
                    title={`Remove ${room}`}
                    onClick={() => setPendingDeleteRoom(room)}
                    className="w-4 h-4 rounded flex items-center justify-center transition-colors cursor-pointer hover:bg-wash-strong text-ink/75"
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
              className="rounded-pop border px-3 py-2 flex items-center justify-between gap-2 text-[12px] bg-ink/5 border-line text-ink"
            >
              <span className="min-w-0 truncate">
                Delete <strong>{pendingDeleteRoom}</strong>?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingDeleteRoom(null)}
                  className="h-[26px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer btn-quiet"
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

        {/* Background Card */}
        <div
          style={{ "--i": 2 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-4 ${cardSurface}`}
        >
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Background</h3>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className={`text-[13px] font-medium ${primaryText}`}>Keep running in the tray</div>
              <p className={`text-[11.5px] mt-1 leading-snug ${mutedText}`}>
                Closing the window leaves Zuri in the tray, so automations and the tray’s cast
                and light controls keep working. The window is freed while closed to save memory.
              </p>
            </div>
            <Switch
              checked={settings.minimizeToTray}
              label="Keep running in the tray"
              accentCss={accentCss}
              onChange={(next) => onUpdateSettings({ minimizeToTray: next })}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className={`text-[13px] font-medium ${primaryText}`}>Start when you sign in</div>
              <p className={`text-[11.5px] mt-1 leading-snug ${mutedText}`}>
                Zuri starts quietly in the tray, without opening its window.
              </p>
            </div>
            <Switch
              checked={settings.startWithOs}
              label="Start when you sign in"
              accentCss={accentCss}
              onChange={(next) => onUpdateSettings({ startWithOs: next })}
            />
          </div>
        </div>

        {/* Demo Mode Card */}
        <div
          style={{ "--i": 3 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex items-center justify-between gap-4 ${cardSurface}`}
        >
          <div className="min-w-0">
            <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Demo Mode</h3>
            <p className={`text-[11.5px] mt-1 leading-snug ${mutedText}`}>
              {demoLocked
                ? "Started with --demo, so sample lights stay on until you restart without it."
                : "Show sample lights instead of your own. Your devices are kept and come back when you turn this off."}
            </p>
          </div>
          <Switch
            checked={settings.demoMode || demoLocked}
            label="Demo Mode"
            accentCss={accentCss}
            disabled={demoLocked}
            onChange={(next) => onUpdateSettings({ demoMode: next })}
          />
        </div>

        {/* App & Updates Card */}
        {(() => {
          const stage = updateState?.stage ?? "idle";
          const appName = updateState?.appName ?? "Zuri";
          const version = updateState?.currentVersion ?? "2.0.0";
          const hasUpdate =
            stage === "available" || stage === "downloading" || stage === "installing";
          const isBusy =
            stage === "checking" || stage === "downloading" || stage === "installing";

          const statusText = (() => {
            switch (stage) {
              case "checking":
                return "Checking for updates…";
              case "upToDate":
                return "You’re on the latest version.";
              case "available":
                return updateState?.availableVersion
                  ? `Version ${updateState.availableVersion} is available.`
                  : "A new update is available.";
              case "downloading":
                return `Downloading update… ${updateState?.progress ?? 0}%`;
              case "installing":
                return "Installing update and restarting…";
              case "error":
                return updateState?.error ?? "Unable to check for updates.";
              case "idle":
              default:
                return "Checks automatically on launch and every 6 hours.";
            }
          })();

          return (
            <div
              style={{ "--i": 4 } as React.CSSProperties}
              className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-3 ${cardSurface}`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {(settings.theme === "Swiss" || settings.theme === "Revu") && (
                      <span aria-hidden="true" className="brand-mark shrink-0" />
                    )}
                    <span
                      style={{
                        fontFamily: "var(--font-display, inherit)",
                        fontWeight: "var(--display-weight, 600)",
                        letterSpacing: "var(--display-tracking, -0.02em)",
                      }}
                      className={`text-[20px] leading-none ${primaryText}`}
                    >
                      {appName}
                    </span>
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-wash border-hairline text-ink tabular-nums">
                      v{version}
                    </span>
                  </div>
                  <p className={`text-[11.5px] mt-1.5 leading-snug ${mutedText}`}>
                    {statusText}
                  </p>
                </div>

                {hasUpdate ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onInstallUpdate}
                    style={{ backgroundColor: accentCss, color: accentInk }}
                    className="press h-[30px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
                  >
                    {stage === "downloading"
                      ? `Updating ${updateState?.progress ?? 0}%`
                      : stage === "installing"
                        ? "Installing…"
                        : "Update"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onCheckForUpdates}
                    className="press h-[30px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer btn-quiet disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
                  >
                    {stage === "checking" ? "Checking…" : "Check for updates"}
                  </button>
                )}
              </div>

              {stage === "downloading" && (
                <div
                  role="progressbar"
                  aria-valuenow={updateState?.progress ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Update download progress"
                  className="w-full h-1.5 rounded-full overflow-hidden bg-wash"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-150"
                    style={{
                      width: `${updateState?.progress ?? 0}%`,
                      backgroundColor: accentCss,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {undoRoom && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-5 z-40 rounded-pop border px-3 py-2 backdrop-blur-xl shadow-xl flex items-center gap-3 text-[12.5px] font-medium popover"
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
