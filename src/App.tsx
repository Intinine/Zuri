import React, { useCallback, useEffect, useRef, useState } from "react";
import { AutomationsPane } from "./components/AutomationsPane";
import { BottomNavBar } from "./components/BottomNavBar";
import { CastDetailPane } from "./components/CastDetailPane";
import { DevicesPane } from "./components/DevicesPane";
import { DiscoverPane } from "./components/DiscoverPane";
import { FanDetailPane } from "./components/FanDetailPane";
import { LightDetailPane } from "./components/LightDetailPane";
import { LightSettingsModal, type DeviceSettingsTarget } from "./components/LightSettingsModal";
import { Icon } from "./components/Icons";
import { SettingsPane } from "./components/SettingsPane";
import { TitleBar } from "./components/TitleBar";
import { SwissField } from "./components/SwissField";
import { windowSurfaceColor } from "./lib/color";
import { isMac } from "./lib/platform";
import { CAST_GLOW, FAN_GLOW, rootTheme } from "./lib/theme";
import { api } from "./lib/tauri";
import type { AppSnapshot, DeviceSelection, NavTab, Rgb, SettingsPatch, UpdateStateDto } from "./types";

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("devices");
  /** The device (or Add device) panel open over the list. */
  const [opened, setOpened] = useState<DeviceSelection | null>(null);
  /** What was pressed to open it: the panel grows from here, and focus returns here. */
  const openerRef = useRef<HTMLElement | null>(null);
  const openerBox = useRef<DOMRect | null>(null);
  const growFromOpener = useCallback((panel: HTMLDivElement | null) => {
    const from = openerBox.current;
    const frame = panel?.parentElement?.getBoundingClientRect();
    if (!panel || !from || !frame) return;
    const x = from.left + from.width / 2 - frame.left - panel.offsetLeft;
    const y = from.top + from.height / 2 - frame.top - panel.offsetTop;
    panel.style.transformOrigin = `${x}px ${y}px`;
  }, []);
  const [lightSettingsOpen, setLightSettingsOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateStateDto | null>(null);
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
    let unlistenUpdate: (() => void) | undefined;
    api.getSnapshot().then(setSnapshot).catch(console.error);
    api.getUpdateState().then(setUpdateState).catch(console.error);
    api
      .onStateChange((next) => setSnapshot(next))
      .then((fn) => {
        unlisten = fn;
      })
      .catch(console.error);
    api
      .onUpdateState((next) => setUpdateState(next))
      .then((fn) => {
        unlistenUpdate = fn;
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
      if (unlistenUpdate) unlistenUpdate();
    };
  }, []);

  const closePanel = useCallback(() => {
    setOpened(null);
    setLightSettingsOpen(false);
    requestAnimationFrame(() => openerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!opened || activeTab !== "devices" || snapshot?.settings.twoPaneLayout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape closes the innermost thing first: a menu, dialog or rename box, then the panel.
      if (e.key !== "Escape" || e.target instanceof HTMLInputElement) return;
      if (document.querySelector("[role=dialog], [role=menu]")) return;
      closePanel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [opened, activeTab, snapshot?.settings.twoPaneLayout, closePanel]);

  useEffect(() => {
    if (!snapshot || !opened) return;
    const exists =
      opened.kind === "add" ||
      (opened.kind === "light"
        ? snapshot.lights.some((l) => l.ipAddress === opened.id)
        : opened.kind === "fan"
          ? snapshot.fans.fans.some((f) => f.id === opened.id)
          : snapshot.cast.devices.some((d) => d.id === opened.id));
    if (!exists) {
      setOpened(null);
      setLightSettingsOpen(false);
    }
  }, [snapshot, opened]);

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
  const twoPane = settings.twoPaneLayout;

  const stillThere = (sel: DeviceSelection): boolean => {
    if (sel.kind === "add") return true;
    if (sel.kind === "light") return lights.some((l) => l.ipAddress === sel.id);
    if (sel.kind === "fan") return fans.fans.some((f) => f.id === sel.id);
    return cast.devices.some((d) => d.id === sel.id);
  };
  const fallbackSelection: DeviceSelection = (() => {
    if (snapshot.selectedIp && lights.some((l) => l.ipAddress === snapshot.selectedIp)) {
      return { kind: "light", id: snapshot.selectedIp };
    }
    if (lights.length > 0) return { kind: "light", id: lights[0].ipAddress };
    if (fans.fans.length > 0) return { kind: "fan", id: fans.fans[0].id };
    if (cast.devices.length > 0) return { kind: "cast", id: cast.devices[0].id };
    return { kind: "add" };
  })();
  // In single-pane mode a removed device closes its panel; in two-pane mode fall back to another device.
  const resolvedDevice = opened && stillThere(opened) ? opened : twoPane ? fallbackSelection : null;
  const selection = activeTab === "devices" ? resolvedDevice : null;
  const selectedLight =
    selection?.kind === "light" ? (lights.find((l) => l.ipAddress === selection.id) ?? null) : null;
  const selectedFan =
    selection?.kind === "fan" ? fans.fans.find((f) => f.id === selection.id) : undefined;
  const selectedCast =
    selection?.kind === "cast" ? cast.devices.find((d) => d.id === selection.id) : undefined;

  // The open device's colour while it is on; Poster paints its panel with it.
  const glow = selectedLight?.isOn
    ? selectedLight.activeColor
    : selectedFan?.state?.power
      ? FAN_GLOW
      : selectedCast && cast.activeId === selectedCast.id
        ? CAST_GLOW
        : null;
  const theme = rootTheme(settings, activeTab, systemPrefersLight, glow);
  const { glass, isLight } = theme;
  // On macOS the tinted surface is drawn natively by wgpu (Metal) behind the
  // transparent webview, over AppKit's material, so the page paints none.
  const surfaceColor = !glass
    ? "var(--ground)"
    : isMac
      ? "transparent"
      : windowSurfaceColor(settings, systemPrefersLight);

  const openPanel = (next: DeviceSelection, openerEl?: HTMLElement | null) => {
    const opener =
      openerEl ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    openerRef.current = opener;
    openerBox.current = opener?.getBoundingClientRect() ?? null;
    setOpened(next);
    setActiveTab("devices");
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

  const handleSceneChange = async (ip: string, sceneId: number) => {
    const scene = snapshot.scenes.find((s) => s.id === sceneId);
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            lights: prev.lights.map((l) =>
              l.ipAddress === ip
                ? {
                    ...l,
                    isOn: true,
                    currentSceneId: sceneId,
                    currentMode: "Scene",
                    color: scene ? scene.color : l.color,
                    activeColor: scene ? scene.color : l.activeColor,
                  }
                : l
            ),
          }
        : prev
    );
    const next = await api.setLightScene(ip, sceneId);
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

  const nav = (
    <BottomNavBar
      activeTab={activeTab}
      theme={settings.theme}
      counts={{
        devices: lights.length + fans.fans.length + cast.devices.length,
        automations: settings.automations.length,
      }}
      onChange={(tab) => {
        if (!twoPane) setOpened(null);
        setActiveTab(tab);
      }}
    />
  );

  const selectionKey = selection
    ? "id" in selection
      ? `${selection.kind}:${selection.id}`
      : selection.kind
    : "";

  const deviceDetailContent = selection && (
    <div className="flex-1 min-h-0">
      {selectedLight && (
        <LightDetailPane
          light={selectedLight}
          settings={settings}
          scenes={snapshot.scenes}
          onTogglePower={handleTogglePower}
          onBrightnessChange={handleBrightnessChange}
          onTemperatureChange={handleTemperatureChange}
          onRgbChange={handleRgbChange}
          onSceneChange={handleSceneChange}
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
      {selectedFan && (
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
      {selectedCast && (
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
      {selection.kind === "add" && (
        <DiscoverPane
          isScanning={isScanning || cast.isSearching}
          isRefreshing={isRefreshing}
          statusMessage={statusMessage}
          unpairedHueBridges={lights.filter(
            (l) => l.protocol === "Hue" && !l.ipAddress.includes("#")
          )}
          matterDiscovered={snapshot.matterDiscovered}
          onScanNetwork={() => {
            void api.castSearch().then(setSnapshot);
            void api.scanNetwork().then(setSnapshot);
          }}
          onRefreshAll={() => void api.refreshAll().then(setSnapshot)}
          onAddByIp={(ip) => void api.addLightByIp(ip).then(setSnapshot)}
          onPairHueBridge={(ip) => void api.pairHueBridge(ip).then(setSnapshot)}
          onPairMatterDevice={(code, label) =>
            void api.pairMatterDevice(code, label).then(setSnapshot)
          }
        />
      )}
    </div>
  );

  const tabContent = activeTab !== "devices" && (
    <>
      {activeTab === "automations" && (
        <AutomationsPane
          settings={settings}
          lights={lights}
          fans={fans.fans}
          castDevices={cast.devices}
          showBrand={!twoPane}
          onSave={(automation) => api.saveAutomation(automation).then(setSnapshot)}
          onDelete={(id) => void api.deleteAutomation(id).then(setSnapshot)}
          onRun={(id) => api.runAutomation(id)}
        />
      )}
      {activeTab === "settings" && (
        <SettingsPane
          settings={settings}
          lights={lights}
          fans={fans.fans}
          castDevices={cast.devices}
          demoLocked={snapshot.demoLocked}
          showBrand={!twoPane}
          updateState={updateState}
          onCheckForUpdates={() => void api.checkForUpdates().then(setUpdateState).catch(console.error)}
          onInstallUpdate={() => void api.installUpdate().then(setUpdateState).catch(console.error)}
          onUpdateSettings={handleUpdateSettings}
          onAddRoom={(name) => void api.addRoom(name).then(setSnapshot)}
          onRemoveRoom={(name) => void api.removeRoom(name).then(setSnapshot)}
          onRenameRoom={(oldName, newName) =>
            void api.renameRoom(oldName, newName).then(setSnapshot)
          }
          onSetRoomIcon={(name, icon) =>
            void api.setRoomIcon(name, icon).then(setSnapshot)
          }
          onRestoreRoom={(name, lightIps, fanIds, castIds, removeAutoDefault) =>
            void api
              .restoreRoom(name, lightIps, fanIds, castIds, removeAutoDefault)
              .then(setSnapshot)
          }
        />
      )}
    </>
  );

  const devicesPane = (
    <DevicesPane
      lights={lights}
      fans={fans.fans}
      cast={cast}
      settings={settings}
      isLight={isLight}
      twoPane={twoPane}
      selected={twoPane ? selection : null}
      onOpen={openPanel}
      onTogglePower={handleTogglePower}
      onToggleRoomPower={handleToggleRoomPower}
      onFanCommand={(id, command) =>
        void api.fanCommand(id, command).then(setSnapshot).catch(console.error)
      }
      onCastToggle={(id) => void api.castToggle(id).then(setSnapshot).catch(console.error)}
      onReorderDevice={(key, targetRoom, orderedKeys) =>
        void api.reorderDevice(key, targetRoom, orderedKeys).then(setSnapshot).catch(console.error)
      }
    />
  );

  return (
    <div
      data-theme={theme["data-theme"]}
      style={{ ...theme.style, backgroundColor: surfaceColor }}
      className={`relative w-full h-full flex flex-col overflow-hidden text-ink transition-colors duration-200 ${
        isLight ? "theme-light" : ""
      } ${maximized || isMac ? "rounded-none" : "rounded-[8px]"}`}
    >
      {/* Subtle lower-half contrast scrim on acrylic background */}
      {glass && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            background: isLight
              ? "linear-gradient(to bottom, transparent 42%, rgba(235, 238, 246, 0.34) 100%)"
              : "linear-gradient(to bottom, transparent 42%, rgba(6, 7, 12, 0.34) 100%)",
          }}
        />
      )}
      {settings.theme === "Swiss" && (
        <SwissField colors={lights.filter((l) => l.isOn).map((l) => l.activeColor)} />
      )}

      <TitleBar
        maximized={maximized}
        onMinimize={() => void api.minimizeWindow()}
        onToggleMaximize={() => void handleToggleMaximize()}
        onClose={() => void api.closeWindow()}
      />

      {twoPane ? (
        <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1360px] mx-auto px-[var(--space-pane-x)] pt-1.5 flex flex-col">
          {settings.theme === "Poster" && nav}

          <div className="flex-1 min-h-0 flex">
            <div className="relative w-[46%] min-w-[320px] max-w-[520px] h-full flex flex-col shrink-0">
              <div className="flex-1 min-h-0">{devicesPane}</div>
              {settings.theme !== "Poster" && nav}
            </div>

            <div className="w-[var(--border-w,1px)] shrink-0 mx-[clamp(14px,1.8vw,24px)] my-2 bg-line" />

            <div
              key={activeTab === "devices" ? `devices:${selectionKey}` : activeTab}
              style={{ "--dock-clearance": "var(--space-pane-bottom)" } as React.CSSProperties}
              className="flex-1 min-w-0 h-full flex flex-col pb-[var(--space-pane-bottom)] animate-tab-enter"
            >
              {activeTab === "devices" ? deviceDetailContent : tabContent}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1240px] mx-auto px-[var(--space-pane-x)] pt-1.5 flex flex-col">
          {!selection && settings.theme === "Poster" && nav}

          {/* The list stays mounted under an open device, so it keeps its scroll position. */}
          <div hidden={activeTab !== "devices" || !!selection} className="flex-1 min-h-0 animate-tab-enter">
            {devicesPane}
          </div>

          {selection && (
            <div
              key={selectionKey}
              ref={growFromOpener}
              className="panel-open flex-1 min-h-0 w-full max-w-[860px] mx-auto flex flex-col pb-[var(--space-pane-bottom)]"
            >
              <button
                type="button"
                autoFocus
                onClick={closePanel}
                className="press self-start h-[30px] mb-2 ml-1 pl-2 pr-3 rounded-xl text-[12px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer btn-quiet"
              >
                <Icon name="chevron" className="w-4 h-4 rotate-90" />
                Devices
              </button>
              {deviceDetailContent}
            </div>
          )}

          {activeTab !== "devices" && (
            <div key={activeTab} className="flex-1 min-h-0 w-full max-w-[860px] mx-auto animate-tab-enter">
              {tabContent}
            </div>
          )}

          {!selection && settings.theme !== "Poster" && nav}
        </div>
      )}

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
