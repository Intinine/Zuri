import React from "react";

interface SwitchProps {
  checked: boolean;
  label: string;
  accentCss: string;
  isLight: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

/** Accessible on/off switch whose knob springs across with a slight overshoot. */
export const Switch: React.FC<SwitchProps> = ({
  checked,
  label,
  accentCss,
  isLight,
  disabled = false,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    style={checked ? { backgroundColor: accentCss } : undefined}
    className={`group/switch press relative w-[42px] h-[24px] shrink-0 rounded-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-color)] ${
      checked ? "" : isLight ? "bg-black/[0.18]" : "bg-white/[0.20]"
    }`}
  >
    <span
      className={`absolute top-[3px] left-[3px] h-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-[transform,width] duration-[var(--dur-slow)] ease-[var(--ease-spring)] group-active/switch:w-[22px] ${
        checked
          ? "w-[18px] translate-x-[18px] group-active/switch:translate-x-[14px]"
          : "w-[18px] translate-x-0"
      }`}
    />
  </button>
);
