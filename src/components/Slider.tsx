import React, { useRef, useState } from "react";
import { clamp } from "../lib/color";

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  variant?: "fill" | "gradient";
  fillColor?: string;
  gradient?: string;
  disabled?: boolean;
  inactive?: boolean;
  label: string;
  formatValue?: (val: number) => string;
  onInteractStart?: () => void;
  onChange: (value: number) => void;
}

export const Slider: React.FC<SliderProps> = ({
  value,
  min,
  max,
  step = 1,
  variant = "fill",
  fillColor = "var(--accent-color)",
  gradient = "var(--slider-temp-gradient)",
  disabled = false,
  inactive = false,
  label,
  formatValue,
  onInteractStart,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const range = Math.max(1e-6, max - min);
  const clamped = clamp(value, min, max);
  const pct = ((clamped - min) / range) * 100;
  const displayValue = formatValue ? formatValue(clamped) : String(clamped);
  const showInactiveLook = inactive && !dragging;

  const snapValue = (raw: number) => {
    const stepped = Math.round((raw - min) / step) * step + min;
    const precision = step < 1 ? 4 : 0;
    return clamp(Number(stepped.toFixed(precision)), min, max);
  };

  const updateFromClientX = (clientX: number, forceEmit = false) => {
    if (disabled || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const next = snapValue(min + ratio * range);
    if (forceEmit || next !== clamped) onChange(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const delta = (e.shiftKey ? 10 : 1) * step;
    let next: number | null = null;

    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = snapValue(clamped + delta);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = snapValue(clamped - delta);
    } else if (e.key === "Home") {
      next = min;
    } else if (e.key === "End") {
      next = max;
    }

    if (next !== null) {
      e.preventDefault();
      onInteractStart?.();
      if (inactive || next !== clamped) onChange(next);
    }
  };

  return (
    <div
      role="slider"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      aria-valuetext={displayValue}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        onInteractStart?.();
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX, inactive);
      }}
      onPointerMove={(e) => {
        if (dragging) updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (dragging) {
          setDragging(false);
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={(e) => {
        if (dragging) {
          setDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }
      }}
      onKeyDown={handleKeyDown}
      style={{
        opacity: disabled ? 0.5 : showInactiveLook ? 0.55 : 1,
        filter: showInactiveLook ? "saturate(0.2)" : "saturate(1)",
        transition:
          "opacity var(--tile-transition-duration) var(--tile-transition-easing), filter var(--tile-transition-duration) var(--tile-transition-easing)",
      }}
      className={`relative h-[28px] w-full px-[10px] flex items-center select-none rounded-full motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)] ${
        disabled ? "cursor-default" : "cursor-pointer"
      }`}
    >
      <div
        ref={trackRef}
        style={{
          height: "var(--slider-track-height)",
          background: variant === "gradient" ? gradient : "var(--range-track)",
        }}
        className="relative w-full rounded-knob"
      >
        {variant === "fill" && (
          <div
            aria-hidden="true"
            style={{
              width: `${pct}%`,
              backgroundColor: `var(--slider-fill, ${fillColor})`,
              transition: dragging
                ? "none"
                : "width var(--tile-transition-duration) var(--tile-transition-easing)",
            }}
            className="absolute inset-y-0 left-0 rounded-l-knob pointer-events-none"
          />
        )}

        {/* Live value badge while dragging */}
        {dragging && (
          <div
            aria-hidden="true"
            style={{
              left: `${pct}%`,
              backgroundColor: "var(--slider-badge-bg)",
              color: "var(--slider-badge-text)",
            }}
            className="absolute bottom-[calc(100%+10px)] -translate-x-1/2 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums whitespace-nowrap shadow-md pointer-events-none z-20"
          >
            {displayValue}
          </div>
        )}

        {/* 20px white pill thumb */}
        <div
          aria-hidden="true"
          style={{
            left: `${pct}%`,
            width: "var(--slider-thumb-size)",
            height: "var(--slider-thumb-size)",
            backgroundColor: "var(--slider-thumb-bg)",
            border: "var(--slider-thumb-border)",
            boxShadow: "var(--slider-thumb-shadow)",
            transition: dragging
              ? "transform 100ms ease"
              : "left var(--tile-transition-duration) var(--tile-transition-easing), transform 100ms ease",
          }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-knob pointer-events-none motion-reduce:transition-none ${
            dragging ? "scale-110" : "scale-100"
          }`}
        />
      </div>
    </div>
  );
};
