import React, { useState } from "react";
import { contrastInk, isLightTheme, rgbToCss } from "../lib/color";
import type {
  Automation,
  AutomationAction,
  CastDeviceDto,
  FanDto,
  LightDto,
  LightScope,
  SettingsDto,
} from "../types";
import { Icon } from "./Icons";
import { Switch } from "./Switch";

interface AutomationsPaneProps {
  settings: SettingsDto;
  lights: LightDto[];
  fans: FanDto[];
  castDevices: CastDeviceDto[];
  onSave: (automation: Automation) => Promise<void>;
  onDelete: (id: string) => void;
  onRun: (id: string) => Promise<void>;
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EVERY_DAY = 0b111_1111;
const WEEKDAYS = 0b001_1111;
const WEEKENDS = 0b110_0000;
const KELVIN_OPTIONS = [2200, 2700, 4000, 6500];

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const blankAutomation = (): Automation => ({
  id: newId(),
  name: "",
  enabled: true,
  minuteOfDay: 7 * 60,
  days: EVERY_DAY,
  actions: [{ kind: "lights", scope: { kind: "all" }, power: true, brightness: null, kelvin: null }],
});

const formatTime = (minuteOfDay: number) =>
  `${String(Math.floor(minuteOfDay / 60)).padStart(2, "0")}:${String(minuteOfDay % 60).padStart(2, "0")}`;

const parseTime = (value: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes >= 0 && minutes < 1440 ? minutes : null;
};

const describeDays = (days: number) => {
  if ((days & EVERY_DAY) === EVERY_DAY) return "Every day";
  if (days === WEEKDAYS) return "Weekdays";
  if (days === WEEKENDS) return "Weekends";
  return DAY_LABELS.filter((_, i) => days & (1 << i)).join(", ");
};

/** The id a light is saved under in an automation: its MAC, or IP when the MAC is unknown. */
const lightKey = (light: LightDto) => light.macAddress.trim() || light.ipAddress;

export const AutomationsPane: React.FC<AutomationsPaneProps> = ({
  settings,
  lights,
  fans,
  castDevices,
  onSave,
  onDelete,
  onRun,
}) => {
  const isLight = isLightTheme(settings.themeMode);
  const [draft, setDraft] = useState<Automation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/75" : "text-white/75";
  const cardSurface = isLight
    ? "bg-white/[0.72] border-black/[0.09] shadow-xs"
    : "bg-white/[0.07] border-white/[0.10]";
  const divider = isLight ? "border-black/[0.08]" : "border-white/[0.09]";
  const neutralBtn = isLight
    ? "bg-black/[0.07] hover:bg-black/[0.12] text-[#141418]"
    : "bg-white/[0.10] hover:bg-white/[0.17] text-white";
  const field = `h-[32px] px-2.5 rounded-[10px] border text-[12.5px] outline-none transition-colors ${
    isLight
      ? "bg-white/85 border-black/15 text-[#141418] focus:border-black/40"
      : "bg-black/25 border-white/15 text-white focus:border-white/40 [color-scheme:dark]"
  }`;
  const errorColor = isLight ? "#b42318" : "#ff8a80";

  const lightName = (key: string) =>
    lights.find((l) => lightKey(l) === key || l.ipAddress === key)?.displayName ?? "a removed light";
  const fanName = (id: string) => fans.find((f) => f.id === id)?.displayName ?? "a fan";
  const castName = (id: string) => castDevices.find((d) => d.id === id)?.displayName ?? "a speaker";

  const describeAction = (a: AutomationAction): string => {
    switch (a.kind) {
      case "lights": {
        const who =
          a.scope.kind === "all"
            ? "All lights"
            : a.scope.kind === "room"
              ? `${a.scope.value} lights`
              : lightName(a.scope.value);
        if (!a.power) return `${who} off`;
        const extras = [a.brightness ? `${a.brightness}%` : null, a.kelvin ? `${a.kelvin}K` : null]
          .filter(Boolean)
          .join(", ");
        return `${who} on${extras ? ` (${extras})` : ""}`;
      }
      case "fan":
        return a.power
          ? `${fanName(a.id)} on${a.speed ? ` at speed ${a.speed}` : ""}`
          : `${fanName(a.id)} off`;
      case "castStart":
        return `Cast laptop audio to ${castName(a.deviceId)}`;
      case "castStop":
        return "Stop casting";
    }
  };

  const save = async () => {
    if (!draft) return;
    setError(null);
    try {
      await onSave({ ...draft, name: draft.name.trim() || "Automation" });
      setDraft(null);
    } catch (e) {
      setError(String(e));
    }
  };

  const run = (a: Automation) => {
    setNotice(null);
    onRun(a.id)
      .then(() => setNotice(`Ran “${a.name}”`))
      .catch((e: unknown) => setNotice(String(e)));
  };

  const toggleEnabled = (a: Automation, enabled: boolean) => {
    onSave({ ...a, enabled }).catch((e: unknown) => setNotice(String(e)));
  };

  if (draft) {
    return (
      <AutomationEditor
        draft={draft}
        isNew={!settings.automations.some((a) => a.id === draft.id)}
        settings={settings}
        lights={lights}
        fans={fans}
        castDevices={castDevices}
        isLight={isLight}
        field={field}
        neutralBtn={neutralBtn}
        cardSurface={cardSurface}
        error={error}
        errorColor={errorColor}
        onChange={setDraft}
        onCancel={() => {
          setDraft(null);
          setError(null);
        }}
        onSave={() => void save()}
        fanName={fanName}
        castName={castName}
      />
    );
  }

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto limelight-scroll">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight ${primaryText}`}>
            Automations
          </h2>
          <p className={`text-[12.5px] mt-1 ${mutedText}`}>
            Change lights, fans and speakers at set times. They run while Zuri is open or in the
            tray.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft(blankAutomation())}
          style={{ backgroundColor: accentCss, color: accentInk }}
          className="press h-[34px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90"
        >
          <Icon name="plus" className="w-[14px] h-[14px]" />
          New
        </button>
      </div>

