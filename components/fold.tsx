"use client";

import { useId, useState, type ReactNode } from "react";

export default function Fold({
  title,
  summary,
  children,
  defaultOpen = false,
}: {
  title: string;
  summary: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <section className="fold" data-open={open ? "1" : "0"}>
      <button
        type="button"
        className="fold-head"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="fold-copy">
          <strong>{title}</strong>
          <em>{summary}</em>
        </span>
        <span className="fold-mark" aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      <div className="fold-panel" id={panelId} role="region" aria-label={title} inert={!open} aria-hidden={!open}>
        <div className="fold-body">{children}</div>
      </div>
    </section>
  );
}
