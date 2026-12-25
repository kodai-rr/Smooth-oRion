"use client";

import { useEffect, useState } from "react";
import RelayShare from "@/components/relay-share";

type StoredRelay = {
  id: string;
  kind: "local" | "personal";
  name: string;
  createdAt: number;
  active: boolean;
  credentials?: { label: string; url: string }[];
};

type StoreStatus = {
  relays?: StoredRelay[];
  local?: { running?: boolean; local?: string; network?: string[] };
  personal?: { running?: boolean; local?: string; network?: string[] };
};

function when(at: number) {
  if (!at) return "";
  return new Date(at).toLocaleString("en-SG", { timeZone: "Asia/Singapore", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function RelayStore({ kind, onChanged }: { kind?: "local" | "personal" | "custom"; onChanged?: (status: StoreStatus) => void }) {
  const [relays, setRelays] = useState<StoredRelay[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function load() {
    try {
      const response = await fetch("/api/relays");
      if (!response.ok) return;
      const body = await response.json() as StoreStatus;
      const list = body.relays || [];
      const next = kind === "local" ? list.filter((item) => item.kind === "local") : kind === "custom" || kind === "personal" ? list.filter((item) => item.kind === "personal") : list;
      setRelays(next);
      setDrafts((current) => {
        const kept: Record<string, string> = {};
        for (const relay of next) kept[relay.id] = current[relay.id] ?? relay.name;
        return kept;
      });
    } catch {
      // The stored relay list stays as it was.
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [kind]);

  async function act(body: Record<string, string>, done: string) {
    setBusy(done);
    try {
      const response = await fetch("/api/relays", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const next = await response.json() as StoreStatus;
      if (!response.ok) {
        setNote("That stored relay did not change.");
        return;
      }
      const list = next.relays || [];
      const shown = kind === "local" ? list.filter((item) => item.kind === "local") : kind === "custom" || kind === "personal" ? list.filter((item) => item.kind === "personal") : list;
      setRelays(shown);
      setDrafts((current) => {
        const kept: Record<string, string> = {};
        for (const relay of shown) kept[relay.id] = body.rename === relay.id ? relay.name : (current[relay.id] ?? relay.name);
        return kept;
      });
      setNote(done);
      onChanged?.(next);
    } catch {
      setNote("That stored relay did not change.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="relay-store" aria-label="Stored relays">
      <strong>Stored relays</strong>
      <p>Created relays stay here. Re-activate starts the same join credentials. Deactivate stops the relay and keeps it. Delete removes it.</p>
      {relays.length === 0 ? <em>No stored relay yet. Create my relay to keep one.</em> : (
        <ul>
          {relays.map((relay) => (
            <li key={relay.id} data-live={relay.active ? "live" : "idle"}>
              <div>
                <strong>{relay.name}</strong>
                <em>{relay.kind === "local" ? "Local network" : "Personal relay"} · {relay.active ? "Active" : "Inactive"} · {when(relay.createdAt)}</em>
                <label>
                  Relay name
                  <input aria-label={`Relay name for ${relay.name}`} value={drafts[relay.id] ?? relay.name} onChange={(event) => setDrafts((current) => ({ ...current, [relay.id]: event.target.value }))} />
                </label>
                <button type="button" disabled={Boolean(busy) || !(drafts[relay.id] ?? relay.name).trim() || (drafts[relay.id] ?? relay.name).trim() === relay.name} onClick={() => void act({ rename: relay.id, name: (drafts[relay.id] ?? relay.name).trim() }, `Relay renamed to ${(drafts[relay.id] ?? relay.name).trim()}.`)}>Save name</button>
                {(relay.credentials || []).length ? (
                  <RelayShare
                    title="Credentials"
                    note={relay.active ? "These join credentials belong only to this relay. New clients paste a shareable address into Join relay." : "These join credentials belong only to this relay. They work again when this relay is re-activated."}
                    addresses={relay.credentials || []}
                  />
                ) : null}
              </div>
              <div className="relay-store-actions">
                {relay.active ? (
                  <button type="button" disabled={Boolean(busy)} onClick={() => void act({ deactivate: relay.id }, `${relay.name} is deactivated.`)}>Deactivate</button>
                ) : (
                  <button type="button" disabled={Boolean(busy)} onClick={() => void act({ activate: relay.id }, `${relay.name} is active again.`)}>Re-activate</button>
                )}
                <button type="button" disabled={Boolean(busy)} onClick={() => void act({ delete: relay.id }, `${relay.name} was deleted.`)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {note ? <em role="status">{note}</em> : null}
    </section>
  );
}
