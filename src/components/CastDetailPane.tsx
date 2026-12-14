import React from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import { castIcon, castKindLabel } from "../lib/devices";
import type { CastDeviceDto, CastDto, SettingsDto } from "../types";
import { DeviceDetailHeader } from "./DeviceDetailHeader";
import { Icon } from "./Icons";

interface CastDetailPaneProps {
  device: CastDeviceDto;
  cast: CastDto;
  settings: SettingsDto;
  onToggle: (id: string) => void;
  onUpdateMeta: (id: string, customName: string, room: string, iconType: string) => void;
  onOpenSettings: () => void;
}

const METER_DELAYS = ["0ms", "-420ms", "-180ms", "-640ms"];

/** One Google Cast speaker, group or TV: cast this laptop's sound to it, or stop. */
export const CastDetailPane: React.FC<CastDetailPaneProps> = ({
  device,
  cast,
  settings,
  onToggle,
  onUpdateMeta,
  onOpenSettings,
}) => {
  const isLight = isLightTheme(settings.themeMode);
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);

  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/72" : "text-white/72";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";
  const neutralBtn = isLight
    ? "bg-black/[0.07] hover:bg-black/[0.12] text-[#141418]"
    : "bg-white/[0.10] hover:bg-white/[0.17] text-white";

  const isActive = cast.activeId === device.id;
  const isConnecting = cast.connectingId === device.id;
  const engaged = isActive || isConnecting;
  const otherActive = !engaged
    ? cast.devices.find((d) => d.id === cast.activeId || d.id === cast.connectingId)
    : undefined;
  // Only show the controller's message when it is about this device.
  const message = engaged || (!cast.activeId && !cast.connectingId) ? cast.message : null;
  const isError = !!message && !engaged && message !== "Stopped casting";

  const deviceIcon = device.iconType || castIcon(device);

  return (
    <div className="h-full flex flex-col gap-[var(--space-stack)] p-1 pr-1.5 overflow-y-auto limelight-scroll">
      <DeviceDetailHeader
        deviceKey={`cast:${device.id}`}
        displayName={device.displayName}
        room={device.room}
        subtitle={[castKindLabel(device), device.model, device.ip].filter(Boolean).join(" · ")}
        settings={settings}
        infoItems={[
          { label: "IP", value: device.ip, mono: true },
          { label: "Type", value: castKindLabel(device) },
          { label: "Model", value: device.model || "—" },
          { label: "ID", value: device.id, mono: true },
        ]}
        onRename={(nextName) => onUpdateMeta(device.id, nextName, device.room, deviceIcon)}
        onMoveRoom={(nextRoom) => onUpdateMeta(device.id, device.displayName, nextRoom, deviceIcon)}
        onOpenSettings={onOpenSettings}
      />

      <div className={`animate-rise rounded-[20px] border ${cardSurface}`}>
        <div className="flex items-center gap-3.5 px-[var(--space-card-x)] py-[var(--space-card-y)]">
          <span
            key={isActive ? "on" : "off"}
            style={
              isActive
                ? {
                    backgroundColor: accentCss,
                    color: accentInk,
                    boxShadow: `0 4px 14px ${rgbToCss(settings.accentColor, 0.35)}`,
                  }
                : undefined
            }
            className={`w-[44px] h-[44px] rounded-full flex items-center justify-center shrink-0 transition-[background-color,box-shadow] duration-[var(--dur-base)] ${
              isActive
                ? "animate-pop"
                : isLight
                  ? "bg-black/[0.07] text-[#141418]/70"
                  : "bg-white/[0.10] text-white/75"
            }`}
          >
            <Icon name={deviceIcon} className="w-[20px] h-[20px]" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`text-[14px] font-semibold ${primaryText}`}>
                {isConnecting ? "Connecting…" : isActive ? "Playing laptop audio" : "Not casting"}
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
            <div className={`text-[12px] mt-0.5 ${mutedText}`}>
              {engaged
                ? "Everything you hear on this laptop plays here."
                : otherActive
                  ? `Casting moves here from ${otherActive.name}.`
                  : "Play everything this laptop plays on it."}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggle(device.id)}
            aria-label={engaged ? `Stop casting to ${device.displayName}` : `Cast to ${device.displayName}`}
            style={engaged ? undefined : { backgroundColor: accentCss, color: accentInk }}
            className={`press h-[36px] min-w-[92px] px-4 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90 ${
              engaged ? neutralBtn : ""
            }`}
          >
            <Icon
              name={engaged ? "stop" : "cast"}
              className={`w-[14px] h-[14px] ${isConnecting ? "animate-pulse motion-reduce:animate-none" : ""}`}
            />
            <span>{engaged ? "Stop" : "Cast"}</span>
          </button>
        </div>
      </div>

      <p
        role="status"
        aria-live="polite"
        style={isError ? { color: isLight ? "#b42318" : "#ff8a80" } : undefined}
        className={`text-[12.5px] font-medium mt-3 px-1 min-h-[18px] ${isError ? "" : mutedText}`}
      >
        {message ?? ""}
      </p>

      <p className={`text-[11.5px] mt-auto pt-4 px-1 leading-snug ${mutedText}`}>
        The first time you cast, Windows may ask whether Zuri can use private networks.
        Allow it so the {device.kind === "tv" ? "TV" : "speaker"} can reach the laptop. You can
        also cast from the tray icon.
      </p>
    </div>
  );
};
