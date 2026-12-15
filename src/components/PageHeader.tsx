import React from "react";
import type { Theme } from "../types";

interface PageHeaderProps {
  theme: Theme;
  title: string;
  count?: number;
  /** One line under the title. */
  note?: string;
  /** Show the Swiss/Revu brand eyebrow above the heading. */
  showBrand?: boolean;
  children?: React.ReactNode;
}

/** A panel's title with its actions on the right. Poster's navigation already names the panel. */
export const PageHeader: React.FC<PageHeaderProps> = ({
  theme,
  title,
  count,
  note,
  showBrand = true,
  children,
}) => {
  if (theme === "Poster" && !note && !children) {
    return <h1 className="sr-only">{title}</h1>;
  }

  return (
    <header className="shrink-0 flex items-end justify-between gap-4 mb-5 px-1">
      <div className="min-w-0">
        {showBrand && (theme === "Swiss" || theme === "Revu") && (
          <div className="brand">
            <span aria-hidden="true" className="brand-mark" />
            Zuri
            {theme === "Swiss" && <span className="opacity-60">/ Local light control</span>}
          </div>
        )}
        <h1
          className={
            theme === "Poster"
              ? "sr-only"
              : "text-[clamp(22px,2.7vw,32px)] font-semibold leading-none tracking-[-0.02em] text-ink"
          }
        >
          {title}
          {theme !== "Glass" && count ? <sup>{count}</sup> : null}
        </h1>
        {note && <p className="text-[12.5px] mt-1.5 text-ink/75">{note}</p>}
      </div>
      {children}
    </header>
  );
};
