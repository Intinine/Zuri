import React, { useEffect, useState } from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type { FanCommand, FanDto, FanLightMode, FansDto, SettingsDto } from "../types";
import { Icon } from "./Icons";
import { Switch } from "./Switch";

interface FansPaneProps {
  fans: FansDto;
  settings: SettingsDto;
  onCommand: (id: string, command: FanCommand) => Promise<void>;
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

export const FansPane: React.FC<FansPaneProps> = ({ fans, settings, onCommand }) => {
  const isLight = isLightTheme(settings.themeMode);
  const [error, setError] = useState<string | null>(null);

  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/72" : "text-white/72";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";

  const send = (id: string, command: FanCommand) => {
    setError(null);
    onCommand(id, command).catch((e: unknown) => setError(String(e)));
  };

  const message = error ?? fans.error;

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto limelight-scroll">
      <div className="mb-4">
        <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
          Fans
        </h2>
        <p className={`text-[12.5px] mt-1 ${mutedText}`}>
          Atomberg fans on this Wi‑Fi show up here on their own, controlled directly over the
          network.
        </p>
      </div>

      {fans.fans.length === 0 ? (
        <div className={`rounded-[20px] border ${cardSurface}`}>
          <div className="px-[var(--space-card-x)] py-8 flex flex-col items-center text-center gap-2">
            <Icon name="fan" className={`w-7 h-7 ${mutedText}`} />
            <p className={`text-[14px] font-semibold ${primaryText}`}>Listening for fans…</p>
            <p className={`text-[12px] max-w-[38ch] ${mutedText}`}>
              Switch the fan on at the wall and make sure it’s set up in the Atomberg app on
              the same Wi‑Fi as this laptop. It appears here within a few seconds.
            </p>
          </div>
        </div>
      ) : (
        <ul aria-label="Fans" className="flex flex-col gap-[var(--space-stack)]">
          {fans.fans.map((fan, i) => (
            <FanCard
              key={fan.id}
              fan={fan}
              index={i}
              settings={settings}
              isLight={isLight}
              onCommand={(cmd) => send(fan.id, cmd)}
            />
          ))}
        </ul>
      )}

      <p
        role="status"
        aria-live="polite"
        style={message ? { color: isLight ? "#b42318" : "#ff8a80" } : undefined}
        className="text-[12.5px] font-medium mt-3 px-1 min-h-[18px]"
      >
        {message ?? ""}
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
  index: number;
  settings: SettingsDto;
  isLight: boolean;
  onCommand: (command: FanCommand) => void;
}

const FanCard: React.FC<FanCardProps> = ({ fan, index, settings, isLight, onCommand }) => {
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

  const status = !fan.online
    ? "Offline"
    : !state
      ? "Waiting for status"
      : !on
        ? "Off"
        : [
            `Speed ${state.speed}`,
            state.sleep ? "Sleep" : null,
            state.timerHours ? `${state.timerHours} h timer` : null,
          ]
            .filter(Boolean)
            .join(" · ");

  const chip = (active: boolean) =>
    `press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 transition-[background-color,color] duration-[var(--dur-base)] ${
      active ? "" : chipIdle
    }`;
  const activeStyle = (active: boolean) =>
    active ? { backgroundColor: accentCss, color: accentInk } : undefined;

  return (
    <li
      style={{ "--i": index } as React.CSSProperties}
      className={`animate-rise rounded-[20px] border ${cardSurface}`}
    >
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
            // Faster spin at higher speeds: 1.6 s per turn at speed 1, 0.45 s at speed 6.
            style={{ "--spin-dur": `${1.6 - ((state?.speed || 1) - 1) * 0.23}s` } as React.CSSProperties}
            className={`flex ${on ? "fan-spin" : ""}`}
          >
            <Icon name="fan" className="w-[20px] h-[20px]" />
          </span>
        </span>

        <div className="min-w-0 flex-1">
          <div className={`text-[14px] font-semibold truncate ${primaryText}`}>{fan.name}</div>
          <div className={`text-[12px] mt-0.5 truncate tabular-nums ${mutedText}`}>
            {status}
            {fan.series ? ` · ${fan.series}` : ""}
          </div>
        </div>

        <Switch
          checked={on}
          label={`${fan.name} power`}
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
    </li>
  );
};
