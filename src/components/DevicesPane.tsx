import React, { useState } from "react";
import type {
  CastDeviceDto,
  CastDto,
  DeviceSelection,
  FanCommand,
  FanDto,
  LightDto,
  SettingsDto,
} from "../types";
import { castIcon, castKindLabel, fanSpinSeconds, fanStatus } from "../lib/devices";
import { CAST_GLOW, FAN_GLOW } from "../lib/theme";
import { DeviceTile } from "./DeviceTile";
import { Icon } from "./Icons";
import { LightTile } from "./LightTile";
import { PageHeader } from "./PageHeader";

type RoomDevice =
  | { kind: "light"; light: LightDto }
  | { kind: "fan"; fan: FanDto }
  | { kind: "cast"; device: CastDeviceDto };

interface DevicesPaneProps {
  lights: LightDto[];
  fans: FanDto[];
  cast: CastDto;
  settings: SettingsDto;
  isLight: boolean;
  /** Highlighted item in two-pane mode; omitted in single-pane mode. */
  selected?: DeviceSelection | null;
  /** Opens a device, or the Add device panel. */
  onOpen: (target: DeviceSelection, opener?: HTMLElement | null) => void;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onToggleRoomPower: (room: string, isOn: boolean) => void;
  onFanCommand: (id: string, command: FanCommand) => void;
  onCastToggle: (id: string) => void;
}

