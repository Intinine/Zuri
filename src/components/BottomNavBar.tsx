import React from "react";
import { contrastInk, rgbToCss } from "../lib/color";
import type { NavTab, Rgb } from "../types";
import { Icon, type IconName } from "./Icons";

interface BottomNavBarProps {
  activeTab: NavTab;
  isLight: boolean;
  accentColor: Rgb;
  onChange: (tab: NavTab) => void;
}

const TABS: { id: NavTab; label: string; icon: IconName }[] = [
  { id: "lights", label: "Lights", icon: "Bulb" },
  { id: "automations", label: "Automations", icon: "sparkles" },
  { id: "discover", label: "Add Device", icon: "plus" },
  { id: "settings", label: "Settings", icon: "sliders" },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  isLight,
  accentColor,
  onChange,
}) => {
  const activeIdx = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

  const pillBg = rgbToCss(accentColor, 1);
  const pillInk = contrastInk(accentColor);

  return (
    <div className="pt-2 pb-0.5 flex justify-center shrink-0">
      <nav
        aria-label="Primary navigation"
        className={`relative p-1.5 rounded-2xl border backdrop-blur-xl shadow-lg transition-colors ${
          isLight
            ? "bg-white/82 border-black/[0.11] shadow-black/[0.08]"
            : "bg-[#181920]/78 border-white/[0.14] shadow-black/40"
        }`}
      >
        <div className="relative grid grid-cols-4 w-[216px]">
          <div
            className="absolute inset-y-0 left-0 w-1/4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
            style={{ transform: `translateX(${activeIdx * 100}%)` }}
          >
            <div
              className="w-full h-full rounded-xl shadow-sm"
              style={{ backgroundColor: pillBg }}
            />
          </div>

          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                title={tab.label}
                aria-label={tab.label}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onChange(tab.id)}
                style={isActive ? { color: pillInk } : undefined}
                className={`relative z-10 h-[38px] flex items-center justify-center rounded-xl transition-colors duration-200 cursor-pointer ${
                  isActive
                    ? ""
                    : isLight
                      ? "text-[#141418]/65 hover:text-[#141418]"
                      : "text-white/65 hover:text-white"
                }`}
              >
                <Icon name={tab.icon} className="w-[18px] h-[18px]" />
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
