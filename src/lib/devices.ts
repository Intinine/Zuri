import type { IconName } from "../components/Icons";
import type { CastDeviceDto, FanDto } from "../types";

export const castIcon = (device: CastDeviceDto): IconName =>
  device.kind === "tv" ? "tv" : device.kind === "group" ? "speakers" : "speaker";

export const castKindLabel = (device: CastDeviceDto): string =>
  device.kind === "tv" ? "TV" : device.kind === "group" ? "Speaker group" : "Speaker";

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
