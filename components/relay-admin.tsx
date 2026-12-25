"use client";

import { useEffect, useState } from "react";
import RelayStore from "@/components/relay-store";
import { logOutcome, logTone, whoLabel } from "@/lib/relay-identity";

function RelayAdminIcon() {
  return (
    <svg className="relay-admin-icon" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14.2" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" />
      <path d="M8.2 12.4c2.2-2.6 5-4 7.8-4s5.6 1.4 7.8 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.4 15.4c1.6-1.8 3.5-2.7 5.6-2.7s4 .9 5.6 2.7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="16" cy="18.2" r="2.1" fill="currentColor" />
      <path d="M16 20.3v3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13.2 24.6h5.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M22.6 20.2l2.4 2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="26.1" cy="23.7" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

type Person = {
  id: string;
  address: string;
  place: string;
  name?: string;
  device?: string;
  connectedAt: number;
  lastSeen: number;
  bytesIn: number;
  bytesOut: number;
  detail: string;
};

type RelayLog = {
  id: string;
  at: number;
  address: string;
  place: string;
  name?: string;
  device?: string;
  allowed: boolean;
  reason: string;
};

type AdminStatus = {
  running?: boolean;
  port?: number;
  paused?: boolean;
  autoConnect?: boolean;
  encryption?: string;
  people?: Person[];
  logs?: RelayLog[];
  stats?: {
    connected: number;
    accepted: number;
    refused: number;
    bytesIn: number;
    bytesOut: number;
    startedAt: number;
    revokedAt: number;
    topics: number;
  };
  local?: string;
  network?: string[];
};

function when(at: number) {
  if (!at) return "Not yet";
  return new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function clock(at: number) {
  if (!at) return "--:--:--";
  const date = new Date(at);
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString("en-SG", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  return date.toLocaleString("en-SG", { timeZone: "Asia/Singapore", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ago(at: number) {
  if (!at) return "No activity";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 5) return "Just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return when(at);
}

function bytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function RelayAdmin({ kind, onChanged }: { kind: "local" | "custom"; onChanged?: (status: AdminStatus) => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [note, setNote] = useState("");
  const path = kind === "custom" ? "/api/personal-relay" : "/api/local-relay";
  const title = kind === "custom" ? "Personal relay admin" : "Local relay admin";
  const live = !status ? "wait" : !status.running ? "down" : status.paused ? "paused" : (status.stats?.connected || 0) > 0 ? "live" : "idle";
  const seenRecently = (at: number) => Date.now() - at < 15000;

  async function load() {
    try {
      const response = await fetch(path);
      if (!response.ok) {
        setStatus(null);
        return;
      }
      const body = await response.json() as AdminStatus;
      setStatus(body);
    } catch {
      setStatus(null);
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), open ? 2000 : 4000);
    return () => window.clearInterval(timer);
  }, [open, path]);

  async function act(body: Record<string, unknown>, done: string) {
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const next = await response.json() as AdminStatus;
      if (!response.ok) {
        setNote("That admin action did not run. The relay stayed as it was.");
        return;
      }
      setStatus(next);
      setNote(done);
      onChanged?.(next);
    } catch {
      setNote("That admin action did not run. The relay stayed as it was.");
    }
  }

  if (kind !== "local" && kind !== "custom") return null;

  return (
    <div className="relay-admin">
      <button type="button" className="relay-admin-launch" data-live={live} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <RelayAdminIcon />
        <span>
          <strong>Relay admin</strong>
          <em>{live === "live" ? "People connected" : live === "paused" ? "Joins paused" : live === "down" ? "Relay is down" : live === "idle" ? "Manage this relay" : "Open controls"}</em>
        </span>
      </button>
      {open ? (
        <div className="relay-admin-sheet" role="dialog" aria-label={title}>
          <div className="relay-admin-panel" data-live={live}>
            <div className="relay-admin-head">
              <div>
                <strong>{title}</strong>
                <em data-live={live}>{status?.running ? (status.paused ? "Joins paused" : "Running") : "Not running"}</em>
              </div>
              <button type="button" onClick={() => setOpen(false)}>Close</button>
            </div>
            <p>{status?.encryption || "Join access uses a key that can be revoked."}</p>
            <section>
              <h3>Relay power</h3>
              <p>Auto-connect starts this relay when the app opens. If auto-connect is off, the relay stays down until you connect it.</p>
              <div className="relay-admin-actions">
                <button type="button" onClick={() => void act(status?.running ? { disconnect: true } : { connect: true }, status?.running ? "The relay is disconnected." : "The relay is connected.")}>{status?.running ? "Disconnect relay" : "Connect relay"}</button>
                <button type="button" data-live={status?.autoConnect ? "live" : "idle"} onClick={() => void act({ autoConnect: !status?.autoConnect }, status?.autoConnect ? "Auto-connect is off. The relay will stay down after the next app open until you connect it." : "Auto-connect is on. The relay starts when the app opens.")}>{status?.autoConnect ? "Auto-connect on" : "Auto-connect off"}</button>
              </div>
            </section>
            <div className="relay-admin-stats">
              <span data-tone={(status?.stats?.connected || 0) > 0 ? "good" : "muted"}><b>{status?.stats?.connected ?? 0}</b> connected now</span>
              <span data-tone={(status?.stats?.accepted || 0) > 0 ? "good" : "muted"}><b>{status?.stats?.accepted ?? 0}</b> accepted</span>
              <span data-tone={(status?.stats?.refused || 0) > 0 ? "warn" : "muted"}><b>{status?.stats?.refused ?? 0}</b> refused</span>
              <span data-tone={(status?.stats?.bytesIn || 0) > 0 ? "good" : "muted"}><b>{bytes(status?.stats?.bytesIn ?? 0)}</b> in</span>
              <span data-tone={(status?.stats?.bytesOut || 0) > 0 ? "good" : "muted"}><b>{bytes(status?.stats?.bytesOut ?? 0)}</b> out</span>
              <span data-tone={(status?.stats?.topics || 0) > 0 ? "good" : "muted"}><b>{status?.stats?.topics ?? 0}</b> {kind === "custom" ? "stored events" : "room topics"}</span>
              <span data-tone={status?.running ? "good" : "bad"}><b>{status?.port ?? "—"}</b> port</span>
              <span data-tone={status?.stats?.startedAt ? "good" : "muted"}><b>{when(status?.stats?.startedAt ?? 0)}</b> started</span>
              <span data-tone={status?.stats?.revokedAt ? "warn" : "muted"}><b>{when(status?.stats?.revokedAt ?? 0)}</b> last revoke</span>
            </div>
            <RelayStore kind={kind} onChanged={(body) => { const next = kind === "custom" ? body.personal : body.local; if (next) { setStatus((current) => ({ ...current, ...next })); onChanged?.(next); } void load(); }} />
            <section>
              <h3>People connected</h3>
              {(status?.people || []).length === 0 ? <p data-tone="muted">No one is connected to this relay.</p> : (
                <ul>
                  {(status?.people || []).map((person) => (
                    <li key={person.id} data-live={seenRecently(person.lastSeen) ? "live" : "idle"}>
                      <div>
                        <strong>{whoLabel({ name: person.name, device: person.device })}</strong>
                        <em>{person.place} · {person.address} · {person.detail}</em>
                        <em>Joined {when(person.connectedAt)} · seen {ago(person.lastSeen)} · {bytes(person.bytesIn)} in · {bytes(person.bytesOut)} out</em>
                      </div>
                      <button type="button" onClick={() => void act({ drop: person.id }, "That connection was closed.")}>Disconnect</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h3>Access log</h3>
              <p className="relay-admin-legend">
                <span data-tone="allowed">Allowed</span>
                <span data-tone="denied">Denied</span>
                <span data-tone="other">Other</span>
              </p>
              {(status?.logs || []).length === 0 ? <p data-tone="muted">No access attempts yet.</p> : (
                <ol className="relay-admin-logs">
                  {(status?.logs || []).slice(0, 40).map((entry) => (
                    <li key={entry.id} data-tone={logTone(entry)}>
                      <time dateTime={new Date(entry.at).toISOString()}>{clock(entry.at)}</time>
                      <span title={`${entry.place} · ${entry.address}`}>{logOutcome(entry)} · {whoLabel({ name: entry.name, device: entry.device })} · {entry.address} · {entry.reason}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section>
              <h3>Admin actions</h3>
              <p>Revoking credentials rotates the join key and closes every current connection. Pausing joins keeps the relay up and refuses new credentials until you allow joins again.</p>
              <div className="relay-admin-actions">
                <button type="button" onClick={() => void act({ revoke: true }, "Join credentials revoked. Old join access no longer works.")}>Revoke join credentials</button>
                <button type="button" onClick={() => void act({ pause: !status?.paused }, status?.paused ? "New joins are allowed again." : "New joins are paused.")}>{status?.paused ? "Allow new joins" : "Pause new joins"}</button>
                <button type="button" onClick={() => void act({ dropIdle: true }, "Idle connections were closed.")}>Drop idle connections</button>
                <button type="button" onClick={() => void act({ dropAll: true }, "Every connection was closed.")}>Disconnect everyone</button>
                {kind === "custom" ? <button type="button" onClick={() => void act({ clear: true }, "Stored relay events were cleared.")}>Clear stored events</button> : null}
              </div>
            </section>
            {note ? <em role="status">{note}</em> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
