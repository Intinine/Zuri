import React, { useEffect, useState } from "react";
import { AutomationsPane } from "./components/AutomationsPane";
import { DiscoverPane } from "./components/DiscoverPane";
import { LeftSidebar } from "./components/LeftSidebar";
import { LightDetailPane } from "./components/LightDetailPane";
import { LightSettingsModal } from "./components/LightSettingsModal";
import { SettingsPane } from "./components/SettingsPane";
import { TitleBar } from "./components/TitleBar";
import { isLightTheme, rgbToHex, windowSurfaceColor } from "./lib/color";
import { isMac } from "./lib/platform";
import { api } from "./lib/tauri";
import type { AppSnapshot, NavTab, Rgb, SettingsPatch } from "./types";

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("lights");
  const [lightSettingsOpen, setLightSettingsOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    api.getSnapshot().then(setSnapshot).catch(console.error);
    api
      .onStateChange((next) => setSnapshot(next))
      .then((fn) => {
        unlisten = fn;
      })
      .catch(console.error);

    const syncMax = () => {
      api.isWindowMaximized().then(setMaximized).catch(() => {});
    };
    syncMax();
    window.addEventListener("resize", syncMax);
    return () => {
      window.removeEventListener("resize", syncMax);
      if (unlisten) unlisten();
    };
  }, []);

  if (!snapshot) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center text-white/70 text-sm ${
          isMac ? "" : "rounded-[8px] bg-[#0c0d12]/80"
        }`}
      >
        Loading Limelight...
      </div>
    );
  }

  const { lights, settings, selectedIp, isScanning, statusMessage, iconKinds } = snapshot;
  const selectedLight =
    lights.find((l) => l.ipAddress === selectedIp) ?? lights[0] ?? null;

  const isLight = isLightTheme(settings.themeMode);
  // On macOS the tinted surface is drawn natively by wgpu (Metal) behind the
  // transparent webview, over AppKit's material, so the page paints none.
  const surfaceColor = isMac ? "transparent" : windowSurfaceColor(settings);
  const accentHex = rgbToHex(settings.accentColor);

  const handleToggleAndSelect = async (ip: string) => {
    const next = await api.toggleLight(ip, false);
    setSnapshot(next);
    setActiveTab("lights");
  };

  const handleSelectOnly = async (ip: string) => {
    const next = await api.toggleLight(ip, true);
    setSnapshot(next);
    setActiveTab("lights");
  };

  const handleTogglePower = async (ip: string, isOn: boolean) => {
    const next = await api.setLightPower(ip, isOn);
    setSnapshot(next);
  };

  const handleBrightnessChange = async (ip: string, brightness: number) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            lights: prev.lights.map((l) =>
              l.ipAddress === ip ? { ...l, brightness } : l
            ),
          }
        : prev
    );
    const next = await api.setLightBrightness(ip, brightness);
    setSnapshot(next);
  };

  const handleTemperatureChange = async (ip: string, kelvin: number) => {
    const next = await api.setLightTemperature(ip, kelvin);
    setSnapshot(next);
  };

  const handleRgbChange = async (ip: string, rgb: Rgb) => {
    const next = await api.setLightRgb(ip, rgb.r, rgb.g, rgb.b);
    setSnapshot(next);
  };

  const handleUpdateSettings = async (patch: SettingsPatch) => {
    const next = await api.updateSettings(patch);
    setSnapshot(next);
  };

  const handleToggleMaximize = async () => {
    const next = await api.toggleMaximizeWindow();
    setMaximized(next);
  };

  return (
    <div
      style={
        {
          backgroundColor: surfaceColor,
          "--accent-color": accentHex,
        } as React.CSSProperties
      }
      className={`relative w-full h-full flex flex-col overflow-hidden transition-colors duration-200 ${
        isLight ? "theme-light" : ""
      } ${maximized || isMac ? "rounded-none" : "rounded-[8px]"}`}
    >
      <TitleBar
        isLight={isLight}
        maximized={maximized}
        onMinimize={() => void api.minimizeWindow()}
        onToggleMaximize={() => void handleToggleMaximize()}
        onClose={() => void api.closeWindow()}
      />

      {/* Compact responsive 2-column content area */}
      <div className="flex-1 min-h-0 px-[clamp(14px,2vw,24px)] pb-[clamp(12px,1.8vh,20px)] pt-0.5 flex">
        <LeftSidebar
          lights={lights}
          selectedIp={selectedLight?.ipAddress ?? null}
          activeTab={activeTab}
          settings={settings}
          onSelectTab={setActiveTab}
          onToggleAndSelect={handleToggleAndSelect}
          onSelectOnly={handleSelectOnly}
        />

        {/* Vertical divider */}
        <div
          className={`w-[1px] shrink-0 mx-[clamp(10px,1.4vw,18px)] my-1.5 ${
            isLight ? "bg-black/[0.11]" : "bg-white/[0.14]"
          }`}
        />

        {/* Right column */}
        <div key={activeTab} className="flex-1 min-w-0 h-full animate-tab-enter">
          {activeTab === "lights" && (
            <LightDetailPane
              light={selectedLight}
              settings={settings}
              onTogglePower={handleTogglePower}
              onBrightnessChange={handleBrightnessChange}
              onTemperatureChange={handleTemperatureChange}
              onRgbChange={handleRgbChange}
              onOpenLightSettings={() => setLightSettingsOpen(true)}
            />
          )}
          {activeTab === "automations" && <AutomationsPane settings={settings} />}
          {activeTab === "discover" && (
            <DiscoverPane
              isScanning={isScanning}
              statusMessage={statusMessage}
              settings={settings}
              onScanNetwork={() => void api.scanNetwork().then(setSnapshot)}
              onRefreshAll={() => void api.refreshAll().then(setSnapshot)}
              onAddByIp={(ip) => void api.addLightByIp(ip).then(setSnapshot)}
            />
          )}
          {activeTab === "settings" && (
            <SettingsPane
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onAddRoom={(name) => void api.addRoom(name).then(setSnapshot)}
              onRemoveRoom={(name) => void api.removeRoom(name).then(setSnapshot)}
            />
          )}
        </div>
      </div>

      {lightSettingsOpen && selectedLight && (
        <LightSettingsModal
          light={selectedLight}
          iconKinds={iconKinds}
          settings={settings}
          onClose={() => setLightSettingsOpen(false)}
          onApply={(ip, customName, room, iconType) => {
            void api.updateLightSettings(ip, customName, room, iconType).then((next) => {
              setSnapshot(next);
              setLightSettingsOpen(false);
            });
          }}
          onPulse={(ip) => void api.pulseLight(ip)}
          onReboot={(ip) => void api.rebootLight(ip)}
          onRemove={(ip) => {
            void api.removeLight(ip).then((next) => {
              setSnapshot(next);
              setLightSettingsOpen(false);
            });
          }}
        />
      )}
    </div>
  );
};

export default App;
