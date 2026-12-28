import type { IconName } from "../components/Icons";
import type { CastDeviceDto, FanDto } from "../types";

export const castIcon = (device: CastDeviceDto): IconName =>
  device.kind === "tv" ? "tv" : device.kind === "group" ? "speakers" : "speaker";

export const castKindLabel = (device: CastDeviceDto): string =>
  device.kind === "tv" ? "TV" : device.kind === "group" ? "Speaker group" : "Speaker";

export const ROOM_ICONS: { id: IconName; label: string }[] = [
  // Existing room icons
  { id: "home", label: "Home" },
  { id: "moon", label: "Night / Bedroom" },
  { id: "ScreenBar", label: "Desk / Office" },
  { id: "sun", label: "Bright / Kitchen" },
  { id: "tv", label: "Living / TV" },
  { id: "TableLamp", label: "Lamp" },
  // Additional room icons
  { id: "bed", label: "Bed" },
  { id: "sofa", label: "Sofa / Lounge" },
  { id: "utensils", label: "Dining" },
  { id: "bath", label: "Bathroom" },
  { id: "briefcase", label: "Work / Studio" },
  { id: "garage", label: "Garage" },
  { id: "trees", label: "Garden / Balcony" },
  { id: "door", label: "Hallway" },
  { id: "dumbbell", label: "Gym" },
  { id: "gamepad", label: "Gaming" },
  { id: "music", label: "Music" },
  { id: "heart", label: "Kids / Nursery" },
];

export const defaultRoomIcon = (name: string): IconName => {
  const lower = name.toLowerCase();
  if (lower.includes("bed")) return "moon";
  if (lower.includes("office") || lower.includes("desk") || lower.includes("study")) return "ScreenBar";
  if (lower.includes("kitchen") || lower.includes("dining")) return "sun";
  if (lower.includes("living") || lower.includes("lounge") || lower.includes("tv")) return "tv";
  if (lower.includes("bath")) return "bath";
  if (lower.includes("garage")) return "garage";
  if (lower.includes("garden") || lower.includes("balcony") || lower.includes("patio")) return "trees";
  if (lower.includes("gym")) return "dumbbell";
  if (lower.includes("hall") || lower.includes("entry")) return "door";
  return "home";
};

export const resolveRoomIcon = (name: string, roomIcons?: Record<string, string>): IconName => {
  const key = name.trim().toLowerCase();
  const custom = roomIcons?.[key];
  if (custom && ROOM_ICONS.some((i) => i.id === custom)) {
    return custom as IconName;
  }
  return defaultRoomIcon(name);
};

/** 1.6 s per turn at speed 1, 0.45 s at speed 6. */
export const fanSpinSeconds = (speed: number) => 1.6 - (Math.max(1, speed) - 1) * 0.23;

export const fanStatus = (fan: FanDto): string => {
  const state = fan.state;
  if (!fan.online) return "Offline";
  if (!state) return "Waiting for status";
  if (!state.power) return "Off";
  return [
    `Speed ${state.speed}`,
    state.sleep ? "Sleep" : null,
    state.timerHours ? `${state.timerHours} h timer` : null,
  ]
    .filter(Boolean)
    .join(" · ");
};
