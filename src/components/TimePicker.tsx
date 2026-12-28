import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icons";

interface TimePickerProps {
  /** Minutes after midnight, 0..1439. */
  minuteOfDay: number;
  onChange: (minuteOfDay: number) => void;
  ariaLabel?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Theme-matched popover time picker replacing native `<input type="time">`. */
export const TimePicker: React.FC<TimePickerProps> = ({
  minuteOfDay,
  onChange,
  ariaLabel = "Time",
}) => {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeHourRef = useRef<HTMLButtonElement | null>(null);
  const activeMinuteRef = useRef<HTMLButtonElement | null>(null);

  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = minuteOfDay % 60;

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const scrollParent = rootRef.current.closest(".overflow-y-auto, .zuri-scroll");
    const bounds = scrollParent
      ? scrollParent.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight };
    const spaceBelow = bounds.bottom - rect.bottom - 6;
    const spaceAbove = rect.top - bounds.top - 6;
    setOpenUp(spaceBelow < 240 && spaceAbove > spaceBelow);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    activeHourRef.current?.scrollIntoView({ block: "center" });
    activeMinuteRef.current?.scrollIntoView({ block: "center" });

    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        close(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const setHour = (nextHour: number) => onChange(((nextHour + 24) % 24) * 60 + minute);
  const setMinute = (nextMin: number) => onChange(hour * 60 + ((nextMin + 60) % 60));

  return (
    <div ref={rootRef} className={`relative inline-flex ${open ? "z-30" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-open={open ? "true" : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="zuri-select-trigger field press h-[32px] w-[108px] px-2.5 rounded-control border text-[12.5px] font-medium tabular-nums outline-none flex items-center justify-between gap-2 cursor-pointer"
      >
        <span>
          {pad2(hour)}:{pad2(minute)}
        </span>
        <Icon name="timer" className="w-[14px] h-[14px] opacity-70" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pick time"
          data-side={openUp ? "top" : "bottom"}
          className={`zuri-select-menu popover absolute left-0 z-50 w-[196px] rounded-pop border p-2.5 backdrop-blur-xl flex flex-col gap-2 ${
            openUp ? "bottom-[calc(100%+6px)] origin-bottom-left" : "top-[calc(100%+6px)] origin-top-left"
          }`}
        >
          {/* Quick fine-grained +/- stepper header */}
          <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-hairline">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous hour"
                onClick={() => setHour(hour - 1)}
                className="press w-6 h-6 rounded-md btn-quiet text-[13px] font-semibold flex items-center justify-center cursor-pointer"
              >
                −
              </button>
              <span className="w-6 text-center text-[13px] font-semibold tabular-nums text-ink">
                {pad2(hour)}
              </span>
              <button
                type="button"
                aria-label="Next hour"
                onClick={() => setHour(hour + 1)}
                className="press w-6 h-6 rounded-md btn-quiet text-[13px] font-semibold flex items-center justify-center cursor-pointer"
              >
                +
              </button>
            </div>
            <span className="text-[13px] font-semibold text-ink/60">:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous minute"
                onClick={() => setMinute(minute - 1)}
                className="press w-6 h-6 rounded-md btn-quiet text-[13px] font-semibold flex items-center justify-center cursor-pointer"
              >
                −
              </button>
              <span className="w-6 text-center text-[13px] font-semibold tabular-nums text-ink">
                {pad2(minute)}
              </span>
              <button
                type="button"
                aria-label="Next minute"
                onClick={() => setMinute(minute + 1)}
                className="press w-6 h-6 rounded-md btn-quiet text-[13px] font-semibold flex items-center justify-center cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          {/* Scrollable hour & 5-min columns */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex flex-col gap-0.5 max-h-[144px] overflow-y-auto zuri-scroll pr-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink/60 px-1.5 pb-0.5">
                Hour
              </span>
              {HOURS.map((h) => {
                const active = h === hour;
                return (
                  <button
                    key={h}
                    ref={active ? activeHourRef : null}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setHour(h)}
                    style={
                      active
                        ? { backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }
                        : undefined
                    }
                    className={`h-[26px] rounded-md text-[12px] font-medium tabular-nums cursor-pointer transition-colors ${
                      active ? "font-semibold" : "text-ink/85 hover:bg-wash"
                    }`}
                  >
                    {pad2(h)}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-0.5 max-h-[144px] overflow-y-auto zuri-scroll pr-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink/60 px-1.5 pb-0.5">
                Min
              </span>
              {MINUTES.map((m) => {
                const active = m === minute;
                return (
                  <button
                    key={m}
                    ref={active ? activeMinuteRef : null}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMinute(m)}
                    style={
                      active
                        ? { backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }
                        : undefined
                    }
                    className={`h-[26px] rounded-md text-[12px] font-medium tabular-nums cursor-pointer transition-colors ${
                      active ? "font-semibold" : "text-ink/85 hover:bg-wash"
                    }`}
                  >
                    {pad2(m)}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => close(true)}
            style={{ backgroundColor: "var(--accent-color)", color: "var(--on-accent)" }}
            className="press h-[28px] rounded-lg text-[12px] font-semibold cursor-pointer hover:opacity-90"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};
