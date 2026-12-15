import React from "react";
import { rgbToCss } from "../lib/color";
import type { Rgb } from "../types";

const VIOLET: Rgb[] = [
  { r: 201, g: 190, b: 255 },
  { r: 91, g: 61, b: 245 },
  { r: 20, g: 10, b: 82 },
];
const SPOTS = ["22% 12%", "46% 4%", "8% 34%"];

/** Swiss backdrop: a soft bloom in the colours of the lights that are on, a four-column grid and grain. */
export const SwissField: React.FC<{ colors: Rgb[] }> = ({ colors }) => {
  const bloom = (colors.length > 0 ? colors.slice(0, 3) : VIOLET)
    .map((c, i) => `radial-gradient(circle at ${SPOTS[i]}, ${rgbToCss(c, 0.5)}, transparent 36%)`)
    .join(", ");
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <div className="absolute inset-0 blur-2xl" style={{ backgroundImage: bloom }} />
      <div className="swiss-grid absolute inset-0" />
    </div>
  );
};
