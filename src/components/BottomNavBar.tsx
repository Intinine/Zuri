import React, { useEffect } from "react";
import type { NavTab, Theme } from "../types";
import { Icon, type IconName } from "./Icons";

interface BottomNavBarProps {
  activeTab: NavTab;
  theme: Theme;
  counts: Partial<Record<NavTab, number>>;
  onChange: (tab: NavTab) => void;
}

const TABS: { id: NavTab; label: string; icon: IconName; shortcut: string }[] = [
  { id: "devices", label: "Devices", icon: "Bulb", shortcut: "1" },
  { id: "automations", label: "Automations", icon: "sparkles", shortcut: "2" },
  { id: "settings", label: "Settings", icon: "sliders", shortcut: "3" },
];

/** Primary navigation. Glass and Revu: a floating pill. Swiss: an indexed bar. Poster: huge words. */
export const BottomNavBar: React.FC<BottomNavBarProps> = ({ activeTab, theme, counts, onChange }) => {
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

  const tabProps = (tab: (typeof TABS)[number]) => ({
    type: "button" as const,
    "aria-label": `${tab.label} (Ctrl+${tab.shortcut})`,
    "aria-current": activeTab === tab.id ? ("page" as const) : undefined,
    onClick: () => onChange(tab.id),
  });

  if (theme === "Poster") {
    return (
      <nav aria-label="Primary navigation" className="poster-nav">
        {TABS.map((tab) => (
          <button key={tab.id} {...tabProps(tab)}>
            {tab.label}
            {activeTab === tab.id && counts[tab.id] ? <sup>{counts[tab.id]}</sup> : null}
          </button>
        ))}
      </nav>
    );
  }

  if (theme === "Swiss") {
    return (
      <nav aria-label="Primary navigation" className="swiss-nav">
        {TABS.map((tab, i) => (
          <button key={tab.id} {...tabProps(tab)}>
            <span className="text-[11px] opacity-70 tabular-nums">0{i + 1}</span>
            <span className="text-[14px] font-semibold">{tab.label}</span>
          </button>
        ))}
      </nav>
    );
  }

  const labelled = theme === "Revu";
  return (
    <div
      style={{ bottom: "var(--dock-bottom-margin)" }}
      className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-2"
    >
      <nav
        aria-label="Primary navigation"
        className="dock pointer-events-auto relative max-w-full p-2 border backdrop-blur-xl shadow-lg transition-colors"
      >
        <div className="flex items-center gap-1.5">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                {...tabProps(tab)}
                className={`group/nav press relative h-[40px] flex items-center justify-center rounded-dock-item transition-[background-color,color,padding,transform] duration-[var(--dur-slow)] ease-[var(--ease-spring-soft)] cursor-pointer ${
                  isActive
                    ? "dock-active px-4 font-semibold"
                    : "px-3 text-ink/80 hover:text-ink hover:bg-wash"
                }`}
              >
                <Icon
                  name={tab.icon}
                  className={`w-[18px] h-[18px] shrink-0 transition-transform duration-[var(--dur-slow)] ease-[var(--ease-spring)] ${
                    isActive ? "scale-110" : "group-hover/nav:-rotate-6 group-hover/nav:scale-105"
                  }`}
                />
                <span
                  className={`grid transition-[grid-template-columns,opacity,margin] duration-[var(--dur-slow)] ease-[var(--ease-out)] ${
                    isActive || labelled
                      ? "grid-cols-[1fr] opacity-100 ml-2"
                      : "grid-cols-[0fr] opacity-0 ml-0"
                  }`}
                >
                  <span className="overflow-hidden py-0.5 text-[12.5px] leading-[1.35] whitespace-nowrap">
                    {tab.label}
                  </span>
                </span>
                {!isActive && !labelled && (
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
