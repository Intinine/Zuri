import React from "react";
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
  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";

  const primaryText = "text-ink";
  const mutedText = "text-ink/72";
  const cardSurface = "surface";
  const neutralBtn = "btn-quiet";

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
  const isAirPlay = device.protocol === "airplay";
  const protocolLabel = isAirPlay ? "AirPlay" : "Google Cast";
  const raopEt = (device.raopEncryption ?? "").trim();
  const airplayEncryptedOnly =
    isAirPlay && raopEt.length > 0 && !raopEt.split(",").some((p) => p.trim() === "0");

  return (
    <div className="h-full flex flex-col gap-[var(--space-stack)] p-1 pr-1.5 overflow-y-auto zuri-scroll">
      <DeviceDetailHeader
        deviceKey={`cast:${device.id}`}
        displayName={device.displayName}
        room={device.room}
        subtitle={[protocolLabel, castKindLabel(device), device.model, device.ip].filter(Boolean).join(" · ")}
        settings={settings}
        infoItems={[
          { label: "Protocol", value: protocolLabel },
          { label: "IP", value: device.ip, mono: true },
          { label: "Type", value: castKindLabel(device) },
          { label: "Model", value: device.model || "—" },
          ...(isAirPlay && raopEt ? [{ label: "Encryption", value: `et=${raopEt}`, mono: true }] : []),
          { label: "ID", value: device.id, mono: true },
        ]}
        onRename={(nextName) => onUpdateMeta(device.id, nextName, device.room, deviceIcon)}
        onMoveRoom={(nextRoom) => onUpdateMeta(device.id, device.displayName, nextRoom, deviceIcon)}
        onOpenSettings={onOpenSettings}
      />

      <div className={`animate-rise rounded-card border ${cardSurface}`}>
        <div className="flex items-center gap-3.5 px-[var(--space-card-x)] py-[var(--space-card-y)]">
          <span
            key={isActive ? "on" : "off"}
            style={
              isActive
                ? {
                    backgroundColor: accentCss,
                    color: accentInk,
                    boxShadow: `0 4px 14px color-mix(in srgb, var(--accent-color) 35%, transparent)`,
                  }
                : undefined
            }
            className={`w-[44px] h-[44px] rounded-full flex items-center justify-center shrink-0 transition-[background-color,box-shadow] duration-[var(--dur-base)] ${
              isActive
                ? "animate-pop"
                : "bg-wash text-ink/70"
            }`}
          >
            <Icon name={deviceIcon} className="w-[20px] h-[20px]" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[14px] font-semibold ${primaryText}`}>
                {isConnecting ? "Connecting…" : isActive ? "Playing laptop audio" : "Not casting"}
              </span>
              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-wash text-ink/80">
                {protocolLabel}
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

      {airplayEncryptedOnly && (
        <p
          role="note"
          className={`text-[12px] px-3 py-2 rounded-pop border ${cardSurface} ${primaryText}`}
        >
          This AirPlay receiver requires encrypted pairing (<code>et={raopEt}</code>), which Zuri
          does not support yet.
        </p>
      )}

      <p
        role="status"
        aria-live="polite"
        style={isError ? { color: "var(--danger)" } : undefined}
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
