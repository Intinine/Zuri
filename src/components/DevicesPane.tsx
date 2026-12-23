import React, { useCallback, useEffect, useRef, useState } from "react";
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
  twoPane?: boolean;
  /** Highlighted item in two-pane mode; omitted in single-pane mode. */
  selected?: DeviceSelection | null;
  /** Opens a device, or the Add device panel. */
  onOpen: (target: DeviceSelection, opener?: HTMLElement | null) => void;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onToggleRoomPower: (room: string, isOn: boolean) => void;
  onFanCommand: (id: string, command: FanCommand) => void;
  onCastToggle: (id: string) => void;
  onReorderDevice: (key: string, targetRoom: string, orderedKeys: string[]) => void;
}

interface DragState {
  key: string;
  sourceRoom: string;
  pointerX: number;
  pointerY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  hoverRoom: string | null;
  hoverKey: string | null;
}

const deviceKey = (entry: RoomDevice): string =>
  entry.kind === "light"
    ? `light:${entry.light.ipAddress}`
    : entry.kind === "fan"
      ? `fan:${entry.fan.id}`
      : `cast:${entry.device.id}`;

const LONG_PRESS_MS = 280;
const MOVE_CANCEL_PX = 6;

export const DevicesPane: React.FC<DevicesPaneProps> = ({
  lights,
  fans,
  cast,
  settings,
  isLight,
  twoPane = false,
  selected = null,
  onOpen,
  onTogglePower,
  onToggleRoomPower,
  onFanCommand,
  onCastToggle,
  onReorderDevice,
}) => {
  const [collapsedRooms, setCollapsedRooms] = useState<Record<string, boolean>>({});
  const [drag, setDrag] = useState<DragState | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number; key: string; room: string; rect: DOMRect } | null>(
    null
  );
  const suppressClickRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const accentCss = "var(--accent-color)";

  // Build ordered room map respecting settings.deviceOrder
  const roomMap = new Map<string, RoomDevice[]>();
  const addToRoom = (raw: string, entry: RoomDevice) => {
    const trimmed = raw.trim() || "Default";
    const configured = settings.rooms.find((r) => r.toLowerCase() === trimmed.toLowerCase());
    const existingKey = Array.from(roomMap.keys()).find(
      (k) => k.toLowerCase() === trimmed.toLowerCase()
    );
    const key =
      configured ?? existingKey ?? (trimmed.toLowerCase() === "default" ? "Default" : trimmed);
    const list = roomMap.get(key) ?? [];
    list.push(entry);
    roomMap.set(key, list);
  };

  for (const light of lights) addToRoom(light.room, { kind: "light", light });
  for (const fan of fans) addToRoom(fan.room, { kind: "fan", fan });
  for (const device of cast.devices) addToRoom(device.room, { kind: "cast", device });

  const orderIndex = new Map<string, number>();
  settings.deviceOrder.forEach((k, i) => orderIndex.set(k, i));

  for (const list of roomMap.values()) {
    list.sort((a, b) => {
      const ia = orderIndex.get(deviceKey(a)) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderIndex.get(deviceKey(b)) ?? Number.MAX_SAFE_INTEGER;
      return ia !== ib ? ia - ib : 0;
    });
  }

  const rooms = Array.from(roomMap.entries()).sort(([a], [b]) => {
    const idxA = settings.rooms.findIndex((r) => r.toLowerCase() === a.toLowerCase());
    const idxB = settings.rooms.findIndex((r) => r.toLowerCase() === b.toLowerCase());
    const rankA = a.toLowerCase() === "default" ? 1000 : idxA === -1 ? 999 : idxA;
    const rankB = b.toLowerCase() === "default" ? 1000 : idxB === -1 ? 999 : idxB;
    return rankA !== rankB ? rankA - rankB : a.localeCompare(b);
  });

  const allEntriesRef = useRef<RoomDevice[]>([]);
  allEntriesRef.current = rooms.flatMap(([, list]) => list);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pressOriginRef.current = null;
  }, []);

  const commitDrop = useCallback(
    (current: DragState) => {
      const targetRoom = current.hoverRoom ?? current.sourceRoom;
      const currentKeys = allEntriesRef.current.map(deviceKey).filter((k) => k !== current.key);
      if (current.hoverKey && current.hoverKey !== current.key) {
        const idx = currentKeys.indexOf(current.hoverKey);
        if (idx !== -1) {
          currentKeys.splice(idx, 0, current.key);
        } else {
          currentKeys.push(current.key);
        }
      } else {
        currentKeys.push(current.key);
      }
      onReorderDevice(current.key, targetRoom, currentKeys);
    },
    [onReorderDevice]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const active = dragRef.current;
      if (!active) {
        const origin = pressOriginRef.current;
        if (origin) {
          const dx = Math.abs(e.clientX - origin.x);
          const dy = Math.abs(e.clientY - origin.y);
          if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
            clearHold();
          }
        }
        return;
      }

      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const tileEl = el?.closest("[data-drag-key]") as HTMLElement | null;
      const roomEl = el?.closest("[data-drop-room]") as HTMLElement | null;
      const hoverKey = tileEl?.dataset.dragKey ?? null;
      const hoverRoom = roomEl?.dataset.dropRoom ?? tileEl?.dataset.dragRoom ?? active.hoverRoom;

      setDrag((prev) =>
        prev
          ? {
              ...prev,
              pointerX: e.clientX,
              pointerY: e.clientY,
              hoverRoom,
              hoverKey: hoverKey && hoverKey !== prev.key ? hoverKey : null,
            }
          : null
      );
    };

    const onPointerUp = () => {
      clearHold();
      const active = dragRef.current;
      if (!active) return;
      setDrag(null);
      if (active.hoverRoom || active.hoverKey) {
        commitDrop(active);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragRef.current) {
        clearHold();
        setDrag(null);
        suppressClickRef.current = false;
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [clearHold, commitDrop]);

  useEffect(() => () => clearHold(), [clearHold]);

  const startHold = (e: React.PointerEvent<HTMLDivElement>, key: string, room: string) => {
    if (e.button !== 0) return;
    // Ignore long-press on the inner power/action round toggle button.
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pressOriginRef.current = { x: e.clientX, y: e.clientY, key, room, rect };
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      const origin = pressOriginRef.current;
      if (!origin) return;
      suppressClickRef.current = true;
      setDrag({
        key: origin.key,
        sourceRoom: origin.room,
        pointerX: origin.x,
        pointerY: origin.y,
        offsetX: origin.x - origin.rect.left,
        offsetY: origin.y - origin.rect.top,
        width: origin.rect.width,
        height: origin.rect.height,
        hoverRoom: origin.room,
        hoverKey: null,
      });
    }, LONG_PRESS_MS);
  };

  const guardOpen = (target: DeviceSelection, opener?: HTMLElement | null) => {
    if (suppressClickRef.current || dragRef.current) return;
    onOpen(target, opener);
  };

  const toggleCollapse = (roomName: string) => {
    setCollapsedRooms((prev) => ({ ...prev, [roomName]: !prev[roomName] }));
  };

  const openAdd = (e: React.MouseEvent<HTMLButtonElement>) =>
    onOpen({ kind: "add" }, e.currentTarget);
  const deviceCount = lights.length + fans.length + cast.devices.length;
  const hasAnything = deviceCount > 0;

  const renderTile = (entry: RoomDevice) => {
    if (entry.kind === "light") {
      return (
        <LightTile
          light={entry.light}
          isLightMode={isLight}
          selected={selected?.kind === "light" && selected.id === entry.light.ipAddress}
          onTogglePower={onTogglePower}
          onOpen={(el) => guardOpen({ kind: "light", id: entry.light.ipAddress }, el)}
        />
      );
    }
    if (entry.kind === "fan") {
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
          actionLabel={on ? `Turn off ${fan.displayName}` : `Turn on ${fan.displayName}`}
          onAction={() => onFanCommand(fan.id, { kind: "power", value: !on })}
          onOpen={(el) => guardOpen({ kind: "fan", id: fan.id }, el)}
        />
      );
    }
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
        onOpen={(el) => guardOpen({ kind: "cast", id: device.id }, el)}
      />
    );
  };

  const draggedEntry = drag ? allEntriesRef.current.find((e) => deviceKey(e) === drag.key) : null;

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
            <p className="text-[15px] font-semibold text-ink">No devices found yet</p>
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
              const isDropRoom =
                !!drag && drag.hoverRoom === roomName && drag.sourceRoom !== roomName;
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
                <div
                  key={roomName}
                  data-drop-room={roomName}
                  className={isDropRoom ? "room-drop-active p-1 -m-1" : ""}
                >
                  {idx > 0 && (
                    <div className="h-[1px] w-full mt-[calc(var(--space-group)/2)] mb-[var(--space-group)] bg-line" />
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
                      <h2 className="room-name text-[clamp(15px,1.7vw,20px)] font-semibold leading-tight truncate text-ink">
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
                                ? {
                                    backgroundColor:
                                      "color-mix(in srgb, var(--accent-color) 50%, transparent)",
                                  }
                                : undefined
                          }
                          className={`press relative w-[40px] h-[22px] rounded-knob cursor-pointer ${
                            allOn || someOn ? "" : "bg-switch-off"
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
                    <div
                      className={`grid gap-2.5 mb-1 ${
                        twoPane
                          ? "grid-cols-2"
                          : "grid-cols-[repeat(auto-fill,minmax(210px,1fr))]"
                      }`}
                    >
                      {roomDevices.map((entry, tileIdx) => {
                        const key = deviceKey(entry);
                        const isDraggingThis = drag?.key === key;
                        const isDropTarget = drag?.hoverKey === key && !isDraggingThis;

                        return (
                          <div
                            key={key}
                            data-drag-key={key}
                            data-drag-room={roomName}
                            aria-grabbed={isDraggingThis || undefined}
                            onPointerDown={(e) => startHold(e, key, roomName)}
                            style={{ "--i": tileIdx } as React.CSSProperties}
                            className={`animate-rise touch-none ${
                              isDraggingThis ? "tile-dragging-source" : ""
                            } ${isDropTarget ? "tile-drop-target" : ""}`}
                          >
                            {renderTile(entry)}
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

      {drag && draggedEntry && (
        <div
          aria-hidden="true"
          style={{
            left: drag.pointerX - drag.offsetX,
            top: drag.pointerY - drag.offsetY,
            width: drag.width,
            height: drag.height,
          }}
          className="drag-ghost"
        >
          {renderTile(draggedEntry)}
        </div>
      )}
    </div>
  );
};
