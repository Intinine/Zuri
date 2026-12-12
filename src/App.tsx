import React, { useEffect, useState } from "react";
import { AutomationsPane } from "./components/AutomationsPane";
import { CastPane } from "./components/CastPane";
import { FansPane } from "./components/FansPane";
import { DiscoverPane } from "./components/DiscoverPane";
import { LeftSidebar } from "./components/LeftSidebar";
import { LightDetailPane } from "./components/LightDetailPane";
import { LightSettingsModal } from "./components/LightSettingsModal";
import { SettingsPane } from "./components/SettingsPane";
import { TitleBar } from "./components/TitleBar";
import { isLightTheme, rgbToHex, windowSurfaceColor } from "./lib/color";
import { api } from "./lib/tauri";
import type { AppSnapshot, NavTab, Rgb, SettingsPatch } from "./types";

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("lights");
  const [lightSettingsOpen, setLightSettingsOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [systemPrefersLight, setSystemPrefersLight] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersLight(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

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
      <div className="w-full h-full rounded-[8px] bg-[#0c0d12]/80 flex items-center justify-center text-white/70 text-sm">
        Loading Zuri…
      </div>
    );
  }

  const { lights, settings, selectedIp, isScanning, isRefreshing, statusMessage, iconKinds } = snapshot;
  const selectedLight =
    lights.find((l) => l.ipAddress === selectedIp) ?? lights[0] ?? null;

  const isLight = isLightTheme(settings.themeMode, systemPrefersLight);
  const surfaceColor = windowSurfaceColor(settings, systemPrefersLight);
  const accentHex = rgbToHex(settings.accentColor);

  const handleSelectOnly = async (ip: string) => {
    const next = await api.toggleLight(ip, true);
    setSnapshot(next);
    setActiveTab("lights");
  };

  const handleTogglePower = async (ip: string, isOn: boolean) => {
    const next = await api.setLightPower(ip, isOn);
    setSnapshot(next);
  };

  const handleToggleRoomPower = async (room: string, isOn: boolean) => {
    const next = await api.setRoomPower(room, isOn);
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
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            lights: prev.lights.map((l) =>
              l.ipAddress === ip
                ? { ...l, colorTemperature: kelvin, currentMode: "Temperature" }
                : l
            ),
          }
        : prev
    );
    const next = await api.setLightTemperature(ip, kelvin);
    setSnapshot(next);
  };

  const handleRgbChange = async (ip: string, rgb: Rgb) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            lights: prev.lights.map((l) =>
              l.ipAddress === ip
                ? { ...l, color: rgb, activeColor: rgb, currentMode: "Color" }
                : l
            ),
          }
        : prev
    );
    const next = await api.setLightRgb(ip, rgb.r, rgb.g, rgb.b);
    setSnapshot(next);
  };

  const handleSavePreset = async (rgb: Rgb) => {
    const next = await api.savePresetColor(rgb.r, rgb.g, rgb.b);
    setSnapshot(next);
  };

  const handleRemovePreset = async (rgb: Rgb) => {
    const next = await api.removePresetColor(rgb.r, rgb.g, rgb.b);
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
      } ${maximized ? "rounded-none" : "rounded-[8px]"}`}
    >
      {/* Subtle lower-half contrast scrim on acrylic background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: isLight
            ? "linear-gradient(to bottom, transparent 42%, rgba(235, 238, 246, 0.34) 100%)"
            : "linear-gradient(to bottom, transparent 42%, rgba(6, 7, 12, 0.34) 100%)",
        }}
      />

      <TitleBar
        isLight={isLight}
        maximized={maximized}
        onMinimize={() => void api.minimizeWindow()}
        onToggleMaximize={() => void handleToggleMaximize()}
        onClose={() => void api.closeWindow()}
      />

      {/* Compact responsive 2-column content area */}
      <div className="relative z-10 flex-1 min-h-0 px-[var(--space-pane-x)] pb-[var(--space-pane-bottom)] pt-1.5 flex">
        <LeftSidebar
          lights={lights}
          selectedIp={selectedLight?.ipAddress ?? null}
          activeTab={activeTab}
          settings={settings}
          onSelectTab={setActiveTab}
          onTogglePower={handleTogglePower}
          onToggleRoomPower={handleToggleRoomPower}
          onSelectOnly={handleSelectOnly}
        />

        {/* Vertical divider */}
        <div
          className={`w-[1px] shrink-0 mx-[clamp(16px,2vw,28px)] my-2 ${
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
              onSavePreset={handleSavePreset}
              onRemovePreset={handleRemovePreset}
              onUpdateLightMeta={(ip, customName, room, iconType) => {
                void api
                  .updateLightSettings(ip, customName, room, iconType)
                  .then(setSnapshot);
              }}
              onPulseLight={(ip) => void api.pulseLight(ip)}
              onRemoveLight={(ip) => {
                void api.removeLight(ip).then(setSnapshot);
              }}
              onOpenLightSettings={() => setLightSettingsOpen(true)}
            />
          )}
          {activeTab === "fans" && (
            <FansPane
              fans={snapshot.fans}
              settings={settings}
              onCommand={(id, command) => api.fanCommand(id, command).then(setSnapshot)}
            />
          )}
          {activeTab === "automations" && <AutomationsPane settings={settings} />}
          {activeTab === "cast" && (
            <CastPane
              cast={snapshot.cast}
              settings={settings}
              onSearch={() => void api.castSearch().then(setSnapshot)}
              onToggle={(id) => void api.castToggle(id).then(setSnapshot).catch(console.error)}
            />
          )}
          {activeTab === "discover" && (
            <DiscoverPane
              isScanning={isScanning}
              isRefreshing={isRefreshing}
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
              demoLocked={snapshot.demoLocked}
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
