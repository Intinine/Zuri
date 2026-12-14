import React from "react";
import { isMac } from "../lib/platform";

interface TitleBarProps {
  isLight: boolean;
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  isLight,
  maximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}) => {
  const ctrlBase = isLight
    ? "text-[#141418]/75 hover:bg-black/[0.08] hover:text-[#141418]"
    : "text-white/80 hover:bg-white/[0.11] hover:text-white";

  if (isMac) {
    // macOS draws its own traffic lights over this header (titleBarStyle
    // "Overlay" in tauri.macos.conf.json); the bar only gives them room and
    // moves the window. Double-click follows the system's zoom setting.
    return (
      <div
        data-tauri-drag-region
        onDoubleClick={onToggleMaximize}
        className="h-[38px] w-full shrink-0 select-none"
      />
    );
  }

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={onToggleMaximize}
      className="h-[30px] w-full shrink-0 flex items-center justify-end select-none"
    >
      <button
        type="button"
        aria-label="Minimize"
        title="Minimize"
        onClick={onMinimize}
        className={`w-[42px] h-full flex items-center justify-center transition-colors cursor-pointer ${ctrlBase}`}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" className="block">
          <line x1="0.5" y1="5" x2="9.5" y2="5" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      </button>

      <button
        type="button"
        aria-label={maximized ? "Restore" : "Maximize"}
        title={maximized ? "Restore Down" : "Maximize"}
        onClick={onToggleMaximize}
        className={`w-[42px] h-full flex items-center justify-center transition-colors cursor-pointer ${ctrlBase}`}
      >
        {maximized ? (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="block">
            <rect x="1" y="3" width="6" height="6" stroke="currentColor" strokeWidth="1.1" />
            <path d="M3 3V1.2H8.8V7H7" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="block">
            <rect x="1" y="1" width="8" height="8" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        )}
      </button>

      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={onClose}
        className={`w-[42px] h-full flex items-center justify-center transition-colors cursor-pointer hover:bg-[#c42b1c] hover:text-white ${
          isLight ? "text-[#141418]/75" : "text-white/80"
        }`}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" className="block">
          <line x1="1.2" y1="1.2" x2="8.8" y2="8.8" stroke="currentColor" strokeWidth="1.1" />
          <line x1="8.8" y1="1.2" x2="1.2" y2="8.8" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      </button>
    </div>
  );
};