export const DevicesPane: React.FC<DevicesPaneProps> = ({
  lights,
  fans,
  cast,
  settings,
  isLight,
  selected = null,
  onOpen,
  onTogglePower,
  onToggleRoomPower,
  onFanCommand,
  onCastToggle,
}) => {
  const [collapsedRooms, setCollapsedRooms] = useState<Record<string, boolean>>({});
  const accentCss = "var(--accent-color)";

  const roomMap = new Map<string, RoomDevice[]>();
  const addToRoom = (raw: string, entry: RoomDevice) => {
    const trimmed = raw.trim() || "Default";
    const configured = settings.rooms.find((r) => r.toLowerCase() === trimmed.toLowerCase());
    const existingKey = Array.from(roomMap.keys()).find(
      (k) => k.toLowerCase() === trimmed.toLowerCase()
    );
    const key = configured ?? existingKey ?? (trimmed.toLowerCase() === "default" ? "Default" : trimmed);
    const list = roomMap.get(key) ?? [];
    list.push(entry);
    roomMap.set(key, list);
  };

  for (const light of lights) {
    addToRoom(light.room, { kind: "light", light });
  }
  for (const fan of fans) {
    addToRoom(fan.room, { kind: "fan", fan });
  }
  for (const device of cast.devices) {
    addToRoom(device.room, { kind: "cast", device });
  }

  const rooms = Array.from(roomMap.entries()).sort(([a], [b]) => {
    const idxA = settings.rooms.findIndex((r) => r.toLowerCase() === a.toLowerCase());
    const idxB = settings.rooms.findIndex((r) => r.toLowerCase() === b.toLowerCase());
    const rankA = a.toLowerCase() === "default" ? 1000 : idxA === -1 ? 999 : idxA;
    const rankB = b.toLowerCase() === "default" ? 1000 : idxB === -1 ? 999 : idxB;
    return rankA !== rankB ? rankA - rankB : a.localeCompare(b);
  });

  const toggleCollapse = (roomName: string) => {
    setCollapsedRooms((prev) => ({ ...prev, [roomName]: !prev[roomName] }));
  };

  const openAdd = (e: React.MouseEvent<HTMLButtonElement>) =>
    onOpen({ kind: "add" }, e.currentTarget);
  const deviceCount = lights.length + fans.length + cast.devices.length;
  const hasAnything = deviceCount > 0;

  return (
    <div className="h-full flex flex-col p-1">
      <PageHeader
        theme={settings.theme}
        title={settings.theme === "Glass" ? "Zuri" : "Devices"}
        count={deviceCount}
      >
        <button
          type="button"
          onClick={openAdd}
          aria-pressed={selected?.kind === "add"}
          className="press h-[30px] px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer btn-quiet"
        >
          <Icon name="plus" className="w-[14px] h-[14px]" />
          Add device
        </button>
      </PageHeader>

      <div className="flex-1 min-h-0 overflow-y-auto zuri-scroll px-1 pt-1">
        {!hasAnything ? (
          <div
            style={{ paddingBottom: "var(--dock-clearance)" }}
            className="pt-8 flex flex-col items-center justify-center text-center gap-3"
          >
            <p
              className="text-[15px] font-semibold text-ink"
            >
              No devices found yet
            </p>
            <button
              type="button"
              onClick={openAdd}
              style={{
                backgroundColor: accentCss,
                color: "var(--on-accent)",
              }}
              className="h-[30px] px-4 rounded-xl text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
            >
              Find devices
            </button>
          </div>
        ) : (
          <div style={{ paddingBottom: "var(--dock-clearance)" }}>
            {rooms.map(([roomName, roomDevices], idx) => {
              const isCollapsed = !!collapsedRooms[roomName];
              const roomLights = roomDevices
                .filter((d): d is { kind: "light"; light: LightDto } => d.kind === "light")
                .map((d) => d.light);
              const roomFans = roomDevices
                .filter((d): d is { kind: "fan"; fan: FanDto } => d.kind === "fan")
                .map((d) => d.fan);
              const onLights = roomLights.filter((l) => l.isOn);
              const onFans = roomFans.filter((f) => !!f.state?.power);
              const controllableCount = roomLights.length + roomFans.length;
              const onCount = onLights.length + onFans.length;
              const allOn = controllableCount > 0 && onCount === controllableCount;
              const someOn = onCount > 0 && !allOn;
              const avgBrightness =
                onLights.length > 0
                  ? Math.round(
                      onLights.reduce((acc, l) => acc + l.brightness, 0) / onLights.length
                    )
                  : 0;

              return (
                <div key={roomName}>
                  {idx > 0 && (
                    <div
                      className="h-[1px] w-full mt-[calc(var(--space-group)/2)] mb-[var(--space-group)] bg-line"
                    />
                  )}

                  <div className="flex items-center justify-between gap-2 mb-3">
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${roomName}`}
                      onClick={() => toggleCollapse(roomName)}
                      className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer group"
                    >
                      <span
                        className={`transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        } text-ink/75`}
                      >
                        <Icon name="chevron" className="w-4 h-4" />
                      </span>
                      <h2
                        className="room-name text-[clamp(15px,1.7vw,20px)] font-semibold leading-tight truncate text-ink"
                      >
                        {roomName}
                      </h2>
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {roomLights.length > 0 && (
                        <span
                          title="Average brightness of active lights in room"
                          className="inline-flex items-center gap-1 text-[12px] font-medium tabular-nums text-ink/80"
                        >
                          <Icon name="sun" className="w-3.5 h-3.5" />
                          <span>{onLights.length > 0 ? `${avgBrightness}%` : "Off"}</span>
                        </span>
                      )}

                      {controllableCount > 0 && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={allOn ? true : someOn ? "mixed" : false}
                          aria-label={`Toggle all devices in ${roomName}`}
                          title={
                            allOn
                              ? `Turn off all in ${roomName}`
                              : `Turn on all in ${roomName}`
                          }
                          onClick={() => onToggleRoomPower(roomName, !allOn)}
                          style={
                            allOn
                              ? { backgroundColor: accentCss }
                              : someOn
                                ? { backgroundColor: "color-mix(in srgb, var(--accent-color) 50%, transparent)" }
                                : undefined
                          }
                          className={`press relative w-[40px] h-[22px] rounded-knob cursor-pointer ${
                            allOn || someOn
                              ? ""
                              : "bg-switch-off"
                          }`}
                        >
                          {someOn ? (
                            <span className="animate-pop absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[11px] h-[2.5px] rounded-full bg-knob-on shadow-xs" />
                          ) : (
                            <span
                              className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-knob shadow-xs transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] ${
                                allOn ? "translate-x-[18px] bg-knob-on" : "translate-x-0 bg-knob"
                              }`}
                            />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3 mb-1">
                      {roomDevices.map((entry, tileIdx) => {
                        const key =
                          entry.kind === "light"
                            ? `light:${entry.light.ipAddress}`
                            : entry.kind === "fan"
                              ? `fan:${entry.fan.id}`
                              : `cast:${entry.device.id}`;

                        return (
                          <div
                            key={key}
                            style={{ "--i": tileIdx } as React.CSSProperties}
                            className="animate-rise"
                          >
                            {entry.kind === "light" && (
                              <LightTile
                                light={entry.light}
                                isLightMode={isLight}
                                selected={
                                  selected?.kind === "light" &&
                                  selected.id === entry.light.ipAddress
                                }
                                onTogglePower={onTogglePower}
                                onOpen={(el) => onOpen({ kind: "light", id: entry.light.ipAddress }, el)}
                              />
                            )}
                            {entry.kind === "fan" && (() => {
                              const fan = entry.fan;
                              const on = !!fan.state?.power;
                              return (
                                <DeviceTile
                                  name={fan.displayName}
                                  subText={fanStatus(fan)}
                                  icon={fan.iconType || "fan"}
                                  active={on}
                                  disabled={!fan.online}
                                  spinSeconds={fanSpinSeconds(fan.state?.speed ?? 1)}
                                  glow={FAN_GLOW}
                                  selected={selected?.kind === "fan" && selected.id === fan.id}
                                  actionLabel={
                                    on ? `Turn off ${fan.displayName}` : `Turn on ${fan.displayName}`
                                  }
                                  onAction={() =>
                                    onFanCommand(fan.id, { kind: "power", value: !on })
                                  }
                                  onOpen={(el) => onOpen({ kind: "fan", id: fan.id }, el)}
                                />
                              );
                            })()}
                            {entry.kind === "cast" && (() => {
                              const device = entry.device;
                              const playing = cast.activeId === device.id;
                              const connecting = cast.connectingId === device.id;
                              return (
                                <DeviceTile
                                  name={device.displayName}
                                  subText={
                                    connecting
                                      ? "Connecting…"
                                      : playing
                                        ? "Playing laptop audio"
                                        : castKindLabel(device)
                                  }
                                  icon={device.iconType || castIcon(device)}
                                  active={playing || connecting}
                                  glow={CAST_GLOW}
                                  selected={selected?.kind === "cast" && selected.id === device.id}
                                  actionLabel={
                                    playing || connecting
                                      ? `Stop casting to ${device.displayName}`
                                      : `Cast laptop audio to ${device.displayName}`
                                  }
                                  onAction={() => onCastToggle(device.id)}
                                  onOpen={(el) => onOpen({ kind: "cast", id: device.id }, el)}
                                />
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
