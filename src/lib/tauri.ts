import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { AppSnapshot, Automation, FanCommand, SettingsPatch, UpdateStateDto } from "../types";

export const api = {
  getSnapshot: () => invoke<AppSnapshot>("get_snapshot"),
  selectLight: (ip: string) => invoke<AppSnapshot>("select_light", { ip }),
  toggleLight: (ip: string, selectOnly: boolean) =>
    invoke<AppSnapshot>("toggle_light", { ip, selectOnly }),
  setLightPower: (ip: string, isOn: boolean) =>
    invoke<AppSnapshot>("set_light_power", { ip, isOn }),
  setRoomPower: (room: string, isOn: boolean) =>
    invoke<AppSnapshot>("set_room_power", { room, isOn }),
  setLightBrightness: (ip: string, brightness: number) =>
    invoke<AppSnapshot>("set_light_brightness", { ip, brightness }),
  setLightTemperature: (ip: string, kelvin: number) =>
    invoke<AppSnapshot>("set_light_temperature", { ip, kelvin }),
  setLightRgb: (ip: string, r: number, g: number, b: number) =>
    invoke<AppSnapshot>("set_light_rgb", { ip, r, g, b }),
  setLightScene: (ip: string, sceneId: number) =>
    invoke<AppSnapshot>("set_light_scene", { ip, sceneId }),
  updateLightSettings: (
    ip: string,
    customName: string,
    room: string,
    iconType: string
  ) =>
    invoke<AppSnapshot>("update_light_settings", {
      ip,
      customName,
      room,
      iconType,
    }),
  updateDeviceSettings: (
    kind: "fan" | "cast",
    id: string,
    customName: string,
    room: string,
    iconType: string
  ) =>
    invoke<AppSnapshot>("update_device_settings", {
      kind,
      id,
      customName,
      room,
      iconType,
    }),
  removeLight: (ip: string) => invoke<AppSnapshot>("remove_light", { ip }),
  pulseLight: (ip: string) => invoke<void>("pulse_light", { ip }),
  rebootLight: (ip: string) => invoke<void>("reboot_light", { ip }),
  scanNetwork: () => invoke<AppSnapshot>("scan_network"),
  refreshAll: () => invoke<AppSnapshot>("refresh_all"),
  addLightByIp: (ip: string) => invoke<AppSnapshot>("add_light_by_ip", { ip }),
  pairHueBridge: (ip: string) => invoke<AppSnapshot>("pair_hue_bridge", { ip }),
  pairMatterDevice: (setupCode: string, label?: string) =>
    invoke<AppSnapshot>("pair_matter_device", {
      setupCode,
      label: label?.trim() || null,
    }),
  updateSettings: (patch: SettingsPatch) =>
    invoke<AppSnapshot>("update_settings", { patch }),
  addRoom: (name: string) => invoke<AppSnapshot>("add_room", { name }),
  removeRoom: (name: string) => invoke<AppSnapshot>("remove_room", { name }),
  renameRoom: (oldName: string, newName: string) =>
    invoke<AppSnapshot>("rename_room", { oldName, newName }),
  setRoomIcon: (name: string, icon: string) =>
    invoke<AppSnapshot>("set_room_icon", { name, icon }),
  restoreRoom: (
    name: string,
    lightIps: string[],
    fanIds: string[],
    castIds: string[],
    removeAutoDefault: boolean
  ) =>
    invoke<AppSnapshot>("restore_room", {
      name,
      lightIps,
      fanIds,
      castIds,
      removeAutoDefault,
    }),
  reorderDevice: (key: string, targetRoom: string, orderedKeys: string[]) =>
    invoke<AppSnapshot>("reorder_device", { key, targetRoom, orderedKeys }),
  savePresetColor: (r: number, g: number, b: number) =>
    invoke<AppSnapshot>("save_preset_color", { r, g, b }),
  removePresetColor: (r: number, g: number, b: number) =>
    invoke<AppSnapshot>("remove_preset_color", { r, g, b }),
  minimizeWindow: () => invoke<void>("minimize_window"),
  toggleMaximizeWindow: () => invoke<boolean>("toggle_maximize_window"),
  isWindowMaximized: () => invoke<boolean>("is_window_maximized"),
  closeWindow: () => invoke<void>("close_window"),
  castSearch: () => invoke<AppSnapshot>("cast_search"),
  castToggle: (id: string) => invoke<AppSnapshot>("cast_toggle", { id }),
  castStop: () => invoke<AppSnapshot>("cast_stop"),
  fanCommand: (id: string, command: FanCommand) =>
    invoke<AppSnapshot>("fan_command", { id, command }),
  saveAutomation: (automation: Automation) =>
    invoke<AppSnapshot>("save_automation", { automation }),
  deleteAutomation: (id: string) => invoke<AppSnapshot>("delete_automation", { id }),
  runAutomation: (id: string) => invoke<void>("run_automation", { id }),
  getUpdateState: () => invoke<UpdateStateDto>("get_update_state"),
  checkForUpdates: () => invoke<UpdateStateDto>("check_for_updates"),
  installUpdate: () => invoke<UpdateStateDto>("install_update"),
  onUpdateState: (cb: (state: UpdateStateDto) => void): Promise<UnlistenFn> =>
    listen<UpdateStateDto>("zuri://update", (event) => cb(event.payload)),
  onStateChange: (cb: (snapshot: AppSnapshot) => void): Promise<UnlistenFn> =>
    listen<AppSnapshot>("zuri://state", (event) => cb(event.payload)),
};
