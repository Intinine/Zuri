import React, { useEffect, useState } from "react";
import type { FanCommand, FanDto, FanLightMode, SettingsDto } from "../types";
import { DeviceDetailHeader } from "./DeviceDetailHeader";
import { Icon } from "./Icons";
import { Slider } from "./Slider";
import { fanSpinSeconds, fanStatus } from "../lib/devices";

interface FanDetailPaneProps {
  fan: FanDto;
  settings: SettingsDto;
  onCommand: (id: string, command: FanCommand) => Promise<void>;
  onUpdateMeta: (id: string, customName: string, room: string, iconType: string) => void;
  onOpenSettings: () => void;
}

const SPEEDS = [1, 2, 3, 4, 5, 6];
/** Timer command values 0..4 and the hours they stand for. */
const TIMERS = [
  { value: 0, hours: 0, label: "Off" },
  { value: 1, hours: 1, label: "1h" },
  { value: 2, hours: 2, label: "2h" },
  { value: 3, hours: 3, label: "3h" },
  { value: 4, hours: 6, label: "6h" },
];
const LIGHT_MODES: { id: FanLightMode; label: string }[] = [
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
  { id: "daylight", label: "Daylight" },
];

const formatRemaining = (hours: number, elapsedMins: number): string => {
  const totalLeft = Math.max(0, hours * 60 - elapsedMins);
  if (totalLeft <= 0) return `${hours}h timer`;
  const h = Math.floor(totalLeft / 60);
  const m = totalLeft % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m left`;
  if (h > 0) return `${h}h left`;
  return `${m}m left`;
};

/** Controls for one Atomberg fan, shown when it is selected in the device list. */
export const FanDetailPane: React.FC<FanDetailPaneProps> = ({
  fan,
  settings,
  onCommand,
  onUpdateMeta,
  onOpenSettings,
}) => {
  const [error, setError] = useState<string | null>(null);
  const state = fan.state;
  const on = !!state?.power;
  const disabled = !fan.online;

  // The slider moves freely and sends once on release.
  const [brightness, setBrightness] = useState(state?.brightness ?? 50);
  useEffect(() => setError(null), [fan.id]);
  useEffect(() => {
    if (state) setBrightness(Math.max(10, state.brightness));
  }, [state?.brightness]); // eslint-disable-line react-hooks/exhaustive-deps

  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";
  const primaryText = "text-ink";
  const mutedText = "text-ink/72";
  const cardSurface = "surface";

  const send = (command: FanCommand) => {
    setError(null);
    onCommand(fan.id, command).catch((e: unknown) => setError(String(e)));
  };

  const activeSpeed = on ? (state?.speed ?? 0) : 0;
  const activeTimerHours = state?.timerHours ?? 0;
  const activeTimerValue = TIMERS.find((t) => t.hours === activeTimerHours)?.value ?? 0;
  const timerBadge =
    activeTimerHours > 0
      ? formatRemaining(activeTimerHours, state?.timerElapsedMins ?? 0)
      : state
        ? "Off"
        : "—";

  const speedBadge = !fan.online
    ? "Offline"
    : !state
      ? "Waiting"
      : on
        ? `Speed ${state.speed} of 6`
        : "Off";

  return (
    <div className="h-full flex flex-col gap-[var(--space-stack)] p-1 pr-1.5 overflow-y-auto zuri-scroll">
      <DeviceDetailHeader
        deviceKey={`fan:${fan.id}`}
        displayName={fan.displayName}
        room={fan.room}
        subtitle={`Atomberg fan${fan.series ? ` · ${fan.series}` : ""} · ${fanStatus(fan)}`}
        settings={settings}
        infoItems={[
          { label: "IP", value: fan.ip, mono: true },
          { label: "Series", value: fan.series || "—" },
          { label: "MAC / ID", value: fan.id, mono: true },
          { label: "Dimmable", value: fan.dimmable ? "Yes" : "No" },
          { label: "Light modes", value: fan.lightModes ? "Yes" : "No" },
          { label: "Status", value: fan.online ? "Online" : "Offline" },
        ]}
        leftSlot={
          <button
            type="button"
            disabled={disabled}
            aria-label={on ? `Turn off ${fan.displayName}` : `Turn on ${fan.displayName}`}
            onClick={() => send({ kind: "power", value: !on })}
            style={{
              boxShadow: on
                ? `0 0 0 5px color-mix(in srgb, var(--accent-color) 25%, transparent)`
                : "none",
            }}
            className={`relative w-[44px] h-[44px] shrink-0 rounded-knob border flex items-center justify-center transition-[transform,background-color,border-color,box-shadow,color] duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] motion-reduce:transform-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
              on
                ? "bg-ink text-on-ink border-ink/20"
                : "bg-wash text-ink border-ink/15"
            }`}
          >
            <Icon name="power" className="w-[20px] h-[20px]" />
          </button>
        }
        onRename={(nextName) => onUpdateMeta(fan.id, nextName, fan.room, fan.iconType)}
        onMoveRoom={(nextRoom) => onUpdateMeta(fan.id, fan.displayName, nextRoom, fan.iconType)}
        onOpenSettings={onOpenSettings}
      />

      {/* Primary Speed Card */}
      <div
        className={`animate-rise rounded-card border px-[var(--space-card-x)] py-4 flex flex-col gap-3.5 ${cardSurface}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              style={
                on
                  ? {
                      backgroundColor: accentCss,
                      color: accentInk,
                      boxShadow: `0 4px 14px color-mix(in srgb, var(--accent-color) 32%, transparent)`,
                    }
                  : undefined
              }
              className={`w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 transition-[background-color,box-shadow] duration-[var(--dur-base)] ${
                on ? "" : "bg-wash text-ink/70"
              }`}
            >
              <span
                style={
                  { "--spin-dur": `${fanSpinSeconds(state?.speed ?? 1)}s` } as React.CSSProperties
                }
                className={`flex ${on ? "fan-spin" : ""}`}
              >
                <Icon name={fan.iconType || "fan"} className="w-[18px] h-[18px]" />
              </span>
            </span>
            <div className="min-w-0">
              <div className={`text-[14px] font-semibold leading-tight ${primaryText}`}>Speed</div>
              <div className={`text-[11.5px] leading-tight mt-0.5 ${mutedText}`}>
                {on ? "Select airflow level" : "Tap any level to turn on"}
              </div>
            </div>
          </div>

          <span
            className={`text-[11.5px] font-semibold tabular-nums px-2.5 py-1 rounded-md shrink-0 ${
              on ? "bg-wash-strong text-ink" : `bg-wash ${mutedText}`
            }`}
          >
            {speedBadge}
          </span>
        </div>

        <div
          role="group"
          aria-label="Fan speed"
          className="grid grid-cols-6 gap-2"
        >
          {SPEEDS.map((s) => {
            const isExact = activeSpeed === s;
            const isFilled = activeSpeed >= s;
            const barHeightPct = 28 + ((s - 1) / 5) * 72;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={isExact}
                aria-label={`Speed ${s}`}
                disabled={disabled}
                onClick={() => send({ kind: "speed", value: s })}
                style={
                  isExact
                    ? {
                        backgroundColor: accentCss,
                        color: accentInk,
                        borderColor: "transparent",
                      }
                    : isFilled
                      ? {
                          backgroundColor:
                            "color-mix(in srgb, var(--accent-color) 18%, var(--wash))",
                          borderColor:
                            "color-mix(in srgb, var(--accent-color) 42%, transparent)",
                        }
                      : undefined
                }
                className={`press h-[54px] rounded-control border flex flex-col items-center justify-end pb-2 pt-2.5 gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-colors ${
                  isExact
                    ? "font-semibold"
                    : isFilled
                      ? "text-ink font-semibold"
                      : "bg-wash/70 hover:bg-wash border-hairline text-ink/80"
                }`}
              >
                <span className="h-[14px] flex items-end justify-center">
                  <span
                    aria-hidden="true"
                    style={{
                      height: `${barHeightPct}%`,
                      backgroundColor: isExact
                        ? "currentColor"
                        : isFilled
                          ? accentCss
                          : "currentColor",
                      opacity: isExact ? 0.9 : isFilled ? 0.85 : 0.35,
                    }}
                    className="w-[5px] rounded-full transition-all duration-[var(--dur-base)]"
                  />
                </span>
                <span className="text-[12.5px] leading-none tabular-nums">{s}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Timer & Modes Balanced Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--space-stack)]">
        {/* Timer Card */}
        <div
          style={{ "--i": 1 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-4 flex flex-col gap-3 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="timer" className="w-[15px] h-[15px] text-ink/75" />
              <span className={`text-[14px] font-semibold ${primaryText}`}>Timer</span>
            </div>
            <span
              className={`text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md ${
                activeTimerHours > 0 ? "bg-wash-strong text-ink" : `bg-wash ${mutedText}`
              }`}
            >
              {timerBadge}
            </span>
          </div>

          <div
            role="group"
            aria-label="Sleep timer"
            className="grid grid-cols-5 gap-1 p-1 rounded-control bg-wash/70 border border-hairline"
          >
            {TIMERS.map((t) => {
              const active = activeTimerValue === t.value && !!state;
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => send({ kind: "timer", value: t.value })}
                  style={
                    active ? { backgroundColor: accentCss, color: accentInk } : undefined
                  }
                  className={`press h-[32px] rounded-[8px] text-[12px] font-semibold tabular-nums cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-colors ${
                    active ? "" : "text-ink/80 hover:text-ink hover:bg-wash"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Modes Card */}
        <div
          style={{ "--i": 2 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-4 flex flex-col gap-3 ${cardSurface}`}
        >
          <span className={`text-[14px] font-semibold ${primaryText}`}>Modes</span>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={!!state?.sleep}
              disabled={disabled}
              onClick={() => send({ kind: "sleep", value: !state?.sleep })}
              style={
                state?.sleep
                  ? { backgroundColor: accentCss, color: accentInk, borderColor: "transparent" }
                  : undefined
              }
              className={`press h-[42px] px-3 rounded-control border flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-colors ${
                state?.sleep
                  ? "font-semibold"
                  : "bg-wash/70 hover:bg-wash border-hairline text-ink"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon name="moon" className="w-[14px] h-[14px] shrink-0" />
                <span className="text-[12.5px] font-semibold truncate">Sleep</span>
              </span>
              <span className="text-[10.5px] font-medium opacity-75 shrink-0">
                {state?.sleep ? "On" : "Off"}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={!!state?.led}
              disabled={disabled}
              onClick={() => send({ kind: "led", value: !state?.led })}
              style={
                state?.led
                  ? { backgroundColor: accentCss, color: accentInk, borderColor: "transparent" }
                  : undefined
              }
              className={`press h-[42px] px-3 rounded-control border flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-colors ${
                state?.led
                  ? "font-semibold"
                  : "bg-wash/70 hover:bg-wash border-hairline text-ink"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon name="sun" className="w-[14px] h-[14px] shrink-0" />
                <span className="text-[12.5px] font-semibold truncate">
                  {fan.dimmable ? "Light" : "LED"}
                </span>
              </span>
              <span className="text-[10.5px] font-medium opacity-75 shrink-0">
                {state?.led ? "On" : "Off"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Optional Integrated Fan Light Card */}
      {(fan.dimmable || fan.lightModes) && (
        <div
          style={{ "--i": 3 } as React.CSSProperties}
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-4 flex flex-col gap-3.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="Bulb" className="w-[15px] h-[15px] text-ink/75" />
              <span className={`text-[14px] font-semibold ${primaryText}`}>Fan light</span>
            </div>
            {fan.dimmable && (
              <span className="text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-wash text-ink">
                {state?.led ? `${brightness}%` : "Off"}
              </span>
            )}
          </div>

          {fan.dimmable && (
            <Slider
              label="Fan light brightness"
              value={brightness}
              min={10}
              max={100}
              step={5}
              variant="fill"
              fillColor={accentCss}
              disabled={disabled || !state?.led}
              formatValue={(v) => `${v}%`}
              onChange={(val) => {
                setBrightness(val);
                send({ kind: "brightness", value: val });
              }}
            />
          )}

          {fan.lightModes && (
            <div
              role="group"
              aria-label="Light mode"
              className="grid grid-cols-3 gap-1 p-1 rounded-control bg-wash/70 border border-hairline"
            >
              {LIGHT_MODES.map((m) => {
                const active = state?.lightMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    disabled={disabled || !state?.led}
                    onClick={() => send({ kind: "lightMode", value: m.id })}
                    style={
                      active ? { backgroundColor: accentCss, color: accentInk } : undefined
                    }
                    className={`press h-[30px] rounded-[8px] text-[12px] font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-colors ${
                      active ? "" : "text-ink/80 hover:text-ink hover:bg-wash"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          style={{ color: "var(--danger)" }}
          className="text-[12.5px] font-medium px-1"
        >
          {error}
        </p>
      )}

      {!state && (
        <p className={`text-[11.5px] px-1 leading-snug ${mutedText}`}>
          Fans report their state after each change, so a fan you haven’t touched yet shows
          “Waiting for status” until you do.
        </p>
      )}
    </div>
  );
};
