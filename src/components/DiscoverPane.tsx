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
        Discover Lights
      </h2>
      <p className={`text-[12px] mb-3 ${mutedText}`}>
        Scan LAN for WiZ, Yeelight, LIFX, WLED &amp; Philips Hue
      </p>

      <div className="flex flex-col gap-3">
        <div className={`rounded-2xl border px-4 py-4 ${cardSurface}`}>
          <h3 className={`text-[16px] font-semibold ${primaryText}`}>Network Discovery</h3>
          <p className={`text-[12.5px] mt-1 mb-3 ${mutedText}`}>
            Broadcast local discovery probes across all supported lighting protocols.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onScanNetwork}
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="h-[32px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer"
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
              className={`h-[32px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors ${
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

        <div className={`rounded-2xl border px-4 py-4 ${cardSurface}`}>
          <h3 className={`text-[16px] font-semibold mb-2.5 ${primaryText}`}>Add by IP Address</h3>
          <form onSubmit={submitIp} className="flex items-center gap-2">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="e.g. 192.168.1.42"
              className={`flex-1 h-[32px] px-3 rounded-xl border text-[13px] outline-none transition-colors ${
                isLight
                  ? "bg-white/80 border-black/15 text-[#141418] placeholder:text-black/40 focus:border-black/40"
                  : "bg-black/25 border-white/15 text-white placeholder:text-white/40 focus:border-white/40"
              }`}
            />
            <button
              type="submit"
              style={{ backgroundColor: accentCss, color: accentInk }}
              className="h-[32px] px-3.5 rounded-xl text-[12.5px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
            >
              Probe &amp; Add
            </button>
          </form>
        </div>

        {statusMessage && (
          <div className={`rounded-2xl border px-4 py-3 ${cardSurface}`}>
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
