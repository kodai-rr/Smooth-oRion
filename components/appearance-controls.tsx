"use client";

import { useEffect, useState } from "react";
import { APPEARANCE_EVENT, readAppearance, saveAppearance, type Appearance } from "@/lib/appearance";
import ThemePicker from "./theme-picker";

export default function AppearanceControls({ compact = false }: { compact?: boolean }) {
  const [look, setLook] = useState<Appearance>({ theme: "orion", accent: "cyan", density: "comfortable", motion: "full" });

  useEffect(() => {
    setLook(readAppearance());
    const sync = () => setLook(readAppearance());
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  function update(patch: Partial<Appearance>) {
    setLook(saveAppearance({ ...look, ...patch }));
  }

  return (
    <div className={`appearance-controls${compact ? " compact" : ""}`}>
      {compact ? null : <p className="account-kicker">Appearance</p>}
      <ThemePicker compact={compact} />
      <p className="appearance-label">Accent</p>
      <div className="tracker-pills" role="group" aria-label="Accent colour">
        {(["cyan", "amber", "green", "violet"] as const).map((accent) => (
          <button key={accent} type="button" className="ghost accent-pill" data-accent={accent} data-active={look.accent === accent} onClick={() => update({ accent })}>
            {accent}
          </button>
        ))}
      </div>
      <p className="appearance-label">Density</p>
      <div className="tracker-pills" role="group" aria-label="Panel density">
        <button type="button" className="ghost" data-active={look.density === "comfortable"} onClick={() => update({ density: "comfortable" })}>Comfortable</button>
        <button type="button" className="ghost" data-active={look.density === "compact"} onClick={() => update({ density: "compact" })}>Compact</button>
      </div>
      <p className="appearance-label">Motion</p>
      <div className="tracker-pills" role="group" aria-label="Animation level">
        {(["full", "subtle", "reduced"] as const).map((motion) => (
          <button key={motion} type="button" className="ghost" data-active={look.motion === motion} onClick={() => update({ motion })}>
            {motion}
          </button>
        ))}
      </div>
    </div>
  );
}
