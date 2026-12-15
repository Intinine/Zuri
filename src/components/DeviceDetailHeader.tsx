import React, { useEffect, useRef, useState } from "react";
import type { SettingsDto } from "../types";
import { Icon } from "./Icons";

export interface DeviceInfoItem {
  label: string;
  value: string;
  mono?: boolean;
}

interface DeviceDetailHeaderProps {
  /** Unique key for resetting transient menu/rename state when switching devices. */
  deviceKey: string;
  displayName: string;
  room: string;
  subtitle: string;
  settings: SettingsDto;
  infoItems: DeviceInfoItem[];
  leftSlot?: React.ReactNode;
  onRename: (nextName: string) => void;
  onMoveRoom: (nextRoom: string) => void;
  onOpenSettings: () => void;
  onIdentify?: () => void;
  onRemove?: () => void;
}

export const DeviceDetailHeader: React.FC<DeviceDetailHeaderProps> = ({
  deviceKey,
  displayName,
  room,
  subtitle,
  settings,
  infoItems,
  leftSlot,
  onRename,
  onMoveRoom,
  onOpenSettings,
  onIdentify,
  onRemove,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const cardSurface = "surface";
  const primaryText = "text-ink";
  const mutedText = "text-ink/80";

  const roomLabel = room.trim() || "Default";
  const roomOptions = settings.rooms.some((r) => r.toLowerCase() === "default")
    ? settings.rooms
    : [...settings.rooms, "Default"];

  useEffect(() => {
    setMenuOpen(false);
    setMoveMenuOpen(false);
    setInfoOpen(false);
    setRenaming(false);
  }, [deviceKey]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setMoveMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setMoveMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const commitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== displayName) {
      onRename(trimmed);
    }
    setRenaming(false);
  };

  const flyoutItemClass = `w-full px-3 py-1.5 rounded-lg text-left text-[12.5px] font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer text-ink hover:bg-wash`;

  return (
    <>
      <div className="flex items-center justify-between gap-3 shrink-0 pt-1 pl-1">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {leftSlot}

          <div className="flex flex-col justify-center min-w-0 flex-1">
            {renaming ? (
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") setRenaming(false);
                }}
                aria-label="Rename device"
                className="h-[30px] px-2 rounded-lg border text-[15px] font-semibold outline-none field"
              />
            ) : (
              <h2
                className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight truncate ${primaryText}`}
              >
                {displayName}
              </h2>
            )}
            <p className={`text-[11.5px] leading-tight mt-0.5 truncate tabular-nums ${mutedText}`}>
              {roomLabel} · {subtitle}
            </p>
          </div>
        </div>

        {/* Kebab (⋯) menu button + flyout */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            title="Device actions"
            aria-label="Device actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setMoveMenuOpen(false);
            }}
            className="w-[32px] h-[32px] rounded-lg flex items-center justify-center transition-colors cursor-pointer text-ink/80 hover:bg-wash"
          >
            <Icon name="more" className="w-[18px] h-[18px]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Device actions menu"
              className="absolute right-0 top-[calc(100%+6px)] w-[196px] rounded-pop border p-1.5 backdrop-blur-xl shadow-2xl z-40 flex flex-col gap-0.5 popover"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setRenameDraft(displayName);
                  setRenaming(true);
                }}
                className={flyoutItemClass}
              >
                <span>Rename</span>
              </button>

              <button
                type="button"
                role="menuitem"
                aria-expanded={moveMenuOpen}
                onClick={() => setMoveMenuOpen((prev) => !prev)}
                className={flyoutItemClass}
              >
                <span>Move to room</span>
                <span className={`text-[11px] ${mutedText}`}>{roomLabel}</span>
              </button>

              {moveMenuOpen && (
                <div
                  className="mx-1 my-0.5 p-1 rounded-lg border flex flex-col gap-0.5 bg-ink/5 border-hairline"
                >
                  {roomOptions.map((r) => {
                    const isCurrent = r.toLowerCase() === roomLabel.toLowerCase();
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          onMoveRoom(r);
                          setMenuOpen(false);
                          setMoveMenuOpen(false);
                        }}
                        className="w-full px-2 py-1 rounded-md text-left text-[11.5px] font-medium flex items-center justify-between cursor-pointer text-ink hover:bg-wash"
                      >
                        <span>{r}</span>
                        {isCurrent && <Icon name="check" className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {onIdentify && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onIdentify();
                    setMenuOpen(false);
                  }}
                  className={flyoutItemClass}
                >
                  <span>Identify</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setInfoOpen((prev) => !prev);
                  setMenuOpen(false);
                }}
                className={flyoutItemClass}
              >
                <span>Device info</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className={flyoutItemClass}
              >
                <span>Icon &amp; settings…</span>
              </button>

              {onRemove && (
                <>
                  <div
                    className="my-0.5 h-[1px] bg-hairline"
                  />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onRemove();
                    }}
                    className="w-full px-3 py-1.5 rounded-lg text-left text-[12.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer text-danger hover:bg-danger/10"
                  >
                    <span>Remove</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {infoOpen && (
        <div
          className={`rounded-card border px-[var(--space-card-x)] py-4 shrink-0 flex flex-col gap-1.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[12.5px] font-semibold ${primaryText}`}>Device Info</span>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className={`text-[11px] font-semibold cursor-pointer ${mutedText} hover:underline`}
            >
              Hide
            </button>
          </div>
          <div className={`grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px] ${mutedText}`}>
            {infoItems.map((item) => (
              <div key={item.label}>
                {item.label}:{" "}
                <span className={`${item.mono ? "font-mono " : ""}${primaryText}`}>
                  {item.value || "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
