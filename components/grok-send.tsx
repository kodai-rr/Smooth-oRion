"use client";

import { useState } from "react";

export default function GrokSend({
  ready,
  kind,
  title,
  text,
  onNeedLink,
}: {
  ready: boolean;
  kind: "draft" | "summary" | "task";
  title: string;
  text: string;
  onNeedLink: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!ready) {
      onNeedLink();
      return;
    }
    if (!text.trim()) {
      setNote("Write something before sending it to Grok Bot.");
      return;
    }
    setBusy(true);
    setNote("");
    try {
      const response = await fetch("/api/grok-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", kind, title, text }),
      });
      const body = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Grok Bot did not accept that request.");
      setNote("Sent. Check the Grok Bot chat for the result.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Grok Bot did not accept that request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grok-send">
      <button className="secondary" type="button" disabled={busy} onClick={() => void send()}>
        {busy ? "Sending" : "Send to Grok Bot"}
      </button>
      {note ? <p className="desk-fault" role="status">{note}</p> : null}
    </div>
  );
}
