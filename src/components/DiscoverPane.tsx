import React, { useState } from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type { SettingsDto } from "../types";
import { Icon } from "./Icons";

interface DiscoverPaneProps {
  isScanning: boolean;
  isRefreshing: boolean;
  statusMessage: string | null;
  settings: SettingsDto;
  onScanNetwork: () => void;
  onRefreshAll: () => void;
  onAddByIp: (ip: string) => void;
}

export const DiscoverPane: React.FC<DiscoverPaneProps> = ({
  isScanning,
  isRefreshing,
  statusMessage,
  settings,
  onScanNetwork,
  onRefreshAll,
  onAddByIp,
}) => {
  const [ipInput, setIpInput] = useState("");
  const isLight = isLightTheme(settings.themeMode);

  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/80" : "text-white/82";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";

  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);

  const submitIp = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ipInput.trim();
    if (!trimmed) return;
    onAddByIp(trimmed);
    setIpInput("");
  };

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto limelight-scroll">
      <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
        Add a device
      </h2>
      <p className={`text-[12.5px] mt-1 mb-5 ${mutedText}`}>
        Lights are found by scanning. Atomberg fans and Google Cast speakers and TVs on this
        Wi‑Fi show up in the list on their own.
      </p>

      <div className="flex flex-col gap-[var(--space-stack)]">
        <div className={`animate-rise rounded-[20px] border px-[var(--space-card-x)] py-[var(--space-card-y)] ${cardSurface}`}>
          <h3 className={`text-[16px] font-semibold ${primaryText}`}>Network Discovery</h3>
          <p className={`text-[12.5px] mt-1.5 mb-4 ${mutedText}`}>
            Looks for WiZ, Yeelight, LIFX, WLED and Philips Hue lights, and Cast speakers and TVs.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onScanNetwork}
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="press h-[36px] px-4 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
            >
              <Icon
                name="search"
                className={`w-[14px] h-[14px] ${isScanning ? "animate-pulse" : ""}`}
              />
              <span>{isScanning ? "Scanning..." : "Scan Network"}</span>
            </button>
            <button
              type="button"
              disabled={isRefreshing}
              onClick={onRefreshAll}
              className={`press h-[36px] px-4 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 ${
                isRefreshing ? "opacity-70 cursor-default" : "cursor-pointer"
              } ${
                isLight
                  ? "bg-black/[0.08] hover:bg-black/[0.14] text-[#141418]"
                  : "bg-white/[0.12] hover:bg-white/[0.20] text-white"
              }`}
            >
              <Icon
                name="refresh"
                className={`w-[14px] h-[14px] ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
              />
              <span>{isRefreshing ? "Refreshing..." : "Refresh All"}</span>
            </button>
          </div>
        </div>

        <div
          style={{ "--i": 1 } as React.CSSProperties}
          className={`animate-rise rounded-[20px] border px-[var(--space-card-x)] py-[var(--space-card-y)] ${cardSurface}`}
        >
          <h3 className={`text-[16px] font-semibold mb-3.5 ${primaryText}`}>Add by IP Address</h3>
          <form onSubmit={submitIp} className="flex items-center gap-2.5">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="e.g. 192.168.1.42"
              className={`flex-1 h-[36px] px-3.5 rounded-xl border text-[13px] outline-none transition-colors ${
                isLight
                  ? "bg-white/80 border-black/15 text-[#141418] placeholder:text-black/40 focus:border-black/40"
                  : "bg-black/25 border-white/15 text-white placeholder:text-white/40 focus:border-white/40"
              }`}
            />
            <button
              type="submit"
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="press h-[36px] px-4 rounded-xl text-[12.5px] font-semibold hover:opacity-90 cursor-pointer"
            >
              Probe &amp; Add
            </button>
          </form>
        </div>

        {statusMessage && (
          <div className={`animate-pop rounded-[20px] border px-[var(--space-card-x)] py-3.5 ${cardSurface}`}>
            <p
              style={{ color: isLight ? "#141418" : accentCss }}
              className="text-[13px] font-medium"
            >
              {statusMessage}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
