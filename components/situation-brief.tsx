"use client";

import { useEffect, useState } from "react";
import { BRIEF_EVENT, loadBrief, unpinBrief, type BriefPin } from "@/lib/mission-brief";
import GrokSend from "./grok-send";

export default function SituationBrief({
  open,
  grokReady,
  onClose,
  onStudio,
  onOpen,
  onNeedLink,
}: {
  open: boolean;
  grokReady: boolean;
  onClose: () => void;
  onStudio: (text: string) => void;
  onOpen: (pin: BriefPin) => void;
  onNeedLink: () => void;
}) {
  const [pins, setPins] = useState<BriefPin[]>([]);
  useEffect(() => {
    const pull = () => setPins(loadBrief());
    pull();
    window.addEventListener(BRIEF_EVENT, pull);
    return () => window.removeEventListener(BRIEF_EVENT, pull);
  }, []);
  if (!open) return null;
  const summary = pins.map((pin) => `${pin.kind}: ${pin.title}`).join("\n") || "No pins yet.";
  return (
    <div className="palette-gate" role="dialog" aria-modal="true" aria-label="Situation brief" onClick={onClose}>
      <article className="brief-card" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p className="eyebrow">Situation room</p>
            <h2>Live brief</h2>
          </div>
          <button type="button" onClick={onClose}>Close</button>
        </header>
        <p>Pin a headline, a live stream, and a Sola Skimer sector. The brief stays on this device.</p>
        {pins.length ? (
          <ul>
            {pins.map((pin) => (
              <li key={`${pin.kind}-${pin.id}`}>
                <button type="button" onClick={() => onOpen(pin)}>
                  <strong>{pin.title}</strong>
                  <em>{pin.kind} · {pin.detail}</em>
                </button>
                <button type="button" onClick={() => setPins(unpinBrief(pin.kind, pin.id))}>Remove</button>
              </li>
            ))}
          </ul>
        ) : <p>Nothing pinned yet. Use Ctrl or Cmd + K, or pin a headline from the Dashboard.</p>}
        <div className="brief-actions">
          <button type="button" onClick={() => onStudio(summary)}>Send brief to Studio</button>
          <GrokSend ready={grokReady} kind="summary" title="Situation brief" text={summary} onNeedLink={onNeedLink} />
        </div>
      </article>
    </div>
  );
}
