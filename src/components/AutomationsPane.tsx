import React from "react";
import { isLightTheme, rgbToCss } from "../lib/color";
import type { SettingsDto } from "../types";
import { Icon } from "./Icons";

interface AutomationsPaneProps {
  settings: SettingsDto;
}

export const AutomationsPane: React.FC<AutomationsPaneProps> = ({ settings }) => {
  const isLight = isLightTheme(settings.themeMode);
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/65" : "text-white/65";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";

  return (
    <div className="h-full flex flex-col p-1">
      <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
        Automations
      </h2>

      <div className="flex-1 flex items-center justify-center">
        <div
          className={`w-full max-w-[380px] rounded-2xl border px-7 py-8 flex flex-col items-center text-center gap-3 ${cardSurface}`}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: rgbToCss(settings.accentColor, isLight ? 0.25 : 0.18),
              color: isLight ? "#141418" : rgbToCss(settings.accentColor, 1),
            }}
          >
            <Icon name="sparkles" className="w-6 h-6" />
          </div>
          <div className={`text-[18px] font-semibold ${primaryText}`}>Coming Soon</div>
          <p className={`text-[13px] leading-relaxed ${mutedText}`}>
            Schedules, sunrise &amp; sunset routines, and room-wide lighting automations are on the
            way.
          </p>
        </div>
      </div>
    </div>
  );
};
