import React from "react";

export type IconName =
  | "Bulb"
  | "TableLamp"
  | "FloorLamp"
  | "CeilingLamp"
  | "DeskLamp"
  | "Chandelier"
  | "WallSconce"
  | "LightStrip"
  | "Spotlight"
  | "Candle"
  | "Nightlight"
  | "ScreenBar"
  | "power"
  | "plus"
  | "sparkles"
  | "sliders"
  | "search"
  | "refresh"
  | "zap"
  | "rotate"
  | "trash"
  | "chevron"
  | "more"
  | "sun"
  | "check"
  | "cast"
  | "speaker"
  | "stop"
  | "fan"
  | "moon"
  | "timer"
  | "tv"
  | "speakers"
  | "home"
  | "edit"
  | "grip"
  | "bed"
  | "sofa"
  | "utensils"
  | "bath"
  | "briefcase"
  | "garage"
  | "trees"
  | "door"
  | "dumbbell"
  | "gamepad"
  | "music"
  | "heart";

interface IconProps {
  name: IconName | string;
  className?: string;
}

export const Icon: React.FC<IconProps> = ({ name, className = "w-5 h-5" }) => {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: `block shrink-0 ${className}`,
    "aria-hidden": true,
    focusable: false,
  };

  switch (name) {
    case "TableLamp":
      return (
        <svg {...common}>
          <circle cx="12" cy="10" r="6" />
          <path d="M9 16.5h6" />
          <path d="M10 20h4" />
        </svg>
      );
    case "FloorLamp":
      return (
        <svg {...common}>
          <path d="M12 10v12" />
          <path d="M17.929 7.629A1 1 0 0 1 17 9H7a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 9 2h6a1 1 0 0 1 .928.629z" />
          <path d="M9 22h6" />
        </svg>
      );
    case "CeilingLamp":
      return (
        <svg {...common}>
          <path d="M12 2v5" />
          <path d="M14.829 15.998a3 3 0 1 1-5.658 0" />
          <path d="M20.92 14.606A1 1 0 0 1 20 16H4a1 1 0 0 1-.92-1.394l3-7A1 1 0 0 1 7 7h10a1 1 0 0 1 .92.606z" />
        </svg>
      );
    case "DeskLamp":
      return (
        <svg {...common}>
          <path d="M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414z" />
          <path d="m14.207 4.793-3.414 3.414" />
          <path d="M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="m9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18" />
        </svg>
      );
    case "Chandelier":
      return (
        <svg {...common}>
          <path d="M12 2v5" />
          <path d="M9 2h6" />
          <path d="M5 13c0-3 3.1-5 7-5s7 2 7 5" />
          <path d="M12 8v6" />
          <circle cx="5" cy="15.5" r="1.5" />
          <circle cx="12" cy="16.5" r="1.5" />
          <circle cx="19" cy="15.5" r="1.5" />
        </svg>
      );
    case "WallSconce":
      return (
        <svg {...common}>
          <path d="M19.929 18.629A1 1 0 0 1 19 20H9a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 11 13h6a1 1 0 0 1 .928.629z" />
          <path d="M6 3a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
          <path d="M8 6h4a2 2 0 0 1 2 2v5" />
        </svg>
      );
    case "LightStrip":
      return (
        <svg {...common}>
          <path d="M3 16c2.5-5 5-5 7.5 0s5 5 7.5 0c1-2 2-3 3-3" />
          <circle cx="6.75" cy="12.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.25" cy="19.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="18.75" cy="13.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "Spotlight":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 4h.01" />
          <path d="M20 12h.01" />
          <path d="M12 20h.01" />
          <path d="M4 12h.01" />
          <path d="M17.657 6.343h.01" />
          <path d="M17.657 17.657h.01" />
          <path d="M6.343 17.657h.01" />
          <path d="M6.343 6.343h.01" />
        </svg>
      );
    case "Candle":
      return (
        <svg {...common}>
          <path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" />
        </svg>
      );
    case "Nightlight":
      return (
        <svg {...common}>
          <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
        </svg>
      );
    case "ScreenBar":
      return (
        <svg {...common}>
          <rect width="20" height="14" x="2" y="3" rx="2" />
          <line x1="8" x2="16" y1="21" y2="21" />
          <line x1="12" x2="12" y1="17" y2="21" />
        </svg>
      );
    case "power":
      return (
        <svg {...common}>
          <path d="M12 2v10" />
          <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M5 12h14" />
          <path d="M12 5v14" />
        </svg>
      );
    case "sparkles":
      return (
        <svg {...common}>
          <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
          <path d="M20 2v4" />
          <path d="M22 4h-4" />
          <circle cx="4" cy="20" r="2" />
        </svg>
      );
    case "sliders":
      return (
        <svg {...common}>
          <path d="M10 5H3" />
          <path d="M12 19H3" />
          <path d="M14 3v4" />
          <path d="M16 17v4" />
          <path d="M21 12h-9" />
          <path d="M21 19h-5" />
          <path d="M21 5h-7" />
          <path d="M8 10v4" />
          <path d="M8 12H3" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <path d="m21 21-4.34-4.34" />
          <circle cx="11" cy="11" r="8" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
          <path d="M8 16H3v5" />
        </svg>
      );
    case "zap":
      return (
        <svg {...common}>
          <path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z" />
        </svg>
      );
    case "rotate":
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          <path d="M3 6h18" />
          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    case "cast":
      return (
        <svg {...common}>
          <path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
          <path d="M2 12a9 9 0 0 1 8 8" />
          <path d="M2 16a5 5 0 0 1 4 4" />
          <line x1="2" x2="2.01" y1="20" y2="20" />
        </svg>
      );
    case "speaker":
      return (
        <svg {...common}>
          <rect width="16" height="20" x="4" y="2" rx="2" />
          <path d="M12 6h.01" />
          <circle cx="12" cy="14" r="4" />
          <path d="M12 14h.01" />
        </svg>
      );
    case "fan":
      return (
        <svg {...common}>
          <path d="M10.8 11.2C9.3 9.4 8 7.6 8.6 5.4 9.3 3 12.4 2.6 13.6 4.4c1.2 1.8.5 4.3-1 6" />
          <path d="M12.9 12.6c2.3-.4 4.5-.6 6.1 1 1.8 1.8.6 4.7-1.6 4.8-2.2.2-4-1.6-4.6-3.4" />
          <path d="M11.2 13.6c-.8 2.2-1.8 4.2-4 4.8-2.4.6-4.3-1.9-3.3-3.8 1-2 3.5-2.6 5.4-2.3" />
          <circle cx="12" cy="12" r="1.6" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      );
    case "timer":
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 1.5" />
          <path d="M10 2h4" />
        </svg>
      );
    case "tv":
      return (
        <svg {...common}>
          <rect width="20" height="14" x="2" y="3" rx="2" />
          <path d="M8 21h8" />
          <path d="M12 17v4" />
        </svg>
      );
    case "speakers":
      return (
        <svg {...common}>
          <rect width="10" height="16" x="2" y="5" rx="2" />
          <circle cx="7" cy="14" r="2.5" />
          <path d="M14 7.5V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
          <path d="M18 7h.01" />
        </svg>
      );
    case "stop":
      return (
        <svg {...common}>
          <rect width="12" height="12" x="6" y="6" rx="2.5" />
        </svg>
      );
    case "home":
      return (
        <svg {...common}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "edit":
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case "grip":
      return (
        <svg {...common}>
          <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case "bed":
      return (
        <svg {...common}>
          <path d="M2 4v16" />
          <path d="M2 8h18a2 2 0 0 1 2 2v10" />
          <path d="M2 17h20" />
          <path d="M6 8v9" />
        </svg>
      );
    case "sofa":
      return (
        <svg {...common}>
          <path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3" />
          <path d="M2 11v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v2H6v-2a2 2 0 0 0-4 0Z" />
          <path d="M4 18v2" />
          <path d="M20 18v2" />
        </svg>
      );
    case "utensils":
      return (
        <svg {...common}>
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
    case "bath":
      return (
        <svg {...common}>
          <path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.683 3 4 3.683 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
          <line x1="10" x2="8" y1="5" y2="7" />
          <line x1="2" x2="22" y1="12" y2="12" />
          <line x1="7" x2="7" y1="19" y2="21" />
          <line x1="17" x2="17" y1="19" y2="21" />
        </svg>
      );
    case "briefcase":
      return (
        <svg {...common}>
          <rect width="20" height="14" x="2" y="7" rx="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case "garage":
      return (
        <svg {...common}>
          <path d="M20 20V8l-8-5-8 5v12" />
          <path d="M6 20v-9h12v9" />
          <path d="M6 14h12" />
          <path d="M6 17h12" />
        </svg>
      );
    case "trees":
      return (
        <svg {...common}>
          <path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z" />
          <path d="M7 16v6" />
          <path d="M13 19v3" />
          <path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5" />
        </svg>
      );
    case "door":
      return (
        <svg {...common}>
          <path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14" />
          <path d="M2 20h20" />
          <path d="M14 12v.01" />
        </svg>
      );
    case "dumbbell":
      return (
        <svg {...common}>
          <path d="m6.5 6.5 11 11" />
          <path d="m21 21-1-1" />
          <path d="m3 3 1 1" />
          <path d="m18 22 4-4" />
          <path d="m2 6 4-4" />
          <path d="m3 10 7-7" />
          <path d="m14 21 7-7" />
        </svg>
      );
    case "gamepad":
      return (
        <svg {...common}>
          <line x1="6" x2="10" y1="12" y2="12" />
          <line x1="8" x2="8" y1="10" y2="14" />
          <line x1="15" x2="15.01" y1="13" y2="13" />
          <line x1="18" x2="18.01" y1="11" y2="11" />
          <rect width="20" height="12" x="2" y="6" rx="2" />
        </svg>
      );
    case "music":
      return (
        <svg {...common}>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );
    case "heart":
      return (
        <svg {...common}>
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      );
    case "Bulb":
    default:
      return (
        <svg {...common}>
          <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
          <path d="M9 18h6" />
          <path d="M10 22h4" />
        </svg>
      );
  }
};
