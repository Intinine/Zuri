import React, { useEffect, useState } from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type { FanCommand, FanDto, FanLightMode, SettingsDto } from "../types";
import { DeviceDetailHeader } from "./DeviceDetailHeader";
import { Icon } from "./Icons";
import { fanSpinSeconds, fanStatus } from "../lib/devices";
import { Switch } from "./Switch";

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
  { value: 1, hours: 1, label: "1 h" },
  { value: 2, hours: 2, label: "2 h" },
  { value: 3, hours: 3, label: "3 h" },
  { value: 4, hours: 6, label: "6 h" },
];
const LIGHT_MODES: { id: FanLightMode; label: string }[] = [
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
  { id: "daylight", label: "Daylight" },
];

/** Controls for one Atomberg fan, shown when it is selected in the device list. */
export const FanDetailPane: React.FC<FanDetailPaneProps> = ({
  fan,
  settings,
  onCommand,
  onUpdateMeta,
  onOpenSettings,
}) => {
  const isLight = isLightTheme(settings.themeMode);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [fan.id]);

  const mutedText = isLight ? "text-[#141418]/72" : "text-white/72";
  const on = !!fan.state?.power;

  const send = (command: FanCommand) => {
    setError(null);
    onCommand(fan.id, command).catch((e: unknown) => setError(String(e)));
  };

  return (
    <div className="h-full flex flex-col gap-[var(--space-stack)] p-1 pr-1.5 overflow-y-auto limelight-scroll">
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
            disabled={!fan.online}
            aria-label={on ? `Turn off ${fan.displayName}` : `Turn on ${fan.displayName}`}
            onClick={() => send({ kind: "power", value: !on })}
            style={{
              boxShadow: on
                ? `0 0 0 5px ${rgbToCss(settings.accentColor, isLight ? 0.28 : 0.22)}`
                : "none",
            }}
            className={`relative w-[44px] h-[44px] shrink-0 rounded-full border flex items-center justify-center transition-[transform,background-color,border-color,box-shadow,color] duration-[var(--dur-slow)] ease-[var(--ease-spring)] hover:scale-[1.08] active:scale-[0.9] motion-reduce:transform-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
              on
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
        }
        onRename={(nextName) => onUpdateMeta(fan.id, nextName, fan.room, fan.iconType)}
        onMoveRoom={(nextRoom) => onUpdateMeta(fan.id, fan.displayName, nextRoom, fan.iconType)}
        onOpenSettings={onOpenSettings}
      />

      <FanCard fan={fan} settings={settings} isLight={isLight} onCommand={send} />

      <p
        role="status"
        aria-live="polite"
        style={error ? { color: isLight ? "#b42318" : "#ff8a80" } : undefined}
        className="text-[12.5px] font-medium mt-3 px-1 min-h-[18px]"
      >
        {error ?? ""}
      </p>

      <p className={`text-[11.5px] mt-auto pt-4 px-1 leading-snug ${mutedText}`}>
        Fans report their state after each change, so a fan you haven’t touched yet may show
        “Waiting for status” until you do.
      </p>
    </div>
  );
};

interface FanCardProps {
  fan: FanDto;
  settings: SettingsDto;
  isLight: boolean;
  onCommand: (command: FanCommand) => void;
}

const FanCard: React.FC<FanCardProps> = ({ fan, settings, isLight, onCommand }) => {
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);
  const state = fan.state;
  const on = !!state?.power;
  const disabled = !fan.online;

  // The slider moves freely and sends once on release.
  const [brightness, setBrightness] = useState(state?.brightness ?? 50);
  useEffect(() => {
    if (state) setBrightness(Math.max(10, state.brightness));
  }, [state?.brightness]); // eslint-disable-line react-hooks/exhaustive-deps

  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/72" : "text-white/72";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";
  const divider = isLight ? "border-black/[0.08]" : "border-white/[0.09]";
  const chipIdle = isLight
    ? "bg-black/[0.06] hover:bg-black/[0.11] text-[#141418]/85"
    : "bg-white/[0.08] hover:bg-white/[0.15] text-white/85";

  const activeTimer = TIMERS.find((t) => t.hours === (state?.timerHours ?? 0))?.value ?? 0;

  const status = fanStatus(fan);

  const chip = (active: boolean) =>
    `press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-[background-color,color] duration-[var(--dur-base)] ${
      active ? "" : chipIdle
    }`;
  const activeStyle = (active: boolean) =>
    active ? { backgroundColor: accentCss, color: accentInk } : undefined;

  return (
    <div className={`animate-rise rounded-[20px] border ${cardSurface}`}>
      <div className="flex items-center gap-3.5 px-[var(--space-card-x)] py-3.5">
        <span
          style={
            on
              ? {
                  backgroundColor: accentCss,
                  color: accentInk,
                  boxShadow: `0 4px 14px ${rgbToCss(settings.accentColor, 0.35)}`,
                }
              : undefined
          }
          className={`w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0 transition-[background-color,box-shadow] duration-[var(--dur-base)] ${
            on ? "" : isLight ? "bg-black/[0.07] text-[#141418]/70" : "bg-white/[0.10] text-white/75"
          }`}
        >
          <span
            style={{ "--spin-dur": `${fanSpinSeconds(state?.speed ?? 1)}s` } as React.CSSProperties}
            className={`flex ${on ? "fan-spin" : ""}`}
          >
            <Icon name={fan.iconType || "fan"} className="w-[20px] h-[20px]" />
          </span>
        </span>

        <div className="min-w-0 flex-1">
          <div className={`text-[14px] font-semibold truncate ${primaryText}`}>{fan.displayName}</div>
          <div className={`text-[12px] mt-0.5 truncate tabular-nums ${mutedText}`}>
            {status}
            {fan.series ? ` · ${fan.series}` : ""}
          </div>
        </div>

        <Switch
          checked={on}
          label={`${fan.displayName} power`}
          accentCss={accentCss}
          isLight={isLight}
          disabled={disabled}
          onChange={(next) => onCommand({ kind: "power", value: next })}
        />
      </div>

      <div className={`border-t ${divider} px-[var(--space-card-x)] py-3.5 flex flex-col gap-3`}>
        <div role="group" aria-label="Speed" className="flex items-center gap-1.5">
          <span className={`text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`}>Speed</span>
          {SPEEDS.map((s) => {
            const active = on && state?.speed === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                aria-label={`Speed ${s}`}
                disabled={disabled}
                onClick={() => onCommand({ kind: "speed", value: s })}
                style={activeStyle(active)}
                className={`${chip(active)} w-[34px] px-0 tabular-nums`}
              >
                {s}
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Timer" className="flex items-center gap-1.5">
          <span className={`text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`}>Timer</span>
          {TIMERS.map((t) => {
            const active = activeTimer === t.value && !!state;
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onCommand({ kind: "timer", value: t.value })}
                style={activeStyle(active)}
                className={chip(active)}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`}>Modes</span>
          <button
            type="button"
            aria-pressed={!!state?.sleep}
            disabled={disabled}
            onClick={() => onCommand({ kind: "sleep", value: !state?.sleep })}
            style={activeStyle(!!state?.sleep)}
            className={chip(!!state?.sleep)}
          >
            <Icon name="moon" className="w-[13px] h-[13px]" />
            Sleep
          </button>
          <button
            type="button"
            aria-pressed={!!state?.led}
            disabled={disabled}
            onClick={() => onCommand({ kind: "led", value: !state?.led })}
            style={activeStyle(!!state?.led)}
            className={chip(!!state?.led)}
          >
            <Icon name="sun" className="w-[13px] h-[13px]" />
            {fan.dimmable ? "Light" : "LED"}
          </button>
          {fan.lightModes &&
            LIGHT_MODES.map((m) => {
              const active = state?.lightMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  disabled={disabled || !state?.led}
                  onClick={() => onCommand({ kind: "lightMode", value: m.id })}
                  style={activeStyle(active)}
                  className={chip(active)}
                >
                  {m.label}
                </button>
              );
            })}
        </div>

        {fan.dimmable && (
          <label className="flex items-center gap-3">
            <span className={`text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`}>
              Brightness
            </span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={brightness}
              disabled={disabled || !state?.led}
              onChange={(e) => setBrightness(Number(e.target.value))}
              onPointerUp={() => onCommand({ kind: "brightness", value: brightness })}
              onKeyUp={() => onCommand({ kind: "brightness", value: brightness })}
              style={{ accentColor: accentCss }}
              className="flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
            />
            <span className={`text-[12px] w-[38px] text-right tabular-nums ${mutedText}`}>
              {brightness}%
            </span>
          </label>
        )}
      </div>
    </div>
  );
};
