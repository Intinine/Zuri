import React, { useEffect } from "react";
import { contrastInk, rgbToCss } from "../lib/color";
import type { NavTab, Rgb } from "../types";
import { Icon, type IconName } from "./Icons";

interface BottomNavBarProps {
  activeTab: NavTab;
  isLight: boolean;
  accentColor: Rgb;
  onChange: (tab: NavTab) => void;
}

const TABS: { id: NavTab; label: string; icon: IconName; shortcut: string }[] = [
  { id: "lights", label: "Lights", icon: "Bulb", shortcut: "1" },
  { id: "automations", label: "Automations", icon: "sparkles", shortcut: "2" },
  { id: "discover", label: "Add Device", icon: "plus", shortcut: "3" },
  { id: "settings", label: "Settings", icon: "sliders", shortcut: "4" },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  isLight,
  accentColor,
  onChange,
}) => {
  const pillBg = rgbToCss(accentColor, 1);
  const pillInk = contrastInk(accentColor);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const matched = TABS.find((t) => t.shortcut === e.key);
      if (matched) {
        e.preventDefault();
        onChange(matched.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onChange]);

  return (
    <div
      style={{ bottom: "var(--dock-bottom-margin)" }}
      className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-2"
    >
      <nav
        aria-label="Primary navigation"
        className={`pointer-events-auto relative max-w-full p-1.5 rounded-2xl border backdrop-blur-xl shadow-lg transition-colors ${
          isLight
            ? "bg-white/86 border-black/[0.12] shadow-black/[0.10]"
            : "bg-[#181920]/84 border-white/[0.16] shadow-black/45"
        }`}
      >
        <div className="flex items-center gap-1">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-label={`${tab.label} (Ctrl+${tab.shortcut})`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onChange(tab.id)}
                style={
                  isActive
                    ? { backgroundColor: pillBg, color: pillInk }
                    : { backgroundColor: "transparent" }
                }
                className={`group/nav relative h-[36px] flex items-center justify-center rounded-xl transition-[background-color,color,padding] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer ${
                  isActive
                    ? "px-3.5 shadow-sm font-semibold"
                    : isLight
                      ? "px-2.5 text-[#141418]/78 hover:text-[#141418] hover:bg-black/[0.06]"
                      : "px-2.5 text-white/80 hover:text-white hover:bg-white/[0.08]"
                }`}
              >
                <Icon name={tab.icon} className="w-[17px] h-[17px] shrink-0" />
                <span
                  className={`grid transition-[grid-template-columns,opacity,margin] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    isActive
                      ? "grid-cols-[1fr] opacity-100 ml-1.5"
                      : "grid-cols-[0fr] opacity-0 ml-0"
                  }`}
                >
                  <span className="overflow-hidden py-0.5 text-[12.5px] leading-[1.35] whitespace-nowrap">
                    {tab.label}
                  </span>
                </span>
                {!isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none opacity-0 delay-0 group-hover/nav:opacity-100 group-hover/nav:delay-[400ms] group-focus-visible/nav:opacity-100 group-focus-visible/nav:delay-[400ms] transition-opacity duration-150 motion-reduce:transition-none motion-reduce:delay-0 absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#141418] text-white text-[11px] font-medium whitespace-nowrap shadow-md"
                  >
                    {tab.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
