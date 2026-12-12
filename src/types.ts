export type LightMode = "White" | "Temperature" | "Color" | "Scene";
export type ThemeMode = "Dark" | "Light" | "System";
export type NavTab = "lights" | "fans" | "automations" | "cast" | "discover" | "settings";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface LightDto {
  protocol: string;
  protocolLabel: string;
  ipAddress: string;
  macAddress: string;
  customName: string;
  displayName: string;
  moduleName: string;
  firmwareVersion: string;
  rssi: number;
  isOnline: boolean;
  isOn: boolean;
  brightness: number;
  colorTemperature: number;
  color: Rgb;
  activeColor: Rgb;
  currentSceneId: number;
  speed: number;
  currentMode: LightMode;
  iconType: string;
  room: string;
}

export interface SettingsDto {
  themeMode: ThemeMode;
  transparencyEnabled: boolean;
  windowOpacity: number;
  accentColor: Rgb;
  accentTintEnabled: boolean;
  rooms: string[];
  customPresets: Rgb[];
  demoMode: boolean;
}

export interface SettingsPatch {
  themeMode?: ThemeMode;
  transparencyEnabled?: boolean;
  windowOpacity?: number;
  accentColor?: Rgb;
  accentTintEnabled?: boolean;
  demoMode?: boolean;
}

export interface SceneDto {
  id: number;
  name: string;
  category: string;
  color: Rgb;
}

export interface IconMetaDto {
  id: string;
  name: string;
  description: string;
  category: string;
}

export interface AppSnapshot {
  lights: LightDto[];
  settings: SettingsDto;
  selectedIp: string | null;
  isScanning: boolean;
  isRefreshing: boolean;
  statusMessage: string | null;
  demoMode: boolean;
  demoLocked: boolean;
  scenes: SceneDto[];
  iconKinds: IconMetaDto[];
  cast: CastDto;
  fans: FansDto;
}

export interface CastDeviceDto {
  id: string;
  name: string;
  model: string;
  ip: string;
}

export interface CastDto {
  devices: CastDeviceDto[];
  activeId: string | null;
  connectingId: string | null;
  isSearching: boolean;
  message: string | null;
}

export type FanLightMode = "warm" | "cool" | "daylight";

export interface FanStateDto {
  power: boolean;
  speed: number;
  sleep: boolean;
  led: boolean;
  timerHours: number;
  timerElapsedMins: number;
  brightness: number;
  lightMode: FanLightMode | null;
}

export interface FanDto {
  id: string;
  name: string;
  series: string;
  ip: string;
  online: boolean;
  dimmable: boolean;
  lightModes: boolean;
  state: FanStateDto | null;
}

export interface FansDto {
  fans: FanDto[];
  error: string | null;
}

/** Mirrors the Rust `FanCommand`; timer values 0..4 mean off, 1, 2, 3 and 6 hours. */
export type FanCommand =
  | { kind: "power"; value: boolean }
  | { kind: "speed"; value: number }
  | { kind: "sleep"; value: boolean }
  | { kind: "led"; value: boolean }
  | { kind: "timer"; value: number }
  | { kind: "brightness"; value: number }
  | { kind: "lightMode"; value: FanLightMode };
