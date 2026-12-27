"use client";

import { useEffect, useMemo, useState } from "react";
import { isDiagnosticEntry, loadActivityLog } from "@/lib/activity-log";
import { THEMES, saveTheme } from "@/lib/appearance";
import { loadBrief, pinBrief, type BriefPin } from "@/lib/mission-brief";
import type { Headline } from "@/lib/news";
import { placeForHeadline } from "@/lib/headline-place";

export type PaletteAction = {
  id: string;
  label: string;
  detail: string;
  run: () => void;
};

export default function CommandPalette({
  open,
  headlines,
  views,
  onClose,
  onOpenView,
  onBrief,
  onMap,
}: {
  open: boolean;
  headlines: Headline[];
  views: { id: string; label: string }[];
  onClose: () => void;
  onOpenView: (id: string) => void;
  onBrief: () => void;
  onMap: (box: string, lat: number, lon: number, label: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
  }, [open]);

  const actions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows: PaletteAction[] = [];
    for (const view of views) {
      rows.push({
        id: `view-${view.id}`,
        label: view.label,
        detail: "Open this page",
        run: () => onOpenView(view.id),
      });
    }
    rows.push({ id: "brief", label: "Open situation brief", detail: "Pinned headline, stream, and sky sector", run: onBrief });
    for (const theme of THEMES) {
      rows.push({
        id: `theme-${theme.id}`,
        label: `Theme: ${theme.label}`,
        detail: theme.detail,
        run: () => saveTheme(theme.id),
      });
    }
    for (const item of headlines.slice(0, 24)) {
      const place = placeForHeadline(item.title);
      rows.push({
        id: `news-${item.id}`,
        label: item.title,
        detail: `${item.source}${place ? ` · ${place.label}` : ""}`,
        run: () => {
          pinBrief({ kind: "headline", id: item.id, title: item.title, detail: item.source, href: item.url });
          if (place) onMap(place.box, place.lat, place.lon, place.label);
          else window.open(item.url, "_blank", "noreferrer");
        },
      });
    }
    for (const item of loadActivityLog().filter((entry) => isDiagnosticEntry(entry)).slice(-30).reverse()) {
      rows.push({
        id: `log-${item.id}`,
        label: item.text,
        detail: item.detail || item.kind,
        run: () => onOpenView("dashboard"),
      });
    }
    for (const pin of loadBrief()) {
      rows.push({
        id: `pin-${pin.kind}-${pin.id}`,
        label: pin.title,
        detail: `Pinned ${pin.kind}`,
        run: onBrief,
      });
    }
    const words = needle.split(/\s+/).filter(Boolean);
    return rows.filter((row) => !words.length || words.every((word) => `${row.label} ${row.detail}`.toLowerCase().includes(word))).slice(0, 20);
  }, [headlines, onBrief, onMap, onOpenView, query, views]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((value) => Math.min(actions.length - 1, value + 1));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((value) => Math.max(0, value - 1));
      }
      if (event.key === "Enter" && actions[active]) {
        event.preventDefault();
        actions[active].run();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, active, onClose, open]);

  if (!open) return null;
  return (
    <div className="palette-gate" role="dialog" aria-modal="true" aria-label="Command palette" onClick={onClose}>
      <div className="palette-card" onClick={(event) => event.stopPropagation()}>
        <input
          autoFocus
          value={query}
          placeholder="Search pages, headlines, and activity"
          aria-label="Search Smooth Orion"
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
        />
        <ul>
          {actions.map((action, index) => (
            <li key={action.id}>
              <button type="button" data-active={index === active ? "true" : "false"} onClick={() => { action.run(); onClose(); }}>
                <strong>{action.label}</strong>
                <em>{action.detail}</em>
              </button>
            </li>
          ))}
        </ul>
        <p>Ctrl or Cmd + K · Enter to open · Esc to close</p>
      </div>
    </div>
  );
}

export function pinHeadline(item: Headline) {
  const pin: BriefPin = { kind: "headline", id: item.id, title: item.title, detail: item.source, href: item.url };
  return pinBrief(pin);
}
