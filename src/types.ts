export type LightMode = "White" | "Temperature" | "Color" | "Scene";
export type ThemeMode = "Dark" | "Light" | "System";
export type NavTab = "lights" | "automations" | "discover" | "settings";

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
}

export interface SettingsPatch {
  themeMode?: ThemeMode;
  transparencyEnabled?: boolean;
  windowOpacity?: number;
  accentColor?: Rgb;
  accentTintEnabled?: boolean;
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
  scenes: SceneDto[];
  iconKinds: IconMetaDto[];
}