      {!settings.minimizeToTray && settings.automations.some((a) => a.enabled) && (
        <p
          className={`text-[12px] mb-3 px-3 py-2 rounded-xl border ${cardSurface} ${primaryText}`}
        >
          Closing the window quits Zuri, so automations stop until you open it again. Turn on
          “Keep running in the tray” in Settings to keep them going.
        </p>
      )}

      {settings.automations.length === 0 ? (
        <div className={`rounded-[20px] border ${cardSurface}`}>
          <div className="px-[var(--space-card-x)] py-8 flex flex-col items-center text-center gap-2">
            <Icon name="sparkles" className={`w-7 h-7 ${mutedText}`} />
            <p className={`text-[14px] font-semibold ${primaryText}`}>No automations yet</p>
            <p className={`text-[12px] max-w-[40ch] ${mutedText}`}>
              For example: lights on at 7:00 on weekdays, or everything off and the fan on
              sleep speed at 23:30.
            </p>
          </div>
        </div>
      ) : (
        <ul aria-label="Automations" className="flex flex-col gap-[var(--space-stack)]">
          {settings.automations.map((a, i) => (
            <li
              key={a.id}
              style={{ "--i": i } as React.CSSProperties}
              className={`animate-rise rounded-[20px] border ${cardSurface} ${a.enabled ? "" : "opacity-70"}`}
            >
              <div className="flex items-center gap-3.5 px-[var(--space-card-x)] py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className={`text-[20px] font-semibold tabular-nums ${primaryText}`}>
                      {formatTime(a.minuteOfDay)}
                    </span>
                    <span className={`text-[14px] font-semibold truncate ${primaryText}`}>
                      {a.name}
                    </span>
                  </div>
                  <div className={`text-[12px] mt-0.5 ${mutedText}`}>{describeDays(a.days)}</div>
                </div>
                <Switch
                  checked={a.enabled}
                  label={`${a.name} enabled`}
                  accentCss={accentCss}
                  isLight={isLight}
                  onChange={(next) => toggleEnabled(a, next)}
                />
              </div>
              <div className={`border-t ${divider} px-[var(--space-card-x)] py-3 flex items-center gap-3`}>
                <p className={`text-[12px] flex-1 min-w-0 ${mutedText}`}>
                  {a.actions.map(describeAction).join(" · ")}
                </p>
                {pendingDelete === a.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(a.id);
                        setPendingDelete(null);
                      }}
                      style={{ backgroundColor: errorColor, color: "#fff" }}
                      className="press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(null)}
                      className={`press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => run(a)}
                      className={`press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Run now
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft(structuredClone(a))}
                      className={`press h-[30px] px-3 rounded-[10px] text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${a.name}`}
                      title="Delete"
                      onClick={() => setPendingDelete(a.id)}
                      className={`press h-[30px] w-[30px] rounded-[10px] flex items-center justify-center cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      <Icon name="trash" className="w-[14px] h-[14px]" />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p role="status" aria-live="polite" className={`text-[12.5px] font-medium mt-3 px-1 min-h-[18px] ${mutedText}`}>
        {notice ?? ""}
      </p>
    </div>
  );
};

interface AutomationEditorProps {
  draft: Automation;
  isNew: boolean;
  settings: SettingsDto;
  lights: LightDto[];
  fans: FanDto[];
  castDevices: CastDeviceDto[];
  isLight: boolean;
  field: string;
  neutralBtn: string;
  cardSurface: string;
  error: string | null;
  errorColor: string;
  onChange: (draft: Automation) => void;
  onCancel: () => void;
  onSave: () => void;
  fanName: (id: string) => string;
  castName: (id: string) => string;
}

const AutomationEditor: React.FC<AutomationEditorProps> = ({
  draft,
  isNew,
  settings,
  lights,
  fans,
  castDevices,
  isLight,
  field,
  neutralBtn,
  cardSurface,
  error,
  errorColor,
  onChange,
  onCancel,
  onSave,
  fanName,
  castName,
}) => {
  const accentCss = rgbToCss(settings.accentColor, 1);
  const accentInk = contrastInk(settings.accentColor);
  const primaryText = isLight ? "text-[#141418]" : "text-white";
  const mutedText = isLight ? "text-[#141418]/75" : "text-white/75";
  const divider = isLight ? "border-black/[0.08]" : "border-white/[0.09]";
  const label = `text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`;

  const setAction = (index: number, action: AutomationAction) =>
    onChange({ ...draft, actions: draft.actions.map((a, i) => (i === index ? action : a)) });

  const actionOfKind = (kind: AutomationAction["kind"]): AutomationAction => {
    switch (kind) {
      case "lights":
        return { kind, scope: { kind: "all" }, power: true, brightness: null, kelvin: null };
      case "fan":
        return { kind, id: fans[0]?.id ?? "", power: true, speed: null };
      case "castStart":
        return { kind, deviceId: castDevices[0]?.id ?? "" };
      case "castStop":
        return { kind };
    }
  };

  const scopeValue = (scope: LightScope) =>
    scope.kind === "all" ? "all" : `${scope.kind}:${scope.value}`;
  const parseScope = (value: string): LightScope => {
    if (value === "all") return { kind: "all" };
    const [kind, ...rest] = value.split(":");
    return { kind: kind === "room" ? "room" : "light", value: rest.join(":") };
  };

  return (
    <div className="h-full flex flex-col p-1 overflow-y-auto limelight-scroll">
      <h2 className={`text-[clamp(18px,2vw,24px)] font-semibold leading-tight mb-4 ${primaryText}`}>
        {isNew ? "New automation" : "Edit automation"}
      </h2>

      <div className={`rounded-[20px] border ${cardSurface}`}>
        <div className="px-[var(--space-card-x)] py-3.5 flex flex-col gap-3">
          <label className="flex items-center gap-3">
            <span className={label}>Name</span>
            <input
              type="text"
              value={draft.name}
              maxLength={60}
              placeholder="Good morning"
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
              className={`${field} flex-1 min-w-0`}
            />
          </label>
          <label className="flex items-center gap-3">
            <span className={label}>Time</span>
            <input
              type="time"
              required
              value={formatTime(draft.minuteOfDay)}
              onChange={(e) => {
                const minutes = parseTime(e.target.value);
                if (minutes !== null) onChange({ ...draft, minuteOfDay: minutes });
              }}
              className={`${field} w-[120px] tabular-nums`}
            />
          </label>
          <div role="group" aria-label="Days" className="flex items-center gap-1.5 flex-wrap">
            <span className={label}>Days</span>
            {DAY_LABELS.map((day, i) => {
              const on = (draft.days & (1 << i)) !== 0;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ ...draft, days: draft.days ^ (1 << i) })}
                  style={on ? { backgroundColor: accentCss, color: accentInk } : undefined}
                  className={`press h-[30px] w-[40px] rounded-[10px] text-[12px] font-semibold cursor-pointer ${
                    on ? "" : neutralBtn
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <div className={`border-t ${divider} px-[var(--space-card-x)] py-3.5 flex flex-col gap-3`}>
          <span className={`text-[13px] font-semibold ${primaryText}`}>Then</span>
          {draft.actions.map((action, index) => (
            <div key={index} className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Action"
                value={action.kind}
                onChange={(e) =>
                  setAction(index, actionOfKind(e.target.value as AutomationAction["kind"]))
                }
                className={field}
              >
                <option value="lights">Lights</option>
                <option value="fan" disabled={fans.length === 0 && action.kind !== "fan"}>
                  Fan{fans.length === 0 ? " (none found)" : ""}
                </option>
                <option value="castStart" disabled={castDevices.length === 0 && action.kind !== "castStart"}>
                  Cast to
                </option>
                <option value="castStop">Stop casting</option>
              </select>

              {action.kind === "lights" && (
                <>
                  <select
                    aria-label="Which lights"
                    value={scopeValue(action.scope)}
                    onChange={(e) => setAction(index, { ...action, scope: parseScope(e.target.value) })}
                    className={`${field} max-w-[170px]`}
                  >
                    <option value="all">All lights</option>
                    {settings.rooms.map((room) => (
                      <option key={room} value={`room:${room}`}>
                        {room}
                      </option>
                    ))}
                    {lights.map((l) => (
                      <option key={l.ipAddress} value={`light:${lightKey(l)}`}>
                        {l.displayName}
                      </option>
                    ))}
                    {action.scope.kind === "light" &&
                      !lights.some((l) => `light:${lightKey(l)}` === scopeValue(action.scope)) && (
                        <option value={scopeValue(action.scope)}>A removed light</option>
                      )}
                  </select>
                  <select
                    aria-label="Power"
                    value={action.power ? "on" : "off"}
                    onChange={(e) => setAction(index, { ...action, power: e.target.value === "on" })}
                    className={field}
                  >
                    <option value="on">On</option>
                    <option value="off">Off</option>
                  </select>
                  {action.power && (
                    <>
                      <select
                        aria-label="Brightness"
                        value={action.brightness ?? ""}
                        onChange={(e) =>
                          setAction(index, {
                            ...action,
                            brightness: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className={field}
                      >
                        <option value="">Same brightness</option>
                        {[10, 25, 50, 75, 100].map((b) => (
                          <option key={b} value={b}>
                            {b}%
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="White temperature"
                        value={action.kelvin ?? ""}
                        onChange={(e) =>
                          setAction(index, {
                            ...action,
                            kelvin: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className={field}
                      >
                        <option value="">Same colour</option>
                        {KELVIN_OPTIONS.map((k) => (
                          <option key={k} value={k}>
                            {k}K white
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </>
              )}

              {action.kind === "fan" && (
                <>
                  <select
                    aria-label="Which fan"
                    value={action.id}
                    onChange={(e) => setAction(index, { ...action, id: e.target.value })}
                    className={`${field} max-w-[170px]`}
                  >
                    {fans.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.displayName}
                      </option>
                    ))}
                    {!fans.some((f) => f.id === action.id) && (
                      <option value={action.id}>{fanName(action.id)} (not heard yet)</option>
                    )}
                  </select>
                  <select
                    aria-label="Power"
                    value={action.power ? "on" : "off"}
                    onChange={(e) => setAction(index, { ...action, power: e.target.value === "on" })}
                    className={field}
                  >
                    <option value="on">On</option>
                    <option value="off">Off</option>
                  </select>
                  {action.power && (
                    <select
                      aria-label="Speed"
                      value={action.speed ?? ""}
                      onChange={(e) =>
                        setAction(index, {
                          ...action,
                          speed: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className={field}
                    >
                      <option value="">Same speed</option>
                      {[1, 2, 3, 4, 5, 6].map((sp) => (
                        <option key={sp} value={sp}>
                          Speed {sp}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}

              {action.kind === "castStart" && (
                <select
                  aria-label="Speaker or TV"
                  value={action.deviceId}
                  onChange={(e) => setAction(index, { ...action, deviceId: e.target.value })}
                  className={`${field} max-w-[200px]`}
                >
                  {castDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName}
                    </option>
                  ))}
                  {!castDevices.some((d) => d.id === action.deviceId) && (
                    <option value={action.deviceId}>{castName(action.deviceId)} (not found now)</option>
                  )}
                </select>
              )}

              {draft.actions.length > 1 && (
                <button
                  type="button"
                  aria-label="Remove this action"
                  title="Remove"
                  onClick={() =>
                    onChange({ ...draft, actions: draft.actions.filter((_, i) => i !== index) })
                  }
                  className={`press h-[32px] w-[32px] rounded-[10px] flex items-center justify-center cursor-pointer ml-auto ${neutralBtn}`}
                >
                  <Icon name="trash" className="w-[14px] h-[14px]" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...draft,
                actions: [...draft.actions, actionOfKind("lights")],
              })
            }
            className={`press self-start h-[30px] px-3 rounded-[10px] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${neutralBtn}`}
          >
            <Icon name="plus" className="w-[13px] h-[13px]" />
            Add action
          </button>
        </div>
      </div>

      <p
        role="status"
        aria-live="polite"
        style={{ color: errorColor }}
        className="text-[12.5px] font-medium mt-3 px-1 min-h-[18px]"
      >
        {error ?? (draft.days === 0 ? "Pick at least one day" : "")}
      </p>

      <div className="flex items-center gap-2 mt-1">
        <button
          type="button"
          onClick={onSave}
          disabled={draft.days === 0}
          style={{ backgroundColor: accentCss, color: accentInk }}
          className="press h-[36px] px-5 rounded-xl text-[12.5px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`press h-[36px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer ${neutralBtn}`}
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
