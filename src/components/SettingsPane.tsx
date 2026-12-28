import React, { useEffect, useRef, useState } from "react";
import { rgbEqual, rgbToCss, rgbToHex } from "../lib/color";
import type {
  CastDeviceDto,
  FanDto,
  LightDto,
  Rgb,
  SettingsDto,
  SettingsPatch,
  ThemeMode,
  UpdateStateDto,
} from "../types";
import { ROOM_ICONS, resolveRoomIcon } from "../lib/devices";
import { THEMES } from "../lib/theme";
import { ColorPopover } from "./ColorPopover";
import { Icon } from "./Icons";
import { PageHeader } from "./PageHeader";
import { Slider } from "./Slider";
import { Switch } from "./Switch";

interface SettingsPaneProps {
  settings: SettingsDto;
  lights: LightDto[];
  fans: FanDto[];
  castDevices: CastDeviceDto[];
  /** Demo was forced with --demo on the command line, so the switch is fixed on. */
  demoLocked: boolean;
  showBrand?: boolean;
  updateState: UpdateStateDto | null;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
  onUpdateSettings: (patch: SettingsPatch) => void;
  onAddRoom: (name: string) => void;
  onRemoveRoom: (name: string) => void;
  onRenameRoom: (oldName: string, newName: string) => void;
  onSetRoomIcon: (name: string, icon: string) => void;
  onRestoreRoom: (
    name: string,
    lightIps: string[],
    fanIds: string[],
    castIds: string[],
    removeAutoDefault: boolean
  ) => void;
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

interface UndoRoomPayload {
  name: string;
  lightIps: string[];
  fanIds: string[];
  castIds: string[];
  removeAutoDefault: boolean;
}

const normRoom = (raw: string) => raw.trim().toLowerCase() || "default";

export const SettingsPane: React.FC<SettingsPaneProps> = ({
  settings,
  lights,
  fans,
  castDevices,
  demoLocked,
  showBrand = true,
  updateState,
  onCheckForUpdates,
  onInstallUpdate,
  onUpdateSettings,
  onAddRoom,
  onRemoveRoom,
  onRenameRoom,
  onSetRoomIcon,
  onRestoreRoom,
}) => {
  const [roomBarMode, setRoomBarMode] = useState<"search" | "add">("search");
  const [roomQuery, setRoomQuery] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const roomInputRef = useRef<HTMLInputElement>(null);
  const [iconPickerRoom, setIconPickerRoom] = useState<string | null>(null);
  const [accentPickerOpen, setAccentPickerOpen] = useState(false);
  const [openMenuRoom, setOpenMenuRoom] = useState<string | null>(null);
  const [renamingRoom, setRenamingRoom] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [pendingDeleteRoom, setPendingDeleteRoom] = useState<{ name: string; count: number } | null>(
    null
  );
  const [undoRoom, setUndoRoom] = useState<UndoRoomPayload | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const primaryText = "text-ink";
  const mutedText = "text-ink/80";
  const cardSurface = "surface";

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!openMenuRoom && !iconPickerRoom) return;
    const onDocClick = () => {
      setOpenMenuRoom(null);
      setIconPickerRoom(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuRoom(null);
        setIconPickerRoom(null);
      }
    };
    window.addEventListener("click", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuRoom, iconPickerRoom]);

  const roomDevices = (room: string) => {
    const key = normRoom(room);
    const matchedLights = lights.filter((l) => normRoom(l.room) === key);
    const matchedFans = fans.filter((f) => normRoom(f.room) === key);
    const matchedCast = castDevices.filter((c) => normRoom(c.room) === key);
    return {
      lights: matchedLights,
      fans: matchedFans,
      cast: matchedCast,
      total: matchedLights.length + matchedFans.length + matchedCast.length,
    };
  };

  const executeRemoveRoom = (room: string) => {
    const members = roomDevices(room);
    const hadDefault = settings.rooms.some((r) => r.toLowerCase() === "default");
    const isDefault = room.toLowerCase() === "default";
    const willAutoCreateDefault = members.total > 0 && !isDefault && !hadDefault;

    onRemoveRoom(room);
    setPendingDeleteRoom(null);
    setOpenMenuRoom(null);
    setUndoRoom({
      name: room,
      lightIps: members.lights.map((l) => l.ipAddress),
      fanIds: members.fans.map((f) => f.id),
      castIds: members.cast.map((c) => c.id),
      removeAutoDefault: willAutoCreateDefault,
    });
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoRoom(null);
    }, 6000);
  };

  const requestRemoveRoom = (room: string) => {
    setOpenMenuRoom(null);
    const { total } = roomDevices(room);
    if (total > 0) {
      setPendingDeleteRoom({ name: room, count: total });
    } else {
      executeRemoveRoom(room);
    }
  };

  const handleUndoRemoveRoom = () => {
    if (!undoRoom) return;
    onRestoreRoom(
      undoRoom.name,
      undoRoom.lightIps,
      undoRoom.fanIds,
      undoRoom.castIds,
      undoRoom.removeAutoDefault
    );
    setUndoRoom(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const startRename = (room: string) => {
    setOpenMenuRoom(null);
    setRenamingRoom(room);
    setRenameValue(room);
  };

  const commitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingRoom) return;
    const trimmed = renameValue.trim();
    if (trimmed && trimmed.toLowerCase() !== renamingRoom.toLowerCase()) {
      onRenameRoom(renamingRoom, trimmed);
    }
    setRenamingRoom(null);
    setRenameValue("");
  };

  const accentHex = rgbToHex(settings.accentColor);
  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";
  const opacityPct = Math.round(settings.windowOpacity * 100);
  const isCustomAccent = !ACCENT_PALETTE.some((s) => rgbEqual(s.rgb, settings.accentColor));

  const enterAddRoomMode = () => {
    setRoomBarMode("add");
    setRoomInput("");
    window.requestAnimationFrame(() => roomInputRef.current?.focus());
  };

  const exitAddRoomMode = () => {
    setRoomBarMode("search");
    setRoomInput("");
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomBarMode === "search") {
      enterAddRoomMode();
      return;
    }
    const trimmed = roomInput.trim();
    if (!trimmed) {
      roomInputRef.current?.focus();
      return;
    }
    onAddRoom(trimmed);
    setRoomInput("");
    setRoomQuery("");
    setRoomBarMode("search");
  };

  const filteredRooms = roomQuery.trim()
    ? settings.rooms.filter((r) => r.toLowerCase().includes(roomQuery.trim().toLowerCase()))
    : settings.rooms;

  return (
    <div className="relative h-full flex flex-col p-1">
      <PageHeader theme={settings.theme} title="Settings" showBrand={showBrand} />

      <div className="flex-1 min-h-0 overflow-y-auto zuri-scroll pr-1.5 flex flex-col gap-[var(--space-stack)] pb-[var(--dock-clearance)]">
        {/* Appearance Card */}
        <div className={`animate-rise relative rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-4 ${cardSurface}`}>
          <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>Appearance</h3>

          <div role="group" aria-label="Theme" className="grid grid-cols-4 gap-2.5">
            {THEMES.map(({ id, label }) => (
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
                <span className="text-[12px] font-semibold text-ink">{label}</span>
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
                <div className="p-0.5 rounded-xl border flex items-center gap-0.5 bg-ink/6 border-hairline">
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
                    Enable blurred Acrylic backdrop
                  </div>
                </div>
                <Switch
                  checked={settings.transparencyEnabled}
                  label="Transparency"
                  accentCss={accentCss}
                  onChange={(next) => onUpdateSettings({ transparencyEnabled: next })}
                />
              </div>

              {/* Opacity Slider */}
              <div
                className={`flex flex-col gap-1.5 transition-opacity ${
                  settings.transparencyEnabled ? "" : "opacity-45 pointer-events-none"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[13px] font-medium ${primaryText}`}>Opacity</span>
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-wash border-hairline text-ink">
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
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-wash border-hairline text-ink">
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
                    Theme window surface with the selected accent color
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
            <div className="relative flex-1 min-w-0 flex items-center">
              {roomBarMode === "search" && (
                <Icon
                  name="search"
                  className="pointer-events-none w-[14px] h-[14px] text-ink/55 absolute left-2.5"
                />
              )}
              <input
                ref={roomInputRef}
                type="text"
                aria-label={roomBarMode === "search" ? "Search rooms" : "New room name"}
                value={roomBarMode === "search" ? roomQuery : roomInput}
                onChange={(e) =>
                  roomBarMode === "search"
                    ? setRoomQuery(e.target.value)
                    : setRoomInput(e.target.value)
                }
                onKeyDown={(e) => {
                  if (e.key === "Escape" && roomBarMode === "add") {
                    e.preventDefault();
                    exitAddRoomMode();
                  }
                }}
                placeholder={
                  roomBarMode === "search" ? "Search rooms…" : "New room name (e.g. Studio)"
                }
                className={`w-full h-[32px] rounded-xl border text-[12.5px] outline-none transition-colors field ${
                  roomBarMode === "search" ? "pl-8 pr-7" : "px-2.5 pr-2.5"
                }`}
              />
              {roomBarMode === "search" && roomQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setRoomQuery("")}
                  className="absolute right-1.5 w-5 h-5 rounded-md flex items-center justify-center text-ink/60 hover:text-ink hover:bg-wash cursor-pointer text-[14px] leading-none"
                >
                  ×
                </button>
              )}
            </div>
            {roomBarMode === "search" ? (
              <button
                type="button"
                onClick={enterAddRoomMode}
                style={{ backgroundColor: accentCss, color: accentInk }}
                className="h-[32px] px-3.5 rounded-xl text-[12px] font-semibold press hover:opacity-90 cursor-pointer shrink-0"
              >
                Add
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Add room"
                title="Add room"
                style={{ backgroundColor: accentCss, color: accentInk }}
                className="h-[32px] w-[32px] rounded-xl flex items-center justify-center press hover:opacity-90 cursor-pointer shrink-0"
              >
                <Icon name="plus" className="w-[15px] h-[15px]" />
              </button>
            )}
          </form>

          {settings.rooms.length === 0 ? (
            <p className={`text-[12px] ${mutedText}`}>No rooms configured.</p>
          ) : filteredRooms.length === 0 ? (
            <p className={`text-[12px] ${mutedText}`}>No rooms match “{roomQuery.trim()}”.</p>
          ) : (
            <div className="flex flex-col divide-y divide-hairline rounded-xl border border-hairline bg-ink/[0.02]">
              {filteredRooms.map((room) => {
                const counts = roomDevices(room);
                const isRenaming = renamingRoom === room;
                const currentIcon = resolveRoomIcon(room, settings.roomIcons);
                const countLabel =
                  counts.lights.length > 0 && counts.total > counts.lights.length
                    ? `${counts.lights.length} ${counts.lights.length === 1 ? "light" : "lights"} · ${counts.total} total`
                    : counts.lights.length > 0
                      ? `${counts.lights.length} ${counts.lights.length === 1 ? "light" : "lights"}`
                      : counts.total > 0
                        ? `${counts.total} ${counts.total === 1 ? "device" : "devices"}`
                        : "No lights";

                return (
                  <div
                    key={room}
                    className={`relative flex items-center justify-between gap-3 px-3 py-2.5 ${
                      iconPickerRoom === room || openMenuRoom === room ? "z-30" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label={`Change icon for ${room}`}
                          title="Change icon"
                          aria-haspopup="dialog"
                          aria-expanded={iconPickerRoom === room}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuRoom(null);
                            setIconPickerRoom((prev) => (prev === room ? null : room));
                          }}
                          className="press w-8 h-8 rounded-lg bg-wash hover:bg-wash-strong flex items-center justify-center text-ink cursor-pointer transition-colors"
                        >
                          <Icon name={currentIcon} className="w-4 h-4" />
                        </button>

                        {iconPickerRoom === room && (
                          <div
                            role="dialog"
                            aria-label={`Choose icon for ${room}`}
                            onClick={(e) => e.stopPropagation()}
                            className="animate-pop absolute left-0 top-[calc(100%+6px)] z-40 w-[232px] rounded-pop border p-2.5 shadow-xl backdrop-blur-xl popover"
                          >
                            <div className="grid grid-cols-6 gap-1.5">
                              {ROOM_ICONS.map((item) => {
                                const selected = currentIcon === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    title={item.label}
                                    aria-label={item.label}
                                    aria-pressed={selected}
                                    onClick={() => {
                                      onSetRoomIcon(room, item.id);
                                      setIconPickerRoom(null);
                                    }}
                                    style={
                                      selected
                                        ? { backgroundColor: accentCss, color: accentInk }
                                        : undefined
                                    }
                                    className={`press w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                                      selected ? "" : "text-ink/80 hover:text-ink hover:bg-wash"
                                    }`}
                                  >
                                    <Icon name={item.id} className="w-4 h-4" />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                      {isRenaming ? (
                        <form onSubmit={commitRename} className="flex items-center gap-1.5 flex-1 min-w-0">
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setRenamingRoom(null);
                                setRenameValue("");
                              }
                            }}
                            className="flex-1 min-w-0 h-[28px] px-2 rounded-lg border text-[12.5px] outline-none field"
                          />
                          <button
                            type="submit"
                            style={{ backgroundColor: accentCss, color: accentInk }}
                            className="h-[28px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingRoom(null);
                              setRenameValue("");
                            }}
                            className="h-[28px] px-2 rounded-lg text-[11.5px] font-semibold cursor-pointer btn-quiet shrink-0"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="min-w-0">
                          <div className={`text-[13px] font-medium truncate ${primaryText}`}>
                            {room}
                          </div>
                          <div className={`text-[11px] tabular-nums ${mutedText}`}>
                            {countLabel}
                          </div>
                        </div>
                      )}
                    </div>

                    {!isRenaming && (
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label={`Actions for ${room}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenuRoom === room}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuRoom((prev) => (prev === room ? null : room));
                          }}
                          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer hover:bg-wash text-ink/80 hover:text-ink"
                        >
                          <Icon name="more" className="w-4 h-4" />
                        </button>

                        {openMenuRoom === room && (
                          <div
                            role="menu"
                            aria-label={`${room} menu`}
                            onClick={(e) => e.stopPropagation()}
                            className="animate-pop absolute right-0 top-[calc(100%+4px)] z-30 min-w-[132px] rounded-pop border p-1 shadow-xl backdrop-blur-xl popover flex flex-col gap-0.5"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => startRename(room)}
                              className="w-full h-[30px] px-2.5 rounded-lg text-[12px] font-medium flex items-center gap-2 hover:bg-wash text-ink cursor-pointer text-left"
                            >
                              <Icon name="edit" className="w-3.5 h-3.5" />
                              Rename
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => requestRemoveRoom(room)}
                              style={{ color: "var(--danger)" }}
                              className="w-full h-[30px] px-2.5 rounded-lg text-[12px] font-medium flex items-center gap-2 hover:bg-wash cursor-pointer text-left"
                            >
                              <Icon name="trash" className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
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

        {/* MCP Server Card */}
        <div
          style={{ "--i": 3 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex items-center justify-between gap-4 ${cardSurface}`}
        >
          <div className="min-w-0">
            <h3 className={`text-[14.5px] font-semibold ${primaryText}`}>MCP Server</h3>
            <p className={`text-[11.5px] mt-1 leading-snug ${mutedText}`}>
              Allow AI agents (Claude, Gemini) to discover and control your local devices via{" "}
              <code className="font-mono text-[11px]">zuri --mcp</code>.
            </p>
          </div>
          <Switch
            checked={settings.mcpEnabled}
            label="MCP Server"
            accentCss={accentCss}
            onChange={(next) => onUpdateSettings({ mcpEnabled: next })}
          />
        </div>

        {/* Demo Mode Card */}
        <div
          style={{ "--i": 4 } as React.CSSProperties}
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
          const version = updateState?.currentVersion ?? "2.3.1";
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
              style={{ "--i": 5 } as React.CSSProperties}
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

      {/* Theme-respecting warning dialog when deleting a non-empty room */}
      {pendingDeleteRoom && (
        <div
          onClick={() => setPendingDeleteRoom(null)}
          className="fixed inset-0 z-50 bg-black/[0.52] flex items-center justify-center p-5"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`Delete ${pendingDeleteRoom.name}`}
            onClick={(e) => e.stopPropagation()}
            className="animate-pop w-full max-w-[400px] rounded-card border p-6 backdrop-blur-xl shadow-2xl popover flex flex-col gap-5"
          >
            <div className="flex flex-col gap-2">
              <h3 className={`text-[17px] font-semibold leading-snug ${primaryText}`}>
                Delete &ldquo;{pendingDeleteRoom.name}&rdquo;?
              </h3>
              <p className={`text-[13.5px] leading-relaxed ${mutedText}`}>
                This room contains{" "}
                <span className={`font-semibold tabular-nums ${primaryText}`}>
                  {pendingDeleteRoom.count}{" "}
                  {pendingDeleteRoom.count === 1 ? "device" : "devices"}
                </span>
                . Deleting it will move{" "}
                {pendingDeleteRoom.count === 1 ? "it" : "them"} to{" "}
                <span className={`font-semibold ${primaryText}`}>Default</span>.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteRoom(null)}
                className="press h-[34px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer btn-quiet"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeRemoveRoom(pendingDeleteRoom.name)}
                style={{ backgroundColor: "var(--danger)", color: "#141418" }}
                className="press h-[34px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer hover:opacity-90"
              >
                Delete room
              </button>
            </div>
          </div>
        </div>
      )}

      {undoRoom && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-5 z-40 rounded-pop border px-3 py-2 backdrop-blur-xl shadow-xl flex items-center gap-3 text-[12.5px] font-medium popover"
        >
          <span>Removed &ldquo;{undoRoom.name}&rdquo;</span>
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
