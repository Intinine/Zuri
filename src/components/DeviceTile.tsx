import React from "react";
import { contrastInk, rgbToCss } from "../lib/color";
import type { Rgb } from "../types";
import { Icon, type IconName } from "./Icons";

interface DeviceTileProps {
  name: string;
  subText: string;
  icon: IconName | string;
  /** On, playing, or otherwise active: the icon takes the accent colour. */
  active: boolean;
  isSelected: boolean;
  disabled?: boolean;
  accentColor: Rgb;
  /** Seconds per turn for a spinning fan icon; omit for no spin. */
  spinSeconds?: number;
  actionLabel: string;
  onAction: () => void;
  onSelect: () => void;
}

/** A fan, speaker or TV in the device list, styled like a light tile. The round
 * button acts (power, cast); the rest of the tile opens the device's controls. */
export const DeviceTile: React.FC<DeviceTileProps> = ({
  name,
  subText,
  icon,
  active,
  isSelected,
  disabled = false,
  accentColor,
  spinSeconds,
  actionLabel,
  onAction,
  onSelect,
}) => {
  const transition =
    "background-color var(--tile-transition-duration) var(--tile-transition-easing), border-color var(--tile-transition-duration) var(--tile-transition-easing), box-shadow var(--tile-transition-duration) var(--tile-transition-easing), outline-color var(--dur-base) var(--ease-out), transform var(--dur-slow) var(--ease-spring)";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={`Select ${name}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      style={{
        height: "var(--tile-height)",
        borderRadius: "var(--tile-radius)",
        paddingInline: "var(--tile-padding-x)",
        gap: "var(--tile-gap)",
        backgroundColor: active ? rgbToCss(accentColor, 0.1) : "var(--tile-off-bg)",
        border: `1px solid ${active ? rgbToCss(accentColor, 0.4) : "var(--tile-off-border)"}`,
        outline: isSelected ? `2px solid ${rgbToCss(accentColor, 1)}` : "2px solid transparent",
        outlineOffset: "1px",
        boxShadow: active ? "inset 0 1px 0 0 var(--tile-highlight-top)" : "none",
        transition,
      }}
      className="group relative w-full overflow-hidden flex items-center text-left cursor-pointer select-none active:scale-[0.975] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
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
        style={{
          width: "var(--tile-icon-size)",
          height: "var(--tile-icon-size)",
          backgroundColor: active ? rgbToCss(accentColor, 1) : "var(--tile-off-icon-bg)",
          color: active ? contrastInk(accentColor) : "var(--tile-off-icon-ink)",
          boxShadow: active
            ? `0 0 var(--tile-icon-glow-blur) ${rgbToCss(accentColor, 0.4)}`
            : "none",
          transition,
        }}
        className="relative z-10 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:scale-110 active:scale-90 motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)]"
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
          style={{ color: active ? "var(--tile-text-primary)" : "var(--tile-text-secondary)" }}
          className="text-[clamp(12.5px,1.25vw,15px)] font-medium leading-tight truncate"
        >
          {name}
        </div>
        <div
          style={{ color: "var(--tile-text-secondary)" }}
          className="text-[13px] font-medium leading-tight mt-0.5 truncate tabular-nums"
        >
          {subText}
        </div>
      </div>
    </div>
  );
};
