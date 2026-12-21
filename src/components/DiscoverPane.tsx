import React, { useState } from "react";
import type { LightDto } from "../types";
import { Icon } from "./Icons";

interface DiscoverPaneProps {
  isScanning: boolean;
  isRefreshing: boolean;
  statusMessage: string | null;
  unpairedHueBridges: LightDto[];
  onScanNetwork: () => void;
  onRefreshAll: () => void;
  onAddByIp: (ip: string) => void;
  onPairHueBridge: (ip: string) => void;
}

export const DiscoverPane: React.FC<DiscoverPaneProps> = ({
  isScanning,
  isRefreshing,
  statusMessage,
  unpairedHueBridges,
  onScanNetwork,
  onRefreshAll,
  onAddByIp,
  onPairHueBridge,
}) => {
  const [ipInput, setIpInput] = useState("");

  const primaryText = "text-ink";
  const mutedText = "text-ink/80";
  const cardSurface = "surface";

  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";

  const submitIp = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ipInput.trim();
    if (!trimmed) return;
    onAddByIp(trimmed);
    setIpInput("");
  };

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto zuri-scroll">
      <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
        Add a device
      </h2>
      <p className={`text-[12.5px] mt-1 mb-5 ${mutedText}`}>
        Lights are found by scanning. Atomberg fans and Google Cast speakers and TVs on this
        Wi‑Fi show up in the list on their own.
      </p>

      <div className="flex flex-col gap-[var(--space-stack)]">
        <div className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] ${cardSurface}`}>
          <h3 className={`text-[16px] font-semibold ${primaryText}`}>Network Discovery</h3>
          <p className={`text-[12.5px] mt-1.5 mb-4 ${mutedText}`}>
            Looks for WiZ, Yeelight, LIFX, WLED, Philips Hue, Govee, Shelly, Tasmota and Kasa
            lights, and Cast and AirPlay speakers and TVs.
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
              } btn-quiet`}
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
          className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] ${cardSurface}`}
        >
          <h3 className={`text-[16px] font-semibold mb-3.5 ${primaryText}`}>Add by IP Address</h3>
          <form onSubmit={submitIp} className="flex items-center gap-2.5">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="e.g. 192.168.1.42"
              className="flex-1 h-[36px] px-3.5 rounded-xl border text-[13px] outline-none transition-colors field"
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

        {unpairedHueBridges.length > 0 && (
          <div
            style={{ "--i": 2 } as React.CSSProperties}
            className={`animate-rise rounded-card border px-[var(--space-card-x)] py-[var(--space-card-y)] flex flex-col gap-3 ${cardSurface}`}
          >
            <div>
              <h3 className={`text-[16px] font-semibold ${primaryText}`}>
                Pair Philips Hue Bridge
              </h3>
              <p className={`text-[12px] mt-1 ${mutedText}`}>
                Press the physical link button on the bridge, then click Pair to import its lights
                over CLIP v2.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {unpairedHueBridges.map((bridge) => (
                <div
                  key={bridge.ipAddress}
                  className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-ink/5 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className={`text-[13px] font-medium truncate ${primaryText}`}>
                      {bridge.displayName}
                    </div>
                    <div className={`font-mono text-[11px] ${mutedText}`}>{bridge.ipAddress}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPairHueBridge(bridge.ipAddress)}
                    style={{ backgroundColor: accentCss, color: accentInk }}
                    className="press h-[30px] px-3.5 rounded-xl text-[12px] font-semibold hover:opacity-90 cursor-pointer shrink-0"
                  >
                    Pair
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {statusMessage && (
          <div className={`animate-pop rounded-card border px-[var(--space-card-x)] py-3.5 ${cardSurface}`}>
            <p
              style={{ color: "var(--notice)" }}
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
