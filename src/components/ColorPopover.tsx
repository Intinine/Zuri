import React, { useEffect, useRef, useState } from "react";
import { contrastInk, hexToRgb, hsbToRgb, rgbToCss, rgbToHex, rgbToHsb } from "../lib/color";
import type { Rgb } from "../types";

interface ColorPopoverProps {
  color: Rgb;
  accentColor: Rgb;
  isLight: boolean;
  mode?: "box" | "wheel";
  confirmLabel?: string;
  onChange: (rgb: Rgb) => void;
  onConfirm?: (rgb: Rgb) => void;
  onClose: () => void;
}

/** Theme-aware color popover supporting both SV box and HSB color wheel + hex input. */
export const ColorPopover: React.FC<ColorPopoverProps> = ({
  color,
  accentColor,
  isLight,
  mode = "box",
  confirmLabel = "Done",
  onChange,
  onConfirm,
  onClose,
}) => {
  const [hsb, setHsb] = useState<[number, number, number]>(() => rgbToHsb(color));
  const [hexInput, setHexInput] = useState(() => rgbToHex(color));
  const svBoxRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    setHsb(rgbToHsb(color));
    setHexInput(rgbToHex(color));
  }, [color.r, color.g, color.b]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const commitHsb = (h: number, s: number, v: number) => {
    setHsb([h, s, v]);
    const rgb = hsbToRgb(h, s, v);
    setHexInput(rgbToHex(rgb));
    onChange(rgb);
  };

  const handleSvPointer = (clientX: number, clientY: number) => {
    if (!svBoxRef.current) return;
    const rect = svBoxRef.current.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const v = Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height));
    commitHsb(hsb[0], s, v);
  };

  const handleWheelPointer = (clientX: number, clientY: number) => {
    if (!wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    const sat = dist / radius;
    const angleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    commitHsb(angleDeg, sat, Math.max(0.2, hsb[2]));
  };

  const pureHueCss = rgbToCss(hsbToRgb(hsb[0], 1, 1), 1);
  const previewRgb = hsbToRgb(hsb[0], hsb[1], hsb[2]);
  const previewCss = rgbToCss(previewRgb, 1);

  const wheelAngleRad = (hsb[0] * Math.PI) / 180;
  const wheelThumbX = 50 + hsb[1] * 50 * Math.cos(wheelAngleRad);
  const wheelThumbY = 50 + hsb[1] * 50 * Math.sin(wheelAngleRad);

  return (
    <div
      role="dialog"
      aria-label="Color picker"
      className={`rounded-2xl border p-3 flex flex-col gap-2.5 backdrop-blur-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.42)] ${
        isLight
          ? "bg-[#f8faff]/[0.96] border-black/[0.14] text-[#11131a]"
          : "bg-[#12141e]/[0.95] border-white/[0.16] text-white"
      }`}
    >
      {mode === "wheel" ? (
        <div className="flex items-center justify-center py-1">
          <div
            ref={wheelRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              handleWheelPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current) handleWheelPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (draggingRef.current) {
                draggingRef.current = false;
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            style={{
              background:
                "radial-gradient(circle closest-side, #ffffff 0%, rgba(255,255,255,0) 100%), conic-gradient(from 90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
            }}
            className="relative w-[136px] h-[136px] rounded-full overflow-hidden cursor-crosshair select-none shadow-[inset_0_0_0_1px_rgba(0,0,0,0.22)]"
          >
            <div
              className="absolute w-[14px] h-[14px] rounded-full border-2 border-white shadow-[0_0_4px_rgba(0,0,0,0.8)] -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${wheelThumbX}%`,
                top: `${wheelThumbY}%`,
                backgroundColor: previewCss,
              }}
            />
          </div>
        </div>
      ) : (
        <>
          {/* 2D Saturation / Value box */}
          <div
            ref={svBoxRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              handleSvPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current) handleSvPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (draggingRef.current) {
                draggingRef.current = false;
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            style={{ backgroundColor: pureHueCss }}
            className="relative w-full h-[116px] rounded-[10px] overflow-hidden cursor-crosshair select-none"
          >
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(to right, #ffffff, rgba(255,255,255,0))" }}
            />
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(to top, #000000, rgba(0,0,0,0))" }}
            />
            <div
              className="absolute w-[14px] h-[14px] rounded-full border-2 border-white shadow-[0_0_4px_rgba(0,0,0,0.8)] -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${hsb[1] * 100}%`,
                top: `${(1 - hsb[2]) * 100}%`,
                backgroundColor: previewCss,
              }}
            />
          </div>

          {/* Hue Slider */}
          <div className="py-0.5 flex items-center">
            <input
              type="range"
              min={0}
              max={360}
              value={Math.round(hsb[0])}
              aria-label="Hue"
              onChange={(e) => commitHsb(Number(e.target.value), hsb[1], hsb[2])}
              className="hue-slider"
            />
          </div>
        </>
      )}

      {/* Footer: Preview + Hex Input + Confirm/Done */}
      <div className="flex items-center gap-2">
        <span
          className={`w-6 h-6 rounded-[7px] border shrink-0 ${
            isLight ? "border-black/15" : "border-white/20"
          }`}
          style={{ backgroundColor: previewCss }}
        />
        <input
          type="text"
          maxLength={7}
          spellCheck={false}
          value={hexInput}
          aria-label="Hex color code"
          onChange={(e) => {
            const val = e.target.value;
            setHexInput(val);
            if (/^#[0-9a-fA-F]{6}$/.test(val.trim())) {
              const rgb = hexToRgb(val);
              setHsb(rgbToHsb(rgb));
              onChange(rgb);
            }
          }}
          className={`flex-1 min-w-0 h-[28px] px-2 rounded-lg border font-mono text-[12px] font-semibold outline-none ${
            isLight
              ? "bg-white/80 border-black/15 text-[#11131a] focus:border-black/40"
              : "bg-white/[0.08] border-white/15 text-white focus:border-white/40"
          }`}
        />
        <button
          type="button"
          onClick={() => {
            if (onConfirm) {
              onConfirm(previewRgb);
            }
            onClose();
          }}
          style={{
            backgroundColor: rgbToCss(accentColor, 1),
            color: contrastInk(accentColor),
          }}
          className="h-[28px] px-3 rounded-lg text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer shrink-0"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
};
