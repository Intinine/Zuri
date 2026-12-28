export type LightMode = "White" | "Temperature" | "Color" | "Scene";
/** The window's design. Glass follows `ThemeMode`; the others have one palette each. */
export type Theme = "Glass" | "Swiss" | "Revu" | "Poster";
export type ThemeMode = "Dark" | "Light" | "System";
export type NavTab = "devices" | "automations" | "settings";

/** What the right-hand side of the Devices tab shows. */
export type DeviceSelection =
  | { kind: "light"; id: string }
  | { kind: "fan"; id: string }
  | { kind: "cast"; id: string }
  | { kind: "add" };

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
  theme: Theme;
  themeMode: ThemeMode;
  transparencyEnabled: boolean;
  windowOpacity: number;
  accentColor: Rgb;
  accentTintEnabled: boolean;
  rooms: string[];
  customPresets: Rgb[];
  demoMode: boolean;
  /** Closing the window keeps Zuri running in the tray. */
  minimizeToTray: boolean;
  /** Zuri starts in the tray when you sign in. */
  startWithOs: boolean;
  automations: Automation[];
  /** Show devices on the left and open controls, automations, and settings on the right. */
  twoPaneLayout: boolean;
  /** Allow AI agents to call tools via `zuri --mcp`. */
  mcpEnabled: boolean;
  /** Persisted custom device ordering keys (`light:<ip>`, `fan:<id>`, `cast:<id>`). */
  deviceOrder: string[];
  /** Custom room icons keyed by lowercase room name. */
  roomIcons?: Record<string, string>;
}

export interface SettingsPatch {
  theme?: Theme;
  themeMode?: ThemeMode;
  transparencyEnabled?: boolean;
  windowOpacity?: number;
  accentColor?: Rgb;
  accentTintEnabled?: boolean;
  demoMode?: boolean;
  minimizeToTray?: boolean;
  startWithOs?: boolean;
  twoPaneLayout?: boolean;
  mcpEnabled?: boolean;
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

export interface MatterDiscoveredDto {
  instanceName: string;
  displayName: string;
  ip: string;
  commissionable: boolean;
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
  matterDiscovered: MatterDiscoveredDto[];
}

export type CastKind = "speaker" | "tv" | "group";
export type CastProtocol = "googlecast" | "airplay";

export interface CastDeviceDto {
  id: string;
  name: string;
  customName: string;
  displayName: string;
  room: string;
  iconType: string;
  model: string;
  kind: CastKind;
  protocol?: CastProtocol;
  raopEncryption?: string;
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
  customName: string;
  displayName: string;
  room: string;
  iconType: string;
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

/** Mirrors the Rust `LightScope`: a light is named by its MAC (or IP when unknown). */
export type LightScope =
  | { kind: "all" }
  | { kind: "room"; value: string }
  | { kind: "light"; value: string };

/** Mirrors the Rust `AutomationAction`. */
export type AutomationAction =
  | { kind: "lights"; scope: LightScope; power: boolean; brightness: number | null; kelvin: number | null }
  | { kind: "fan"; id: string; power: boolean; speed: number | null }
  | { kind: "castStart"; deviceId: string }
  | { kind: "castStop" };

export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  /** Local time, minutes after midnight. */
  minuteOfDay: number;
  /** Bit 0 is Monday, bit 6 Sunday. */
  days: number;
  actions: AutomationAction[];
}

export type UpdateStage =
  | "idle"
  | "checking"
  | "upToDate"
  | "available"
  | "downloading"
  | "installing"
  | "error";

export interface UpdateStateDto {
  appName: string;
  currentVersion: string;
  stage: UpdateStage;
  availableVersion: string | null;
  releaseNotes: string | null;
  progress: number | null;
  error: string | null;
  lastCheckedMs: number | null;
}
