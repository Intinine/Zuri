import React from "react";
import { clamp, computeTileColors, rgbToCss } from "../lib/color";
import { glowVars } from "../lib/theme";
import type { LightDto } from "../types";
import { Icon } from "./Icons";

interface LightTileProps {
  light: LightDto;
  isLightMode: boolean;
  selected?: boolean;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onOpen: (opener?: HTMLElement | null) => void;
}

export const LightTile: React.FC<LightTileProps> = ({
  light,
  isLightMode,
  selected = false,
  onTogglePower,
  onOpen,
}) => {
  const { displayColor, iconColor, tileColor, bodyTintColor } = computeTileColors(light, isLightMode);
  const brightnessPct = light.isOn ? clamp(light.brightness, 0, 100) : 0;

  const subText = !light.isOnline
    ? "Offline"
    : light.isOn
      ? `${light.brightness}%`
      : "Off";

  const mergedGradientBg = [
    `linear-gradient(to right, ${rgbToCss(tileColor, 0.14)} 0%, ${rgbToCss(tileColor, 0.14)} max(0px, calc(var(--tile-fill-pct) - var(--tile-fade-width))), ${rgbToCss(tileColor, 0)} var(--tile-fill-pct))`,
    `linear-gradient(to right, ${rgbToCss(tileColor, 0.28)} 0%, ${rgbToCss(tileColor, 0)} 70%)`,
  ].join(", ");

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${light.displayName}`}
      onClick={(e) => onOpen(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(e.currentTarget);
        }
      }}
      data-on={light.isOn}
      data-selected={selected ? "true" : undefined}
      aria-current={selected ? "true" : undefined}
      style={
        {
          ...glowVars(displayColor),
          "--tile-on-bg": bodyTintColor,
          "--tile-on-border": rgbToCss(tileColor, 0.4),
          "--tile-on-icon": rgbToCss(iconColor),
          "--tile-on-icon-ink": "var(--tile-icon-dark-ink)",
        } as React.CSSProperties
      }
      className="tile group relative w-full overflow-hidden flex items-center text-left cursor-pointer select-none active:scale-[0.975] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
    >
      {/* Merged left-to-right icon glow (28% -> 0% at 70%) + soft-feathered brightness fill (28px mask) */}
      <div
        aria-hidden="true"
        className="tile-fill absolute inset-0 pointer-events-none"
        style={
          {
            "--tile-fill-pct": `${brightnessPct}%`,
            opacity: light.isOn ? 1 : 0,
            backgroundImage: mergedGradientBg,
            transition:
              "--tile-fill-pct var(--tile-transition-duration) var(--tile-transition-easing), opacity var(--tile-transition-duration) var(--tile-transition-easing)",
          } as React.CSSProperties
        }
      />

      {/* Independent power toggle button */}
      <button
        type="button"
        aria-label={
          light.isOn
            ? `Turn off ${light.displayName}`
            : `Turn on ${light.displayName}`
        }
        aria-pressed={light.isOn}
        title={light.isOn ? "Turn off" : "Turn on"}
        onClick={(e) => {
          e.stopPropagation();
          onTogglePower(light.ipAddress, !light.isOn);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.stopPropagation();
          }
        }}
        className="tile-icon relative z-10 shrink-0 flex items-center justify-center cursor-pointer hover:scale-110 active:scale-90 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)]"
      >
        <Icon name={light.iconType} className="w-[18px] h-[18px]" />
      </button>

      <div className="relative z-10 flex flex-col justify-center min-w-0 flex-1">
        <div
          className="tile-name text-[clamp(12.5px,1.25vw,15px)] font-medium leading-tight truncate"
        >
          {light.displayName}
        </div>
        <div
          className="tile-sub text-[13px] font-medium leading-tight mt-0.5 tabular-nums"
        >
          {subText}
        </div>
      </div>
    </div>
  );
};
