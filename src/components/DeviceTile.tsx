import React from "react";
import { glowVars } from "../lib/theme";
import type { Rgb } from "../types";
import { Icon, type IconName } from "./Icons";

interface DeviceTileProps {
  name: string;
  subText: string;
  icon: IconName | string;
  /** On, playing, or otherwise active: the tile lights up. */
  active: boolean;
  disabled?: boolean;
  /** Its colour while active, in the themes that colour whole tiles. */
  glow: Rgb;
  /** Seconds per turn for a spinning fan icon; omit for no spin. */
  spinSeconds?: number;
  selected?: boolean;
  actionLabel: string;
  onAction: () => void;
  onOpen: (opener?: HTMLElement | null) => void;
}

/** A fan, speaker or TV in the device list, styled like a light tile. The round
 * button acts (power, cast); the rest of the tile opens the device's controls. */
export const DeviceTile: React.FC<DeviceTileProps> = ({
  name,
  subText,
  icon,
  active,
  disabled = false,
  glow,
  spinSeconds,
  selected = false,
  actionLabel,
  onAction,
  onOpen,
}) => {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${name}`}
      onClick={(e) => onOpen(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(e.currentTarget);
        }
      }}
      data-on={active}
      data-selected={selected ? "true" : undefined}
      aria-current={selected ? "true" : undefined}
      style={glowVars(glow)}
      className="tile group relative w-full overflow-hidden flex items-center text-left cursor-pointer select-none active:scale-[0.975] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
    >
      <button
        type="button"
        aria-label={actionLabel}
        title={actionLabel}
        aria-pressed={active}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onAction();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") e.stopPropagation();
        }}
        className="tile-icon relative z-10 shrink-0 flex items-center justify-center cursor-pointer hover:scale-110 active:scale-90 motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)]"
      >
        <span
          style={spinSeconds ? ({ "--spin-dur": `${spinSeconds}s` } as React.CSSProperties) : undefined}
          className={`flex ${active && spinSeconds ? "fan-spin" : ""}`}
        >
          <Icon name={icon} className="w-[18px] h-[18px]" />
        </span>
      </button>

      <div className="relative z-10 flex flex-col justify-center min-w-0 flex-1">
        <div
          className="tile-name text-[clamp(12.5px,1.25vw,15px)] font-medium leading-tight truncate"
        >
          {name}
        </div>
        <div
          className="tile-sub text-[13px] font-medium leading-tight mt-0.5 truncate tabular-nums"
        >
          {subText}
        </div>
      </div>
    </div>
  );
};
