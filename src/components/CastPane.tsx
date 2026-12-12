import React from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type { CastDto, SettingsDto } from "../types";
import { Icon } from "./Icons";

interface CastPaneProps {
  cast: CastDto;
  settings: SettingsDto;
  onSearch: () => void;
  onToggle: (id: string) => void;
}

const METER_DELAYS = ["0ms", "-420ms", "-180ms", "-640ms"];

export const CastPane: React.FC<CastPaneProps> = ({ cast, settings, onSearch, onToggle }) => {
  const isLight = isLightTheme(settings.themeMode);
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);

  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/72" : "text-white/72";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";
  const divider = isLight ? "border-black/[0.08]" : "border-white/[0.09]";
  const neutralBtn = isLight
    ? "bg-black/[0.07] hover:bg-black/[0.12] text-[#141418]"
    : "bg-white/[0.10] hover:bg-white/[0.17] text-white";

  const activeName = cast.devices.find((d) => d.id === cast.activeId)?.name;
  const isError =
    !!cast.message && !cast.activeId && !cast.connectingId && cast.message !== "Stopped casting";

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto limelight-scroll">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
            Cast
          </h2>
          <p className={`text-[12.5px] mt-1 ${mutedText}`}>
            {activeName
              ? `Everything you hear on this laptop is playing on ${activeName}.`
              : "Play this laptop’s sound on a Google Home or Nest speaker."}
          </p>
        </div>
        <button
          type="button"
          onClick={onSearch}
          disabled={cast.isSearching}
          className={`press h-[34px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-70 ${neutralBtn}`}
        >
          <Icon
            name="refresh"
            className={`w-[14px] h-[14px] ${cast.isSearching ? "animate-spin motion-reduce:animate-none" : ""}`}
          />
          <span>{cast.isSearching ? "Searching…" : "Search Again"}</span>
        </button>
      </div>

      <div className={`rounded-[20px] border ${cardSurface}`}>
        {cast.devices.length === 0 ? (
          <div className="px-[var(--space-card-x)] py-8 flex flex-col items-center text-center gap-2">
            <Icon name="speaker" className={`w-7 h-7 ${mutedText}`} />
            <p className={`text-[14px] font-semibold ${primaryText}`}>
              {cast.isSearching ? "Looking for speakers…" : "No speakers found"}
            </p>
            {!cast.isSearching && (
              <p className={`text-[12px] max-w-[34ch] ${mutedText}`}>
                Make sure the speaker is on and connected to the same Wi‑Fi as this laptop.
              </p>
            )}
          </div>
        ) : (
          <ul aria-label="Speakers">
            {cast.devices.map((device, i) => {
              const isActive = cast.activeId === device.id;
              const isConnecting = cast.connectingId === device.id;
              const engaged = isActive || isConnecting;
              return (
                <li
                  key={device.id}
                  style={{ "--i": i } as React.CSSProperties}
                  className={`animate-rise flex items-center gap-3.5 px-[var(--space-card-x)] py-3.5 ${
                    i > 0 ? `border-t ${divider}` : ""
                  }`}
                >
                  <span
                    key={isActive ? "on" : "off"}
                    style={
                      isActive
                        ? { backgroundColor: accentCss, color: accentInk, boxShadow: `0 4px 14px ${rgbToCss(settings.accentColor, 0.35)}` }
                        : undefined
                    }
                    className={`w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0 transition-[background-color,box-shadow] duration-[var(--dur-base)] ${
                      isActive
                        ? "animate-pop"
                        : isLight
                          ? "bg-black/[0.07] text-[#141418]/70"
                          : "bg-white/[0.10] text-white/75"
                    }`}
                  >
                    <Icon name="speaker" className="w-[18px] h-[18px]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-[14px] font-semibold truncate ${primaryText}`}>
                        {device.name}
                      </span>
                      {isActive && (
                        <span aria-hidden="true" className="flex items-end gap-[2px] h-[12px] shrink-0">
                          {METER_DELAYS.map((delay) => (
                            <span
                              key={delay}
                              style={{ backgroundColor: accentCss, animationDelay: delay }}
                              className="meter-bar w-[3px] h-full rounded-full"
                            />
                          ))}
                        </span>
                      )}
                    </div>
                    <div className={`text-[12px] mt-0.5 truncate tabular-nums ${mutedText}`}>
                      {isConnecting
                        ? "Connecting…"
                        : isActive
                          ? "Playing laptop audio"
                          : [device.model, device.ip].filter(Boolean).join(" · ")}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggle(device.id)}
                    aria-label={engaged ? `Stop casting to ${device.name}` : `Cast to ${device.name}`}
                    style={engaged ? undefined : { backgroundColor: accentCss, color: accentInk }}
                    className={`press h-[34px] min-w-[84px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90 ${
                      engaged ? neutralBtn : ""
                    }`}
                  >
                    <Icon
                      name={engaged ? "stop" : "cast"}
                      className={`w-[14px] h-[14px] ${isConnecting ? "animate-pulse motion-reduce:animate-none" : ""}`}
                    />
                    <span>{engaged ? "Stop" : "Cast"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p
        role="status"
        aria-live="polite"
        style={isError ? { color: isLight ? "#b42318" : "#ff8a80" } : undefined}
        className={`text-[12.5px] font-medium mt-3 px-1 min-h-[18px] ${isError ? "" : mutedText}`}
      >
        {cast.message ?? ""}
      </p>

      <p className={`text-[11.5px] mt-auto pt-4 px-1 leading-snug ${mutedText}`}>
        The first time you cast, Windows may ask whether Zuri can use private networks.
        Allow it so the speaker can reach the laptop. You can also cast from the tray icon.
      </p>
    </div>
  );
};
