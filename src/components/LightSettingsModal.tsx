import React, { useEffect, useState } from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type { IconMetaDto, LightDto, SettingsDto } from "../types";
import { Icon } from "./Icons";

interface LightSettingsModalProps {
  light: LightDto;
  iconKinds: IconMetaDto[];
  settings: SettingsDto;
  onClose: () => void;
  onApply: (ip: string, customName: string, room: string, iconType: string) => void;
  onPulse: (ip: string) => void;
  onReboot: (ip: string) => void;
  onRemove: (ip: string) => void;
}

export const LightSettingsModal: React.FC<LightSettingsModalProps> = ({
  light,
  iconKinds,
  settings,
  onClose,
  onApply,
  onPulse,
  onReboot,
  onRemove,
}) => {
  const [name, setName] = useState(light.displayName);
  const [room, setRoom] = useState(light.room.trim() || settings.rooms[0] || "Bedroom");
  const [iconType, setIconType] = useState(light.iconType);

  const isLight = isLightTheme(settings.themeMode);
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);

  const roomOptions = settings.rooms.includes(room)
    ? settings.rooms
    : [...settings.rooms, room];

  useEffect(() => {
    setName(light.displayName);
    setRoom(light.room.trim() || settings.rooms[0] || "Bedroom");
    setIconType(light.iconType);
  }, [light, settings.rooms]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const secondaryBtn = isLight
    ? "bg-black/[0.08] hover:bg-black/[0.14] text-[#141418]"
    : "bg-white/[0.12] hover:bg-white/[0.20] text-white";

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/[0.52] flex items-center justify-center p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Light Settings"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[460px] max-h-[calc(100vh-44px)] rounded-2xl border backdrop-blur-xl p-5 flex flex-col shadow-2xl ${
          isLight
            ? "bg-[#f4f6fa]/[0.95] border-black/[0.12] text-[#141418]"
            : "bg-[#1a1a22]/[0.95] border-white/[0.16] text-white"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-semibold leading-tight">Light Settings</h3>
            <p className={`text-[12px] ${isLight ? "text-[#141418]/65" : "text-white/65"}`}>
              {light.protocolLabel} · {light.ipAddress}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`h-[30px] px-3.5 rounded-xl text-[12.5px] font-semibold transition-colors cursor-pointer ${secondaryBtn}`}
          >
            Close
          </button>
        </div>

        <div className="mt-3 flex-1 min-h-0 overflow-y-auto limelight-scroll pr-0.5">
          <label
            className={`block text-[12.5px] font-semibold mb-1 ${
              isLight ? "text-[#141418]/80" : "text-white/80"
            }`}
          >
            Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`w-full h-[32px] px-3 rounded-xl border text-[13px] outline-none ${
              isLight
                ? "bg-white/80 border-black/15 text-[#141418] focus:border-black/40"
                : "bg-black/30 border-white/15 text-white focus:border-white/40"
            }`}
          />

          <div className="mt-2.5">
            <label
              className={`block text-[12.5px] font-semibold mb-1.5 ${
                isLight ? "text-[#141418]/80" : "text-white/80"
              }`}
            >
              Room
            </label>
            <div className="flex flex-wrap gap-1.5">
              {roomOptions.map((r) => {
                const active = room === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoom(r)}
                    style={active ? { backgroundColor: accentCss, color: accentInk } : undefined}
                    className={`h-[28px] px-3.5 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer ${
                      active ? "" : secondaryBtn
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3">
            <label
              className={`block text-[12.5px] font-semibold mb-1.5 ${
                isLight ? "text-[#141418]/80" : "text-white/80"
              }`}
            >
              Icon Picker
            </label>
            <div className="grid grid-cols-4 gap-2">
              {iconKinds.map((meta) => {
                const selected = iconType === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    title={meta.description}
                    onClick={() => setIconType(meta.id)}
                    style={
                      selected
                        ? { borderColor: accentCss }
                        : undefined
                    }
                    className={`h-[56px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                      selected
                        ? isLight
                          ? "bg-black/[0.08] border-[1.5px]"
                          : "bg-white/[0.16] border-[1.5px]"
                        : isLight
                          ? "bg-black/[0.04] hover:bg-black/[0.08] border-black/[0.09]"
                          : "bg-white/[0.055] hover:bg-white/[0.10] border-white/[0.11]"
                    }`}
                  >
                    <div
                      style={
                        selected
                          ? { backgroundColor: accentCss, color: accentInk }
                          : undefined
                      }
                      className={`w-[26px] h-[26px] rounded-full flex items-center justify-center ${
                        selected
                          ? ""
                          : isLight
                            ? "bg-black/[0.08] text-[#141418]"
                            : "bg-white/[0.14] text-white"
                      }`}
                    >
                      <Icon name={meta.id} className="w-[15px] h-[15px]" />
                    </div>
                    <span className="text-[11px] leading-none">{meta.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-3 pt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPulse(light.ipAddress)}
              className={`h-[30px] px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${secondaryBtn}`}
            >
              <Icon name="zap" className="w-[13px] h-[13px]" />
              <span>Pulse</span>
            </button>
            <button
              type="button"
              onClick={() => onReboot(light.ipAddress)}
              className={`h-[30px] px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${secondaryBtn}`}
            >
              <Icon name="rotate" className="w-[13px] h-[13px]" />
              <span>Reboot</span>
            </button>
            <button
              type="button"
              onClick={() => onRemove(light.ipAddress)}
              className={`h-[30px] px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${secondaryBtn}`}
            >
              <Icon name="trash" className="w-[13px] h-[13px]" />
              <span>Remove</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onApply(light.ipAddress, name, room, iconType)}
            style={{ backgroundColor: accentCss, color: accentInk }}
            className="h-[30px] px-4 rounded-xl text-[12.5px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
};
