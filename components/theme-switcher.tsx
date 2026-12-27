"use client";

import { useEffect, useRef, useState } from "react";
import { APPEARANCE_EVENT, THEMES, readAppearance, saveTheme, type Theme } from "@/lib/appearance";

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState<Theme>("orion");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = THEMES.find((item) => item.id === theme) || THEMES[0];

  useEffect(() => {
    setTheme(readAppearance().theme);
    const sync = () => setTheme(readAppearance().theme);
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="theme-switcher" ref={box}>
      <button
        className="ghost"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Theme: ${current.label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="theme-swatch-colors" aria-hidden="true">
          {current.swatch.map((color) => <i key={color} style={{ background: color }} />)}
        </span>
        Theme
      </button>
      {open ? (
        <div className="theme-switcher-menu" role="listbox" aria-label="Switch theme">
          {THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={theme === item.id}
              data-active={theme === item.id ? "true" : "false"}
              onClick={() => {
                setTheme(saveTheme(item.id).theme);
                setOpen(false);
              }}
            >
              <span className="theme-swatch-colors" aria-hidden="true">
                {item.swatch.map((color) => <i key={color} style={{ background: color }} />)}
              </span>
              <span>
                <strong>{item.label}</strong>
                <em>{item.detail}</em>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
