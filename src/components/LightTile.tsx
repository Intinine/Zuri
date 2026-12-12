import React from "react";
import { clamp, computeTileColors, hueDistanceDeg, rgbToCss } from "../lib/color";
import type { LightDto, Rgb } from "../types";
import { Icon } from "./Icons";

interface LightTileProps {
  light: LightDto;
  isSelected: boolean;
  isLightMode: boolean;
  accentColor: Rgb;
  onTogglePower: (ip: string, isOn: boolean) => void;
  onSelectOnly: (ip: string) => void;
}

export const LightTile: React.FC<LightTileProps> = ({
  light,
  isSelected,
  isLightMode,
  accentColor,
  onTogglePower,
  onSelectOnly,
}) => {
  const { displayColor, iconColor, tileColor, bodyTintColor } = computeTileColors(light, isLightMode);
  const brightnessPct = light.isOn ? clamp(light.brightness, 0, 100) : 0;
  const accentCloseToLight =
    isSelected && light.isOn && hueDistanceDeg(accentColor, displayColor) < 35;

  const borderColor = light.isOn
    ? rgbToCss(tileColor, 0.40)
    : "var(--tile-off-border)";

  const subText = !light.isOnline
    ? "Offline"
    : light.isOn
      ? `${light.brightness}%`
      : "Off";

  const tileTransition =
    "background-color var(--tile-transition-duration) var(--tile-transition-easing), border-color var(--tile-transition-duration) var(--tile-transition-easing), box-shadow var(--tile-transition-duration) var(--tile-transition-easing), opacity var(--tile-transition-duration) var(--tile-transition-easing), outline-color var(--dur-base) var(--ease-out), transform var(--dur-slow) var(--ease-spring)";

  const mergedGradientBg = [
    `linear-gradient(to right, ${rgbToCss(tileColor, 0.14)} 0%, ${rgbToCss(tileColor, 0.14)} max(0px, calc(var(--tile-fill-pct) - var(--tile-fade-width))), ${rgbToCss(tileColor, 0)} var(--tile-fill-pct))`,
    `linear-gradient(to right, ${rgbToCss(tileColor, 0.28)} 0%, ${rgbToCss(tileColor, 0)} 70%)`,
  ].join(", ");

  const tileShadow = [
    light.isOn ? "inset 0 1px 0 0 var(--tile-highlight-top)" : "",
    accentCloseToLight ? `0 0 12px ${rgbToCss(accentColor, 0.45)}` : "",
  ]
    .filter(Boolean)
    .join(", ") || "none";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={`Select ${light.displayName}`}
      onClick={() => onSelectOnly(light.ipAddress)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectOnly(light.ipAddress);
        }
      }}
      style={{
        height: "var(--tile-height)",
        borderRadius: "var(--tile-radius)",
        paddingInline: "var(--tile-padding-x)",
        gap: "var(--tile-gap)",
        backgroundColor: light.isOn ? bodyTintColor : "var(--tile-off-bg)",
        borderColor,
        borderWidth: "1px",
        borderStyle: "solid",
        outline: isSelected ? `2px solid ${rgbToCss(accentColor, 1)}` : "2px solid transparent",
        outlineOffset: "1px",
        boxShadow: tileShadow,
        transition: tileTransition,
      }}
      className="group relative w-full overflow-hidden flex items-center text-left cursor-pointer select-none active:scale-[0.975] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
    >
      {/* Merged left-to-right icon glow (28% -> 0% at 70%) + soft-feathered brightness fill (28px mask) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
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
        style={{
          width: "var(--tile-icon-size)",
          height: "var(--tile-icon-size)",
          backgroundColor: light.isOn
            ? rgbToCss(iconColor, 1)
            : "var(--tile-off-icon-bg)",
          color: light.isOn
            ? "var(--tile-icon-dark-ink)"
            : "var(--tile-off-icon-ink)",
          boxShadow: light.isOn
            ? `0 0 var(--tile-icon-glow-blur) ${rgbToCss(iconColor, 0.40)}`
            : "none",
          transition:
            "background-color var(--tile-transition-duration) var(--tile-transition-easing), color var(--tile-transition-duration) var(--tile-transition-easing), box-shadow var(--tile-transition-duration) var(--tile-transition-easing), transform var(--dur-slow) var(--ease-spring)",
        }}
        className="relative z-10 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:scale-110 active:scale-90 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)]"
      >
        <Icon name={light.iconType} className="w-[18px] h-[18px]" />
      </button>

      <div className="relative z-10 flex flex-col justify-center min-w-0 flex-1">
        <div
          style={{
            color: light.isOn
              ? "var(--tile-text-primary)"
              : "var(--tile-text-secondary)",
          }}
          className="text-[clamp(12.5px,1.25vw,15px)] font-medium leading-tight truncate"
        >
          {light.displayName}
        </div>
        <div
          style={{
            color: "var(--tile-text-secondary)",
          }}
          className="text-[13px] font-medium leading-tight mt-0.5 tabular-nums"
        >
          {subText}
        </div>
      </div>
    </div>
  );
};
