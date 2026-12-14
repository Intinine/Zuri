import React, { useEffect, useState } from "react";
import { AutomationsPane } from "./components/AutomationsPane";
import { CastDetailPane } from "./components/CastDetailPane";
import { DiscoverPane } from "./components/DiscoverPane";
import { FanDetailPane } from "./components/FanDetailPane";
import { LeftSidebar } from "./components/LeftSidebar";
import { LightDetailPane } from "./components/LightDetailPane";
import { LightSettingsModal, type DeviceSettingsTarget } from "./components/LightSettingsModal";
import { SettingsPane } from "./components/SettingsPane";
import { TitleBar } from "./components/TitleBar";
import { isLightTheme, rgbToHex, windowSurfaceColor } from "./lib/color";
import { isMac } from "./lib/platform";
import { api } from "./lib/tauri";
import type { AppSnapshot, DeviceSelection, NavTab, Rgb, SettingsPatch } from "./types";

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("devices");
  const [selectionChoice, setSelectionChoice] = useState<DeviceSelection | null>(null);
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
      <div
        className={`w-full h-full flex items-center justify-center text-white/70 text-sm ${
          isMac ? "" : "rounded-[8px] bg-[#0c0d12]/80"
        }`}
      >
        Loading ZURI…
      </div>
    );
  }

  const { lights, settings, isScanning, isRefreshing, statusMessage, iconKinds, fans, cast } =
    snapshot;

  // The chosen device, or the first one there is when it went away (or nothing was chosen).
  const stillThere = (sel: DeviceSelection | null): sel is DeviceSelection => {
    if (!sel) return false;
    if (sel.kind === "add") return true;
    if (sel.kind === "light") return lights.some((l) => l.ipAddress === sel.id);
    if (sel.kind === "fan") return fans.fans.some((f) => f.id === sel.id);
    return cast.devices.some((d) => d.id === sel.id);
  };
  const selection: DeviceSelection = stillThere(selectionChoice)
    ? selectionChoice
    : lights[0]
      ? { kind: "light", id: lights[0].ipAddress }
      : fans.fans[0]
        ? { kind: "fan", id: fans.fans[0].id }
        : cast.devices[0]
          ? { kind: "cast", id: cast.devices[0].id }
          : { kind: "add" };
  const selectedLight =
    selection.kind === "light" ? (lights.find((l) => l.ipAddress === selection.id) ?? null) : null;
  const selectedFan =
    selection.kind === "fan" ? fans.fans.find((f) => f.id === selection.id) : undefined;
  const selectedCast =
    selection.kind === "cast" ? cast.devices.find((d) => d.id === selection.id) : undefined;

  const isLight = isLightTheme(settings.themeMode, systemPrefersLight);
  // On macOS the tinted surface is drawn natively by wgpu (Metal) behind the
  // transparent webview, over AppKit's material, so the page paints none.
  const surfaceColor = isMac ? "transparent" : windowSurfaceColor(settings, systemPrefersLight);
  const accentHex = rgbToHex(settings.accentColor);

  const handleSelect = (next: DeviceSelection) => {
    setSelectionChoice(next);
    if (next.kind === "light") void api.selectLight(next.id).then(setSnapshot);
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
      } ${maximized || isMac ? "rounded-none" : "rounded-[8px]"}`}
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
          fans={fans.fans}
          cast={cast}
          selection={selection}
          activeTab={activeTab}
          settings={settings}
          onSelectTab={setActiveTab}
          onSelect={handleSelect}
          onTogglePower={handleTogglePower}
          onToggleRoomPower={handleToggleRoomPower}
          onFanCommand={(id, command) =>
            void api.fanCommand(id, command).then(setSnapshot).catch(console.error)
          }
          onCastToggle={(id) => void api.castToggle(id).then(setSnapshot).catch(console.error)}
        />

        {/* Vertical divider */}
        <div
          className={`w-[1px] shrink-0 mx-[clamp(16px,2vw,28px)] my-2 ${
            isLight ? "bg-black/[0.11]" : "bg-white/[0.14]"
          }`}
        />

        {/* Right column */}
        <div
          key={activeTab === "devices" ? `devices:${selection.kind}` : activeTab}
          className="flex-1 min-w-0 h-full animate-tab-enter"
        >
          {activeTab === "devices" && selection.kind === "light" && (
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
          {activeTab === "devices" && selectedFan && (
            <FanDetailPane
              fan={selectedFan}
              settings={settings}
              onCommand={(id, command) => api.fanCommand(id, command).then(setSnapshot)}
              onUpdateMeta={(id, customName, room, iconType) => {
                void api
                  .updateDeviceSettings("fan", id, customName, room, iconType)
                  .then(setSnapshot);
              }}
              onOpenSettings={() => setLightSettingsOpen(true)}
            />
          )}
          {activeTab === "devices" && selectedCast && (
            <CastDetailPane
              device={selectedCast}
              cast={cast}
              settings={settings}
              onToggle={(id) => void api.castToggle(id).then(setSnapshot).catch(console.error)}
              onUpdateMeta={(id, customName, room, iconType) => {
                void api
                  .updateDeviceSettings("cast", id, customName, room, iconType)
                  .then(setSnapshot);
              }}
              onOpenSettings={() => setLightSettingsOpen(true)}
            />
          )}
          {activeTab === "devices" && selection.kind === "add" && (
            <DiscoverPane
              isScanning={isScanning || cast.isSearching}
              isRefreshing={isRefreshing}
              statusMessage={statusMessage}
              settings={settings}
              onScanNetwork={() => {
                void api.castSearch().then(setSnapshot);
                void api.scanNetwork().then(setSnapshot);
              }}
              onRefreshAll={() => void api.refreshAll().then(setSnapshot)}
              onAddByIp={(ip) => void api.addLightByIp(ip).then(setSnapshot)}
            />
          )}
          {activeTab === "automations" && (
            <AutomationsPane
              settings={settings}
              lights={lights}
              fans={fans.fans}
              castDevices={cast.devices}
              onSave={(automation) => api.saveAutomation(automation).then(setSnapshot)}
              onDelete={(id) => void api.deleteAutomation(id).then(setSnapshot)}
              onRun={(id) => api.runAutomation(id)}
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

      {lightSettingsOpen && (() => {
        const settingsTarget: DeviceSettingsTarget | null = selectedLight
          ? { kind: "light", light: selectedLight }
          : selectedFan
            ? { kind: "fan", fan: selectedFan }
            : selectedCast
              ? { kind: "cast", device: selectedCast }
              : null;
        if (!settingsTarget) return null;
        return (
          <LightSettingsModal
            target={settingsTarget}
            iconKinds={iconKinds}
            settings={settings}
            onClose={() => setLightSettingsOpen(false)}
            onApply={(customName, room, iconType) => {
              const req =
                settingsTarget.kind === "light"
                  ? api.updateLightSettings(
                      settingsTarget.light.ipAddress,
                      customName,
                      room,
                      iconType
                    )
                  : settingsTarget.kind === "fan"
                    ? api.updateDeviceSettings(
                        "fan",
                        settingsTarget.fan.id,
                        customName,
                        room,
                        iconType
                      )
                    : api.updateDeviceSettings(
                        "cast",
                        settingsTarget.device.id,
                        customName,
                        room,
                        iconType
                      );
              void req.then((next) => {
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
        );
      })()}
    </div>
  );
};

export default App;
