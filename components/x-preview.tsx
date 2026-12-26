"use client";

import { useState } from "react";
import { shareIntentUrl, type XPreview } from "@/lib/x-share";

export default function XPreview({ draft }: { draft: string }) {
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState<XPreview | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setNote("");
    setPreview(null);
    try {
      const response = await fetch(`/api/x/preview?url=${encodeURIComponent(url)}`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { preview?: XPreview; error?: string } | null;
      if (!response.ok || !body?.preview) throw new Error(body?.error || "That post could not be previewed.");
      setPreview(body.preview);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "That post could not be previewed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="x-preview">
      <label>
        Preview a public X post
        <input
          value={url}
          placeholder="https://x.com/name/status/123"
          aria-label="Public X post link"
          onChange={(event) => setUrl(event.target.value)}
        />
      </label>
      <div className="desk-publish-actions">
        <button className="secondary" type="button" disabled={busy || !url.trim()} onClick={() => void load()}>
          {busy ? "Loading" : "Preview post"}
        </button>
        <a className="secondary" href={shareIntentUrl(draft)} target="_blank" rel="noreferrer">
          Share draft on X
        </a>
      </div>
      {note ? <p className="desk-fault" role="status">{note}</p> : null}
      {preview ? (
        <article className="x-preview-card">
          <strong>{preview.authorName}</strong>
          <p>{preview.text || "This post has no text preview."}</p>
          <a href={preview.url} target="_blank" rel="noreferrer">Open on X</a>
        </article>
      ) : null}
    </div>
  );
}
