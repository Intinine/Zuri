import React from "react";
import type { LightDto, NavTab, SettingsDto } from "../types";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import { BottomNavBar } from "./BottomNavBar";
import { LightTile } from "./LightTile";

interface LeftSidebarProps {
  lights: LightDto[];
  selectedIp: string | null;
  activeTab: NavTab;
  settings: SettingsDto;
  onSelectTab: (tab: NavTab) => void;
  onToggleAndSelect: (ip: string) => void;
  onSelectOnly: (ip: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  lights,
  selectedIp,
  activeTab,
  settings,
  onSelectTab,
  onToggleAndSelect,
  onSelectOnly,
}) => {
  const isLight = isLightTheme(settings.themeMode);

  const roomMap = new Map<string, LightDto[]>();
  for (const light of lights) {
    const room = light.room.trim() || settings.rooms[0] || "Bedroom";
    const list = roomMap.get(room) ?? [];
    list.push(light);
    roomMap.set(room, list);
  }

  const rooms = Array.from(roomMap.entries()).sort(([a], [b]) => {
    const idxA = settings.rooms.findIndex((r) => r.toLowerCase() === a.toLowerCase());
    const idxB = settings.rooms.findIndex((r) => r.toLowerCase() === b.toLowerCase());
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    return rankA !== rankB ? rankA - rankB : a.localeCompare(b);
  });

  return (
    <div className="w-[50%] min-w-[295px] max-w-[660px] h-full flex flex-col">
      <h1
        className={`text-[clamp(22px,2.7vw,32px)] font-semibold leading-none tracking-[-0.02em] mb-3 ${
          isLight ? "text-[#141418]" : "text-white"
        }`}
      >
        Limelight
      </h1>

      <div className="flex-1 min-h-0 overflow-y-auto limelight-scroll pr-1.5">
        {lights.length === 0 ? (
          <div className="pt-8 flex flex-col items-center justify-center text-center gap-3">
            <p
              className={`text-[15px] font-semibold ${
                isLight ? "text-[#141418]" : "text-white"
              }`}
            >
              No lights found yet
            </p>
            <button
              type="button"
              onClick={() => onSelectTab("discover")}
              style={{
                backgroundColor: rgbToCss(settings.accentColor, 1),
                color: contrastInk(settings.accentColor),
              }}
              className="h-[30px] px-4 rounded-xl text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
            >
              Discover Lights
            </button>
          </div>
        ) : (
          <div className="pb-1">
            {rooms.map(([roomName, roomLights], idx) => (
              <div key={roomName}>
                {idx > 0 && (
                  <div
                    className={`h-[1px] w-full mt-2 mb-2.5 ${
                      isLight ? "bg-black/[0.11]" : "bg-white/[0.14]"
                    }`}
                  />
                )}
                <h2
                  className={`text-[clamp(15px,1.7vw,20px)] font-semibold leading-tight mb-2 ${
                    isLight ? "text-[#141418]" : "text-white"
                  }`}
                >
                  {roomName}
                </h2>
                <div className="grid grid-cols-2 gap-2.5 mb-2.5">
                  {roomLights.map((light) => (
                    <LightTile
                      key={light.ipAddress}
                      light={light}
                      isSelected={activeTab === "lights" && selectedIp === light.ipAddress}
                      isLightMode={isLight}
                      accentColor={settings.accentColor}
                      onToggleAndSelect={onToggleAndSelect}
                      onSelectOnly={onSelectOnly}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BottomNavBar
        activeTab={activeTab}
        isLight={isLight}
        accentColor={settings.accentColor}
        onChange={onSelectTab}
      />
    </div>
  );
};
