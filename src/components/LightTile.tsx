import React, { useEffect, useRef, useState } from "react";
import { rgbToCss, tileAmbientBg } from "../lib/color";
import type { LightDto, Rgb } from "../types";
import { Icon } from "./Icons";

const LONG_PRESS_MS = 360;

interface LightTileProps {
  light: LightDto;
  isSelected: boolean;
  isLightMode: boolean;
  accentColor: Rgb;
  onToggleAndSelect: (ip: string) => void;
  onSelectOnly: (ip: string) => void;
}

export const LightTile: React.FC<LightTileProps> = ({
  light,
  isSelected,
  isLightMode,
  accentColor,
  onToggleAndSelect,
  onSelectOnly,
}) => {
  const [pressing, setPressing] = useState(false);
  const [progress, setProgress] = useState(0);
  const firedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopPress = () => {
    setPressing(false);
    setProgress(0);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    firedRef.current = false;
    setPressing(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(1, elapsed / LONG_PRESS_MS);
      setProgress(pct);
      if (elapsed >= LONG_PRESS_MS) {
        firedRef.current = true;
        stopPress();
        onSelectOnly(light.ipAddress);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handlePointerUp = () => {
    if (!pressing) return;
    const alreadyFired = firedRef.current;
    stopPress();
    if (!alreadyFired) {
      onToggleAndSelect(light.ipAddress);
    }
  };

  const handlePointerLeave = () => {
    if (pressing) stopPress();
  };

  const bg = tileAmbientBg(light.activeColor, light.isOn, isLightMode);
  const borderColor = isSelected
    ? rgbToCss(accentColor, isLightMode ? 0.95 : 0.85)
    : isLightMode
      ? light.isOn
        ? "rgba(20, 20, 24, 0.14)"
        : "rgba(20, 20, 24, 0.09)"
      : light.isOn
        ? "rgba(255, 255, 255, 0.18)"
        : "rgba(255, 255, 255, 0.09)";

  const subText = !light.isOnline ? "Offline" : light.isOn ? `${light.brightness}%` : "Off";

  const r = 21;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - progress);

  return (
    <button
      type="button"
      title="Click: toggle ON/OFF & open · Hold: open without toggling"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggleAndSelect(light.ipAddress);
        }
      }}
      style={{
        backgroundColor: bg,
        borderColor,
        borderWidth: isSelected ? "1.75px" : "1px",
      }}
      className="group relative h-[clamp(58px,9vh,72px)] w-full rounded-[14px] border border-solid px-3 flex items-center gap-2.5 text-left transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.02] active:scale-[0.97] cursor-pointer"
    >
      <div className="relative w-[36px] h-[36px] shrink-0 flex items-center justify-center">
        {light.isOn && (
          <div
            className="absolute -inset-1 rounded-full transition-opacity duration-300 pointer-events-none"
            style={{ backgroundColor: rgbToCss(light.activeColor, isLightMode ? 0.24 : 0.18) }}
          />
        )}

        {pressing && progress > 0 && (
          <svg
            viewBox="0 0 46 46"
            className="absolute -inset-[5px] w-[46px] h-[46px] -rotate-90 pointer-events-none"
          >
            <circle
              cx="23"
              cy="23"
              r={r}
              fill="none"
              stroke={isLightMode ? "#141418" : "#FFFFFF"}
              strokeWidth="2.2"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
        )}

        <div
          className={`relative w-full h-full rounded-full flex items-center justify-center transition-colors duration-200 ${
            light.isOn
              ? isLightMode
                ? "bg-[#141418] text-white shadow-sm"
                : "bg-white/[0.97] text-[#141418]"
              : isLightMode
                ? "bg-black/[0.09] text-[#141418]/75"
                : "bg-white/[0.20] text-white/85"
          }`}
        >
          <Icon name={light.iconType} className="w-[18px] h-[18px]" />
        </div>
      </div>

      <div className="flex flex-col justify-center min-w-0 flex-1">
        <div
          className={`text-[clamp(12.5px,1.25vw,15px)] font-medium leading-tight truncate ${
            isLightMode ? "text-[#141418]" : "text-white"
          }`}
        >
          {light.displayName}
        </div>
        <div
          className={`text-[11px] leading-tight mt-0.5 tabular-nums ${
            isLightMode ? "text-[#141418]/65" : "text-white/68"
          }`}
        >
          {subText}
        </div>
      </div>
    </button>
  );
};
