"use client";

import { useEffect, useState } from "react";
import { APPEARANCE_EVENT, THEMES, readAppearance, saveTheme, type Theme } from "@/lib/appearance";

export default function ThemePicker({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>("orion");

  useEffect(() => {
    setTheme(readAppearance().theme);
    const sync = () => setTheme(readAppearance().theme);
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  return (
    <div className={`theme-picker${compact ? " compact" : ""}`}>
      {compact ? null : <p className="appearance-label">Theme</p>}
      <div className="theme-swatches" role="listbox" aria-label="App theme">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            className="theme-swatch"
            aria-selected={theme === item.id}
            data-active={theme === item.id ? "true" : "false"}
            onClick={() => setTheme(saveTheme(item.id).theme)}
          >
            <span className="theme-swatch-colors" aria-hidden="true">
              {item.swatch.map((color) => <i key={color} style={{ background: color }} />)}
            </span>
            <strong>{item.label}</strong>
            {compact ? null : <em>{item.detail}</em>}
          </button>
        ))}
      </div>
    </div>
  );
}
