import React, { useState } from "react";
import type {
  CastDeviceDto,
  CastDto,
  DeviceSelection,
  FanCommand,
  FanDto,
  LightDto,
  NavTab,
  SettingsDto,
} from "../types";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import { castIcon, castKindLabel, fanSpinSeconds, fanStatus } from "../lib/devices";
import { BottomNavBar } from "./BottomNavBar";
import { DeviceTile } from "./DeviceTile";
import { Icon } from "./Icons";
import { LightTile } from "./LightTile";

type RoomDevice =
  | { kind: "light"; light: LightDto }
  | { kind: "fan"; fan: FanDto }
  | { kind: "cast"; device: CastDeviceDto };

interface LeftSidebarProps {
  lights: LightDto[];
  fans: FanDto[];
  cast: CastDto;
  /** What the right pane shows; null outside the Devices tab. */
  selection: DeviceSelection | null;
  activeTab: NavTab;
  settings: SettingsDto;
  onSelectTab: (tab: NavTab) => void;
  onSelect: (selection: DeviceSelection) => void;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onToggleRoomPower: (room: string, isOn: boolean) => void;
  onFanCommand: (id: string, command: FanCommand) => void;
  onCastToggle: (id: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  lights,
  fans,
  cast,
  selection,
  activeTab,
  settings,
  onSelectTab,
  onSelect,
  onTogglePower,
  onToggleRoomPower,
  onFanCommand,
  onCastToggle,
}) => {
  const [collapsedRooms, setCollapsedRooms] = useState<Record<string, boolean>>({});
  const isLight = isLightTheme(settings.themeMode);
  const accentCss = rgbToCss(settings.accentColor, 1);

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

  const openAdd = () => {
    onSelectTab("devices");
    onSelect({ kind: "add" });
  };
  const isSelected = (kind: DeviceSelection["kind"], id: string) =>
    activeTab === "devices" && selection?.kind === kind && "id" in selection && selection.id === id;
  const hasAnything = lights.length > 0 || fans.length > 0 || cast.devices.length > 0;

  return (
    <div className="relative w-[50%] min-w-[295px] max-w-[660px] h-full flex flex-col">
      <div className="flex items-center justify-between gap-3 mb-5 pr-1.5">
        <h1
          className={`text-[clamp(22px,2.7vw,32px)] font-semibold leading-none tracking-[-0.02em] ${
            isLight ? "text-[#141418]" : "text-white"
          }`}
        >
          Zuri
        </h1>
        <button
          type="button"
          onClick={openAdd}
          aria-pressed={activeTab === "devices" && selection?.kind === "add"}
          className={`press h-[30px] px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${
            isLight
              ? "bg-black/[0.07] hover:bg-black/[0.12] text-[#141418]"
              : "bg-white/[0.10] hover:bg-white/[0.17] text-white"
          }`}
        >
          <Icon name="plus" className="w-[14px] h-[14px]" />
          Add device
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto limelight-scroll px-1.5 pt-1">
        {!hasAnything ? (
          <div
            style={{ paddingBottom: "var(--dock-clearance)" }}
            className="pt-8 flex flex-col items-center justify-center text-center gap-3"
          >
            <p
              className={`text-[15px] font-semibold ${
                isLight ? "text-[#141418]" : "text-white"
              }`}
            >
              No devices found yet
            </p>
            <button
              type="button"
              onClick={openAdd}
              style={{
                backgroundColor: accentCss,
                color: contrastInk(settings.accentColor),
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
                      className={`h-[1px] w-full mt-[calc(var(--space-group)/2)] mb-[var(--space-group)] ${
                        isLight ? "bg-black/[0.11]" : "bg-white/[0.14]"
                      }`}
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
                        } ${isLight ? "text-[#141418]/75" : "text-white/80"}`}
                      >
                        <Icon name="chevron" className="w-4 h-4" />
                      </span>
                      <h2
                        className={`text-[clamp(15px,1.7vw,20px)] font-semibold leading-tight truncate ${
                          isLight ? "text-[#141418]" : "text-white"
                        }`}
                      >
                        {roomName}
                      </h2>
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {roomLights.length > 0 && (
                        <span
                          title="Average brightness of active lights in room"
                          className={`inline-flex items-center gap-1 text-[12px] font-medium tabular-nums ${
                            isLight ? "text-[#141418]/80" : "text-white/84"
                          }`}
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
                                ? { backgroundColor: rgbToCss(settings.accentColor, 0.50) }
                                : undefined
                          }
                          className={`press relative w-[40px] h-[22px] rounded-full cursor-pointer ${
                            allOn || someOn
                              ? ""
                              : isLight
                                ? "bg-black/[0.18]"
                                : "bg-white/[0.22]"
                          }`}
                        >
                          {someOn ? (
                            <span className="animate-pop absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[11px] h-[2.5px] rounded-full bg-white shadow-xs" />
                          ) : (
                            <span
                              className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow-xs transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] ${
                                allOn ? "translate-x-[18px]" : "translate-x-0"
                              }`}
                            />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="grid grid-cols-2 gap-3 mb-1">
                      {roomDevices.map((entry, tileIdx) => {
                        const isLoneLast =
                          roomDevices.length % 2 === 1 && tileIdx === roomDevices.length - 1;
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
                            className={`animate-rise ${isLoneLast ? "col-span-2" : ""}`}
                          >
                            {entry.kind === "light" && (
                              <LightTile
                                light={entry.light}
                                isSelected={isSelected("light", entry.light.ipAddress)}
                                isLightMode={isLight}
                                accentColor={settings.accentColor}
                                onTogglePower={onTogglePower}
                                onSelectOnly={(ip) => {
                                  onSelectTab("devices");
                                  onSelect({ kind: "light", id: ip });
                                }}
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
                                  isSelected={isSelected("fan", fan.id)}
                                  accentColor={settings.accentColor}
                                  actionLabel={
                                    on ? `Turn off ${fan.displayName}` : `Turn on ${fan.displayName}`
                                  }
                                  onAction={() =>
                                    onFanCommand(fan.id, { kind: "power", value: !on })
                                  }
                                  onSelect={() => {
                                    onSelectTab("devices");
                                    onSelect({ kind: "fan", id: fan.id });
                                  }}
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
                                  isSelected={isSelected("cast", device.id)}
                                  accentColor={settings.accentColor}
                                  actionLabel={
                                    playing || connecting
                                      ? `Stop casting to ${device.displayName}`
                                      : `Cast laptop audio to ${device.displayName}`
                                  }
                                  onAction={() => onCastToggle(device.id)}
                                  onSelect={() => {
                                    onSelectTab("devices");
                                    onSelect({ kind: "cast", id: device.id });
                                  }}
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

      <BottomNavBar
        activeTab={activeTab}
        isLight={isLight}
        accentColor={settings.accentColor}
        onChange={onSelectTab}
      />
    </div>
  );
};
