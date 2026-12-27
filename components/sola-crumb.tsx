"use client";

import { ChevronLeft } from "lucide-react";
import { locationPill, type SolaDepth } from "@/lib/sola-view";
import type { WorldId } from "@/lib/solar";

export function SolaCrumb({
  depth,
  world,
  onBack,
  onDepth,
  showPill = true,
}: {
  depth: SolaDepth;
  world: WorldId;
  onBack: () => void;
  onDepth: (next: SolaDepth) => void;
  showPill?: boolean;
}) {
  return (
    <>
      <div className="sola-crumb" role="navigation" aria-label="Sola depth">
        <button type="button" className="sola-back" onClick={onBack}>
          <ChevronLeft size={15} strokeWidth={2} />
          Back
        </button>
        <div className="sola-crumb-steps">
          <button type="button" data-active={depth === "system"} onClick={() => onDepth("system")}>SYS</button>
          <span aria-hidden="true">·</span>
          <button type="button" data-active={depth === "obj"} onClick={() => onDepth("obj")}>OBJ</button>
          <span aria-hidden="true">·</span>
          <button type="button" data-active={depth === "ground"} onClick={() => onDepth("ground")}>GND</button>
        </div>
      </div>
      {showPill ? <div className="sola-pill" aria-live="polite">{locationPill(depth, world)}</div> : null}
    </>
  );
}
