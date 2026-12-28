import React, { useState } from "react";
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
import { PageHeader } from "./PageHeader";
import { Select } from "./Select";
import { Switch } from "./Switch";
import { TimePicker } from "./TimePicker";

interface AutomationsPaneProps {
  settings: SettingsDto;
  lights: LightDto[];
  fans: FanDto[];
  castDevices: CastDeviceDto[];
  showBrand?: boolean;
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

const describeNextRun = (automation: Automation): string | null => {
  if (!automation.enabled || (automation.days & EVERY_DAY) === 0) return null;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // JS getDay(): 0=Sun..6=Sat -> bit index: 0=Mon..6=Sun
  const todayBit = (now.getDay() + 6) % 7;
  for (let offset = 0; offset < 7; offset++) {
    const bit = (todayBit + offset) % 7;
    if ((automation.days & (1 << bit)) === 0) continue;
    if (offset === 0 && automation.minuteOfDay <= nowMinutes) continue;
    const time = formatTime(automation.minuteOfDay);
    if (offset === 0) return `Today ${time}`;
    if (offset === 1) return `Tomorrow ${time}`;
    return `${DAY_LABELS[bit]} ${time}`;
  }
  return null;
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
  showBrand = true,
  onSave,
  onDelete,
  onRun,
}) => {
  const [draft, setDraft] = useState<Automation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";
  const primaryText = "text-ink";
  const mutedText = "text-ink/75";
  const cardSurface = "surface";
  const divider = "border-hairline";
  const neutralBtn = "btn-quiet";
  const field = `h-[32px] px-2.5 rounded-control border text-[12.5px] outline-none transition-colors field`;
  const errorColor = "var(--danger)";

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
    <div className="h-full flex flex-col p-1 pb-[var(--dock-clearance)] overflow-y-auto zuri-scroll">
      <PageHeader
        theme={settings.theme}
        title="Automations"
        count={settings.automations.length}
        note="Change lights, fans and speakers at set times. They run while Zuri is open or in the tray."
        showBrand={showBrand}
      >
        <button
          type="button"
          onClick={() => setDraft(blankAutomation())}
          style={{ backgroundColor: accentCss, color: accentInk }}
          className="press h-[34px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90"
        >
          <Icon name="plus" className="w-[14px] h-[14px]" />
          New
        </button>
      </PageHeader>

      {!settings.minimizeToTray && settings.automations.some((a) => a.enabled) && (
        <p
          className={`text-[12px] mb-3 px-3 py-2 rounded-pop border ${cardSurface} ${primaryText}`}
        >
          Closing the window quits Zuri, so automations stop until you open it again. Turn on
          “Keep running in the tray” in Settings to keep them going.
        </p>
      )}

      {settings.automations.length === 0 ? (
        <div className={`rounded-card border ${cardSurface}`}>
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
              className={`animate-rise rounded-card border ${cardSurface} ${a.enabled ? "" : "opacity-70"}`}
            >
              <div className="flex items-center gap-3.5 px-[var(--space-card-x)] py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className={`figure text-[20px] font-semibold tabular-nums ${primaryText}`}>
                      {formatTime(a.minuteOfDay)}
                    </span>
                    <span className={`text-[14px] font-semibold truncate ${primaryText}`}>
                      {a.name}
                    </span>
                  </div>
                  <div className={`text-[12px] mt-0.5 flex items-center gap-2 flex-wrap ${mutedText}`}>
                    <span>{describeDays(a.days)}</span>
                    {(() => {
                      const next = describeNextRun(a);
                      return next ? (
                        <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-wash tabular-nums text-ink/80">
                          Next: {next}
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>
                <Switch
                  checked={a.enabled}
                  label={`${a.name} enabled`}
                  accentCss={accentCss}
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
                      className="press h-[30px] px-3 rounded-control text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(null)}
                      className={`press h-[30px] px-3 rounded-control text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => run(a)}
                      className={`press h-[30px] px-3 rounded-control text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Run now
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...structuredClone(a),
                          id: newId(),
                          name: `${a.name} copy`.slice(0, 60),
                        })
                      }
                      className={`press h-[30px] px-3 rounded-control text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft(structuredClone(a))}
                      className={`press h-[30px] px-3 rounded-control text-[12px] font-semibold cursor-pointer shrink-0 ${neutralBtn}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${a.name}`}
                      title="Delete"
                      onClick={() => setPendingDelete(a.id)}
                      className={`press h-[30px] w-[30px] rounded-control flex items-center justify-center cursor-pointer shrink-0 ${neutralBtn}`}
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
  const accentCss = "var(--accent-color)";
  const accentInk = "var(--on-accent)";
  const primaryText = "text-ink";
  const mutedText = "text-ink/75";
  const divider = "border-hairline";
  const label = `text-[12px] font-medium w-[64px] shrink-0 ${mutedText}`;

  const setAction = (index: number, action: AutomationAction) =>
    onChange({ ...draft, actions: draft.actions.map((a, i) => (i === index ? action : a)) });

  const moveAction = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.actions.length) return;
    const next = [...draft.actions];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange({ ...draft, actions: next });
  };

  const duplicateAction = (index: number) => {
    const copy = structuredClone(draft.actions[index]);
    const next = [...draft.actions];
    next.splice(index + 1, 0, copy);
    onChange({ ...draft, actions: next });
  };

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
    <div className="h-full flex flex-col p-1 pb-[var(--dock-clearance)] overflow-y-auto zuri-scroll">
      <h2 className={`shrink-0 text-[clamp(18px,2vw,24px)] font-semibold leading-tight mb-4 ${primaryText}`}>
        {isNew ? "New automation" : "Edit automation"}
      </h2>

      <div className={`rounded-card border ${cardSurface}`}>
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
          <div className="flex items-center gap-3">
            <span className={label}>Time</span>
            <TimePicker
              ariaLabel="Time"
              minuteOfDay={draft.minuteOfDay}
              onChange={(minutes) => onChange({ ...draft, minuteOfDay: minutes })}
            />
          </div>
          <div className="flex flex-col gap-2">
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
                    className={`press h-[30px] w-[40px] rounded-control text-[12px] font-semibold cursor-pointer ${
                      on ? "" : neutralBtn
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 pl-[76px] flex-wrap">
              {(
                [
                  { label: "Every day", mask: EVERY_DAY },
                  { label: "Weekdays", mask: WEEKDAYS },
                  { label: "Weekends", mask: WEEKENDS },
                ] as const
              ).map((preset) => {
                const active = (draft.days & EVERY_DAY) === preset.mask;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...draft, days: preset.mask })}
                    className={`press h-[24px] px-2.5 rounded-full text-[11px] font-semibold cursor-pointer border transition-colors ${
                      active
                        ? "bg-wash-strong border-ink/30 text-ink"
                        : "bg-wash/40 hover:bg-wash border-transparent text-ink/70"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className={`border-t ${divider} px-[var(--space-card-x)] py-3.5 flex flex-col gap-3`}>
          <span className={`text-[13px] font-semibold ${primaryText}`}>Then</span>
          {draft.actions.map((action, index) => (
            <div key={index} className="flex items-center gap-2 flex-wrap">
              <Select
                ariaLabel="Action"
                value={action.kind}
                onChange={(val) =>
                  setAction(index, actionOfKind(val as AutomationAction["kind"]))
                }
                options={[
                  { value: "lights", label: "Lights" },
                  {
                    value: "fan",
                    label: `Fan${fans.length === 0 ? " (none found)" : ""}`,
                    disabled: fans.length === 0 && action.kind !== "fan",
                  },
                  {
                    value: "castStart",
                    label: "Cast to",
                    disabled: castDevices.length === 0 && action.kind !== "castStart",
                  },
                  { value: "castStop", label: "Stop casting" },
                ]}
              />

              {action.kind === "lights" && (
                <>
                  <Select
                    ariaLabel="Which lights"
                    value={scopeValue(action.scope)}
                    onChange={(val) => setAction(index, { ...action, scope: parseScope(val) })}
                    className="max-w-[170px]"
                    options={[
                      { value: "all", label: "All lights" },
                      ...settings.rooms.map((room) => ({
                        value: `room:${room}`,
                        label: room,
                      })),
                      ...lights.map((l) => ({
                        value: `light:${lightKey(l)}`,
                        label: l.displayName,
                      })),
                      ...(action.scope.kind === "light" &&
                      !lights.some((l) => `light:${lightKey(l)}` === scopeValue(action.scope))
                        ? [{ value: scopeValue(action.scope), label: "A removed light" }]
                        : []),
                    ]}
                  />
                  <Select
                    ariaLabel="Power"
                    value={action.power ? "on" : "off"}
                    onChange={(val) => setAction(index, { ...action, power: val === "on" })}
                    options={[
                      { value: "on", label: "On" },
                      { value: "off", label: "Off" },
                    ]}
                  />
                  {action.power && (
                    <>
                      <Select
                        ariaLabel="Brightness"
                        value={action.brightness != null ? String(action.brightness) : ""}
                        onChange={(val) =>
                          setAction(index, {
                            ...action,
                            brightness: val ? Number(val) : null,
                          })
                        }
                        options={[
                          { value: "", label: "Same brightness" },
                          ...[10, 25, 50, 75, 100].map((b) => ({
                            value: String(b),
                            label: `${b}%`,
                          })),
                        ]}
                      />
                      <Select
                        ariaLabel="White temperature"
                        value={action.kelvin != null ? String(action.kelvin) : ""}
                        onChange={(val) =>
                          setAction(index, {
                            ...action,
                            kelvin: val ? Number(val) : null,
                          })
                        }
                        options={[
                          { value: "", label: "Same colour" },
                          ...KELVIN_OPTIONS.map((k) => ({
                            value: String(k),
                            label: `${k}K white`,
                          })),
                        ]}
                      />
                    </>
                  )}
                </>
              )}

              {action.kind === "fan" && (
                <>
                  <Select
                    ariaLabel="Which fan"
                    value={action.id}
                    onChange={(val) => setAction(index, { ...action, id: val })}
                    className="max-w-[170px]"
                    options={[
                      ...fans.map((f) => ({
                        value: f.id,
                        label: f.displayName,
                      })),
                      ...(!fans.some((f) => f.id === action.id)
                        ? [{ value: action.id, label: `${fanName(action.id)} (not heard yet)` }]
                        : []),
                    ]}
                  />
                  <Select
                    ariaLabel="Power"
                    value={action.power ? "on" : "off"}
                    onChange={(val) => setAction(index, { ...action, power: val === "on" })}
                    options={[
                      { value: "on", label: "On" },
                      { value: "off", label: "Off" },
                    ]}
                  />
                  {action.power && (
                    <Select
                      ariaLabel="Speed"
                      value={action.speed != null ? String(action.speed) : ""}
                      onChange={(val) =>
                        setAction(index, {
                          ...action,
                          speed: val ? Number(val) : null,
                        })
                      }
                      options={[
                        { value: "", label: "Same speed" },
                        ...[1, 2, 3, 4, 5, 6].map((sp) => ({
                          value: String(sp),
                          label: `Speed ${sp}`,
                        })),
                      ]}
                    />
                  )}
                </>
              )}

              {action.kind === "castStart" && (
                <Select
                  ariaLabel="Speaker or TV"
                  value={action.deviceId}
                  onChange={(val) => setAction(index, { ...action, deviceId: val })}
                  className="max-w-[200px]"
                  options={[
                    ...castDevices.map((d) => ({
                      value: d.id,
                      label: d.displayName,
                    })),
                    ...(!castDevices.some((d) => d.id === action.deviceId)
                      ? [{ value: action.deviceId, label: `${castName(action.deviceId)} (not found now)` }]
                      : []),
                  ]}
                />
              )}

              <div className="flex items-center gap-1 ml-auto shrink-0">
                {draft.actions.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Move action up"
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => moveAction(index, -1)}
                      className={`press h-[30px] w-[30px] rounded-control flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${neutralBtn}`}
                    >
                      <Icon name="chevron" className="w-[14px] h-[14px] rotate-180" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move action down"
                      title="Move down"
                      disabled={index === draft.actions.length - 1}
                      onClick={() => moveAction(index, 1)}
                      className={`press h-[30px] w-[30px] rounded-control flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${neutralBtn}`}
                    >
                      <Icon name="chevron" className="w-[14px] h-[14px]" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label="Duplicate this action"
                  title="Duplicate"
                  onClick={() => duplicateAction(index)}
                  className={`press h-[30px] w-[30px] rounded-control flex items-center justify-center cursor-pointer ${neutralBtn}`}
                >
                  <Icon name="plus" className="w-[13px] h-[13px]" />
                </button>
                {draft.actions.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove this action"
                    title="Remove"
                    onClick={() =>
                      onChange({ ...draft, actions: draft.actions.filter((_, i) => i !== index) })
                    }
                    className={`press h-[30px] w-[30px] rounded-control flex items-center justify-center cursor-pointer ${neutralBtn}`}
                  >
                    <Icon name="trash" className="w-[14px] h-[14px]" />
                  </button>
                )}
              </div>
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
            className={`press self-start h-[30px] px-3 rounded-control text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${neutralBtn}`}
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
