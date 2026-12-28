import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icons";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectProps<T extends string = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

const MENU_MAX_HEIGHT = 240;
const MENU_GAP = 6;

export function Select<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Select…",
  className = "",
  disabled = false,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [openUp, setOpenUp] = useState(false);
  const [alignRight, setAlignRight] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const typeAheadRef = useRef<{ query: string; timer: number | null }>({ query: "", timer: null });
  const listId = useId();

  useEffect(() => {
    return () => {
      if (typeAheadRef.current.timer !== null) {
        window.clearTimeout(typeAheadRef.current.timer);
      }
    };
  }, []);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const findNextEnabled = (start: number, step: 1 | -1): number => {
    if (options.length === 0) return -1;
    let i = start;
    for (let count = 0; count < options.length; count++) {
      i = (i + step + options.length) % options.length;
      if (!options[i].disabled) return i;
    }
    return -1;
  };

  const openMenu = (initialIndex?: number) => {
    if (disabled || options.length === 0) return;
    let next = initialIndex ?? selectedIndex;
    if (next < 0 || options[next]?.disabled) {
      next = findNextEnabled(-1, 1);
    }
    setActiveIndex(next);
    setOpen(true);
  };

  const selectIndex = (index: number) => {
    const opt = options[index];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    close(true);
  };

  useLayoutEffect(() => {
    if (!open || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const scrollParent = rootRef.current.closest(".overflow-y-auto, .zuri-scroll");
    const bounds = scrollParent
      ? scrollParent.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };

    const spaceBelow = bounds.bottom - rect.bottom - MENU_GAP;
    const spaceAbove = rect.top - bounds.top - MENU_GAP;
    setOpenUp(spaceBelow < MENU_MAX_HEIGHT && spaceAbove > spaceBelow);

    if (menuRef.current) {
      const menuRect = menuRef.current.getBoundingClientRect();
      setAlignRight(rect.left + menuRect.width > bounds.right - 8 && rect.right - menuRect.width >= bounds.left + 8);
    } else {
      setAlignRight(false);
    }
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        close(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) {
          openMenu(selectedIndex >= 0 ? findNextEnabled(selectedIndex, 1) : findNextEnabled(-1, 1));
        } else {
          setActiveIndex((prev) => findNextEnabled(prev < 0 ? -1 : prev, 1));
        }
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) {
          openMenu(
            selectedIndex >= 0
              ? findNextEnabled(selectedIndex, -1)
              : findNextEnabled(options.length, -1),
          );
        } else {
          setActiveIndex((prev) => findNextEnabled(prev < 0 ? options.length : prev, -1));
        }
        break;
      case "Home":
        if (open) {
          e.preventDefault();
          setActiveIndex(findNextEnabled(-1, 1));
        }
        break;
      case "End":
        if (open) {
          e.preventDefault();
          setActiveIndex(findNextEnabled(options.length, -1));
        }
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (!open) {
          openMenu();
        } else if (activeIndex >= 0) {
          selectIndex(activeIndex);
        }
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        }
        break;
      case "Tab":
        if (open) {
          close(false);
        }
        break;
      default: {
        // Type-ahead: jump to the next matching enabled option when typing printable characters.
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const state = typeAheadRef.current;
          if (state.timer !== null) window.clearTimeout(state.timer);
          state.query = (state.query + e.key).toLowerCase();
          state.timer = window.setTimeout(() => {
            state.query = "";
            state.timer = null;
          }, 500);

          const startIdx = open ? Math.max(0, activeIndex) : Math.max(0, selectedIndex);
          const total = options.length;
          for (let offset = 1; offset <= total; offset++) {
            const idx = (startIdx + offset) % total;
            const opt = options[idx];
            if (!opt.disabled && opt.label.toLowerCase().startsWith(state.query)) {
              if (open) {
                setActiveIndex(idx);
              } else {
                onChange(opt.value);
              }
              break;
            }
          }
        }
        break;
      }
    }
  };

  const originClass = openUp
    ? alignRight
      ? "origin-bottom-right"
      : "origin-bottom-left"
    : alignRight
      ? "origin-top-right"
      : "origin-top-left";

  return (
    <div ref={rootRef} className={`relative inline-flex ${open ? "z-30" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={handleKeyDown}
        data-open={open ? "true" : undefined}
        className={`zuri-select-trigger field press h-[32px] px-2.5 rounded-control border text-[12.5px] font-medium outline-none flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <Icon
          name="chevron"
          className={`w-[13px] h-[13px] opacity-70 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          data-side={openUp ? "top" : "bottom"}
          className={`zuri-select-menu popover zuri-scroll absolute z-50 min-w-full w-max max-w-[260px] max-h-[240px] overflow-y-auto rounded-pop border p-1.5 backdrop-blur-xl flex flex-col gap-0.5 ${originClass} ${
            openUp ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"
          } ${alignRight ? "right-0" : "left-0"}`}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isActive = index === activeIndex;
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                disabled={opt.disabled}
                aria-selected={isSelected}
                tabIndex={-1}
                onMouseEnter={() => {
                  if (!opt.disabled) setActiveIndex(index);
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => selectIndex(index)}
                className={`zuri-select-option w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] font-medium flex items-center justify-between gap-3 transition-colors ${
                  opt.disabled
                    ? "opacity-45 cursor-not-allowed"
                    : "cursor-pointer"
                } ${
                  isSelected
                    ? "text-ink"
                    : "text-ink/85"
                } ${
                  isActive && !opt.disabled
                    ? "bg-wash-strong text-ink"
                    : isSelected
                      ? "bg-wash"
                      : ""
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Icon
                    name="check"
                    className="w-[14px] h-[14px] shrink-0"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
