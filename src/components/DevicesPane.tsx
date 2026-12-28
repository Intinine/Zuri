import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  CastDeviceDto,
  CastDto,
  DeviceSelection,
  FanCommand,
  FanDto,
  LightDto,
  SettingsDto,
} from "../types";
import { castIcon, castKindLabel, fanSpinSeconds, fanStatus, resolveRoomIcon } from "../lib/devices";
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
  targetRoom: string;
  originKeys: string[];
  previewKeys: string[];
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  settling: boolean;
}

const deviceKey = (entry: RoomDevice): string =>
  entry.kind === "light"
    ? `light:${entry.light.ipAddress}`
    : entry.kind === "fan"
      ? `fan:${entry.fan.id}`
      : `cast:${entry.device.id}`;

const LONG_PRESS_MS = 260;
const MOVE_CANCEL_PX = 6;
const FLIP_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const FLIP_DURATION_MS = 280;
const SETTLE_DURATION_MS = 240;
const AUTO_SCROLL_EDGE_PX = 56;
const AUTO_SCROLL_MAX_STEP = 10;

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  const [holdingKey, setHoldingKey] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const tileNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const lastSwapAtRef = useRef<number>(0);

  const holdTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{
    x: number;
    y: number;
    key: string;
    room: string;
    rect: DOMRect;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  // Imperative pointer & spring-tilt physics state (runs inside rAF without React re-renders).
  const motionRef = useRef({
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    pointerX: 0,
    pointerY: 0,
    tilt: 0,
    scale: 1.045,
    rafId: 0,
    active: false,
    settling: false,
  });

  const accentCss = "var(--accent-color)";

  // Build ordered room map respecting settings.deviceOrder (or live preview during drag).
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

  const resolveRoom = (entry: RoomDevice, fallback: string) =>
    drag && deviceKey(entry) === drag.key ? drag.targetRoom : fallback;

  for (const light of lights) {
    const entry: RoomDevice = { kind: "light", light };
    addToRoom(resolveRoom(entry, light.room), entry);
  }
  for (const fan of fans) {
    const entry: RoomDevice = { kind: "fan", fan };
    addToRoom(resolveRoom(entry, fan.room), entry);
  }
  for (const device of cast.devices) {
    const entry: RoomDevice = { kind: "cast", device };
    addToRoom(resolveRoom(entry, device.room), entry);
  }

  const orderIndex = new Map<string, number>();
  const activeOrder = drag ? drag.previewKeys : settings.deviceOrder;
  activeOrder.forEach((k, i) => orderIndex.set(k, i));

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

  const layoutSignature = rooms
    .map(([r, list]) => `${r}:${list.map(deviceKey).join(",")}`)
    .join("|");

  // Snapshot rects before painting any layout change for FLIP animations.
  const captureRects = useCallback(() => {
    const next = new Map<string, DOMRect>();
    tileNodesRef.current.forEach((el, k) => {
      next.set(k, el.getBoundingClientRect());
    });
    prevRectsRef.current = next;
  }, []);

  // FLIP-animate every tile that moved between renders during drag/reorder.
  useLayoutEffect(() => {
    const reduced = prefersReducedMotion();
    const prev = prevRectsRef.current;
    const next = new Map<string, DOMRect>();

    tileNodesRef.current.forEach((el, k) => {
      const rect = el.getBoundingClientRect();
      next.set(k, rect);
      const old = prev.get(k);
      if (!old || reduced || !dragRef.current || k === dragRef.current.key) return;
      const dx = old.left - rect.left;
      const dy = old.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: "translate3d(0, 0, 0)" },
        ],
        {
          duration: FLIP_DURATION_MS,
          easing: FLIP_EASE,
        }
      );
    });

    prevRectsRef.current = next;
  }, [layoutSignature]);

  const stopMotionLoop = useCallback(() => {
    const m = motionRef.current;
    m.active = false;
    if (m.rafId) {
      window.cancelAnimationFrame(m.rafId);
      m.rafId = 0;
    }
  }, []);

  const startMotionLoop = useCallback(() => {
    const m = motionRef.current;
    if (m.active) return;
    m.active = true;
    const reduced = prefersReducedMotion();

    const tick = () => {
      if (!m.active || m.settling) {
        m.rafId = 0;
        return;
      }

      const prevX = m.currentX;
      // Gentle smoothing gives the lifted card a flexible, weighty feel.
      const follow = reduced ? 1 : 0.42;
      m.currentX += (m.targetX - m.currentX) * follow;
      m.currentY += (m.targetY - m.currentY) * follow;

      const vx = m.currentX - prevX;
      const targetTilt = reduced ? 0 : Math.max(-4.5, Math.min(4.5, vx * 0.16));
      m.tilt += (targetTilt - m.tilt) * 0.28;

      const ghost = ghostRef.current;
      if (ghost) {
        ghost.style.transform = `translate3d(${m.currentX.toFixed(2)}px, ${m.currentY.toFixed(2)}px, 0) rotate(${m.tilt.toFixed(2)}deg) scale(${m.scale})`;
      }

      // Edge auto-scroll while dragging near top or bottom of the list.
      const scroller = scrollRef.current;
      if (scroller && !reduced) {
        const bounds = scroller.getBoundingClientRect();
        if (m.pointerY < bounds.top + AUTO_SCROLL_EDGE_PX) {
          const ratio = Math.min(1, (bounds.top + AUTO_SCROLL_EDGE_PX - m.pointerY) / AUTO_SCROLL_EDGE_PX);
          scroller.scrollTop -= Math.ceil(AUTO_SCROLL_MAX_STEP * ratio);
        } else if (m.pointerY > bounds.bottom - AUTO_SCROLL_EDGE_PX) {
          const ratio = Math.min(1, (m.pointerY - (bounds.bottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX);
          scroller.scrollTop += Math.ceil(AUTO_SCROLL_MAX_STEP * ratio);
        }
      }

      m.rafId = window.requestAnimationFrame(tick);
    };

    m.rafId = window.requestAnimationFrame(tick);
  }, []);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pressOriginRef.current = null;
    setHoldingKey(null);
  }, []);

  const finishWithSettle = useCallback(
    (finalState: DragState | null, cancelled: boolean) => {
      const m = motionRef.current;
      m.settling = true;
      stopMotionLoop();

      if (!finalState) {
        m.settling = false;
        setDrag(null);
        return;
      }

      const commitOrCancel = () => {
        m.settling = false;
        setDrag(null);
        if (!cancelled) {
          onReorderDevice(finalState.key, finalState.targetRoom, finalState.previewKeys);
        }
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      };

      const ghost = ghostRef.current;
      const targetEl = tileNodesRef.current.get(finalState.key);
      if (!ghost || !targetEl || prefersReducedMotion()) {
        commitOrCancel();
        return;
      }

      const dest = targetEl.getBoundingClientRect();
      setDrag((prev) => (prev ? { ...prev, settling: true } : null));

      const anim = ghost.animate(
        [
          {
            transform: `translate3d(${m.currentX.toFixed(2)}px, ${m.currentY.toFixed(2)}px, 0) rotate(${m.tilt.toFixed(2)}deg) scale(${m.scale})`,
            boxShadow: getComputedStyle(ghost).boxShadow,
          },
          {
            transform: `translate3d(${dest.left.toFixed(2)}px, ${dest.top.toFixed(2)}px, 0) rotate(0deg) scale(1)`,
            boxShadow: "0 2px 8px rgba(0, 0, 0, 0.12)",
          },
        ],
        {
          duration: SETTLE_DURATION_MS,
          easing: FLIP_EASE,
          fill: "forwards",
        }
      );

      anim.onfinish = () => {
        commitOrCancel();
      };
      anim.oncancel = () => {
        commitOrCancel();
      };
    },
    [onReorderDevice, stopMotionLoop]
  );

  // Hit-test pointer against sibling tiles and room sections, updating live preview smoothly.
  const updatePreviewAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const active = dragRef.current;
      if (!active || active.settling) return;

      const now = performance.now();
      if (now - lastSwapAtRef.current < 90) return;

      // Determine which room section the pointer is currently inside.
      let detectedRoom: string | null = null;
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const roomEl = el?.closest("[data-drop-room]") as HTMLElement | null;
      if (roomEl?.dataset.dropRoom) {
        detectedRoom = roomEl.dataset.dropRoom;
      }

      // Check sibling tiles directly under pointer (using geometry to avoid transform jitter).
      let hoverKey: string | null = null;
      let insertAfter = false;
      for (const [k, node] of tileNodesRef.current.entries()) {
        if (k === active.key) continue;
        const r = node.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          hoverKey = k;
          detectedRoom = node.dataset.dragRoom ?? detectedRoom;
          // In a 2+ column grid, decide before/after based on horizontal or vertical midpoint.
          const currentIdx = active.previewKeys.indexOf(active.key);
          const targetIdx = active.previewKeys.indexOf(k);
          insertAfter = currentIdx !== -1 && targetIdx !== -1 && currentIdx < targetIdx;
          break;
        }
      }

      const nextRoom = detectedRoom ?? active.targetRoom;
      const roomChanged = nextRoom !== active.targetRoom;

      if (!hoverKey && !roomChanged) return;

      const nextKeys = active.previewKeys.filter((k) => k !== active.key);
      if (hoverKey) {
        const idx = nextKeys.indexOf(hoverKey);
        if (idx !== -1) {
          nextKeys.splice(insertAfter ? idx + 1 : idx, 0, active.key);
        } else {
          nextKeys.push(active.key);
        }
      } else {
        // Moved into empty space of another room: place at the end of that room's keys.
        const roomLastIdx = nextKeys.reduce((acc, k, idx) => {
          const node = tileNodesRef.current.get(k);
          return node?.dataset.dragRoom === nextRoom ? idx : acc;
        }, -1);
        if (roomLastIdx !== -1) {
          nextKeys.splice(roomLastIdx + 1, 0, active.key);
        } else {
          nextKeys.push(active.key);
        }
      }

      const orderChanged = nextKeys.some((k, i) => k !== active.previewKeys[i]);
      if (!orderChanged && !roomChanged) return;

      lastSwapAtRef.current = now;
      captureRects();
      setDrag((prev) =>
        prev
          ? {
              ...prev,
              targetRoom: nextRoom,
              previewKeys: nextKeys,
            }
          : null
      );
    },
    [captureRects]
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

      if (active.settling) return;
      const m = motionRef.current;
      m.pointerX = e.clientX;
      m.pointerY = e.clientY;
      m.targetX = e.clientX - active.offsetX;
      m.targetY = e.clientY - active.offsetY;
      updatePreviewAtPoint(e.clientX, e.clientY);
    };

    const onPointerUp = () => {
      clearHold();
      const active = dragRef.current;
      if (!active || active.settling) return;
      finishWithSettle(active, false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragRef.current && !dragRef.current.settling) {
        clearHold();
        const active = dragRef.current;
        // Restore original room & order so the ghost glides back cleanly to its origin.
        const restored: DragState = {
          ...active,
          targetRoom: active.sourceRoom,
          previewKeys: active.originKeys,
        };
        captureRects();
        setDrag(restored);
        window.requestAnimationFrame(() => {
          finishWithSettle(restored, true);
        });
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
  }, [captureRects, clearHold, finishWithSettle, updatePreviewAtPoint]);

  useEffect(() => {
    return () => {
      clearHold();
      stopMotionLoop();
    };
  }, [clearHold, stopMotionLoop]);

  const startHold = (e: React.PointerEvent<HTMLDivElement>, key: string, room: string) => {
    if (e.button !== 0 || dragRef.current) return;
    // Ignore long-press on the inner power/action round toggle button.
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pressOriginRef.current = { x: e.clientX, y: e.clientY, key, room, rect };
    setHoldingKey(key);

    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      const origin = pressOriginRef.current;
      if (!origin) return;
      suppressClickRef.current = true;
      setHoldingKey(null);

      const m = motionRef.current;
      m.pointerX = origin.x;
      m.pointerY = origin.y;
      m.targetX = origin.rect.left;
      m.targetY = origin.rect.top;
      m.currentX = origin.rect.left;
      m.currentY = origin.rect.top;
      m.tilt = 0;
      m.scale = prefersReducedMotion() ? 1 : 1.045;
      m.settling = false;

      const initialKeys = allEntriesRef.current.map(deviceKey);
      captureRects();
      setDrag({
        key: origin.key,
        sourceRoom: origin.room,
        targetRoom: origin.room,
        originKeys: initialKeys,
        previewKeys: initialKeys,
        offsetX: origin.x - origin.rect.left,
        offsetY: origin.y - origin.rect.top,
        width: origin.rect.width,
        height: origin.rect.height,
        settling: false,
      });
      startMotionLoop();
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

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto zuri-scroll px-1 pt-1">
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
                !!drag && drag.targetRoom === roomName && drag.sourceRoom !== roomName;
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
                  className={`room-drop-zone ${isDropRoom ? "room-drop-active" : ""}`}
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
                      <Icon
                        name={resolveRoomIcon(roomName, settings.roomIcons)}
                        className="w-[15px] h-[15px] text-ink/70 shrink-0"
                      />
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
                        const isHoldingThis = holdingKey === key;

                        return (
                          <div
                            key={key}
                            ref={(el) => {
                              if (el) {
                                tileNodesRef.current.set(key, el);
                              } else {
                                tileNodesRef.current.delete(key);
                              }
                            }}
                            data-drag-key={key}
                            data-drag-room={roomName}
                            aria-grabbed={isDraggingThis || undefined}
                            onPointerDown={(e) => startHold(e, key, roomName)}
                            style={{ "--i": tileIdx } as React.CSSProperties}
                            className={`animate-rise touch-none tile-reorder-item ${
                              isHoldingThis ? "tile-holding" : ""
                            } ${isDraggingThis ? "tile-placeholder-slot" : ""}`}
                          >
                            <div className={isDraggingThis ? "opacity-0 pointer-events-none" : ""}>
                              {renderTile(entry)}
                            </div>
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
          ref={ghostRef}
          aria-hidden="true"
          style={{
            left: 0,
            top: 0,
            width: drag.width,
            height: drag.height,
            transform: `translate3d(${motionRef.current.currentX}px, ${motionRef.current.currentY}px, 0) scale(${motionRef.current.scale})`,
          }}
          className="drag-ghost"
        >
          {renderTile(draggedEntry)}
        </div>
      )}
    </div>
  );
};
