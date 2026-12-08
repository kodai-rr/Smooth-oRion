"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { activeHolder, claimName, isKeptName, keptHandle, loadChain, localRecovery, normalizeName, releaseName, restoreName } from "@/lib/name-chain";
import { ensureSmon } from "@/lib/smon";

const EMOJI = ["🪐", "🌙", "⭐", "🚀", "👁️", "🌊", "🔥", "🦊", "🐉", "🌸", "⚡", "🧿"];
const AVATAR_KEY = "smooth-orion-avatar";

export default function Identity({ onName, onSync }: { onName: (name: string) => void; onSync: () => void }) {
  const [draft, setDraft] = useState("");
  const [emoji, setEmoji] = useState("🪐");
  const [owned, setOwned] = useState("");
  const [pulse, setPulse] = useState(false);
  const [notice, setNotice] = useState("");
  const [fault, setFault] = useState("");
  const [recovery, setRecovery] = useState("");
  const [recoveryDraft, setRecoveryDraft] = useState("");
  const [link, setLink] = useState({ on: false, peers: 0 });
  const [acks, setAcks] = useState<Record<string, string[]>>({});
  const [tick, setTick] = useState(0);
  const fieldRef = useRef<HTMLInputElement>(null);
  const ownedRef = useRef("");

  useEffect(() => {
    const saved = window.localStorage.getItem(AVATAR_KEY);
    if (saved) setEmoji(saved);
    const onAck = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; peerId?: string }>).detail;
      if (!detail?.id || !detail.peerId) return;
      setAcks((current) => ({ ...current, [detail.id!]: [...new Set([...(current[detail.id!] ?? []), detail.peerId!])] }));
    };
    const onChain = () => setTick((value) => value + 1);
    const onPublic = (event: Event) => {
      const detail = (event as CustomEvent<{ on: boolean; peers: number }>).detail;
      if (detail) setLink(detail);
    };
    window.addEventListener("orion-name-ack", onAck);
    window.addEventListener("orion-chain", onChain);
    window.addEventListener("orion-public", onPublic);
    return () => {
      window.removeEventListener("orion-name-ack", onAck);
      window.removeEventListener("orion-chain", onChain);
      window.removeEventListener("orion-public", onPublic);
    };
  }, []);

  useEffect(() => {
    const kept = keptHandle() ?? "";
    setOwned(kept);
    setRecovery(localRecovery());
    if (kept && !ownedRef.current) setDraft(kept);
    if (!kept && ownedRef.current && localRecovery()) setFault("That name is already kept.");
    ownedRef.current = kept;
  }, [tick]);

  useEffect(() => {
    if (!pulse) return;
    const timer = window.setTimeout(() => setPulse(false), 220);
    return () => window.clearTimeout(timer);
  }, [pulse, emoji, draft]);

  const clean = normalizeName(draft);
  const holder = clean ? activeHolder(clean) : null;
  const state = owned ? "yours" : !clean ? "empty" : !isKeptName(clean) ? "invalid" : holder ? "taken" : "open";
  const status = state === "yours" ? "Yours" : state === "open" ? "Open" : state === "taken" ? "Already kept" : state === "invalid" ? "Use letters, numbers, or emoji, up to 16." : "Choose a name";
  const block = owned ? loadChain().find((item) => item.id === (activeHolder(owned)?.id ?? "")) ?? activeHolder(owned) : null;
  const verified = block ? (acks[block.id]?.length ?? 0) : 0;

  function publish(name: string) {
    onName(name);
    window.dispatchEvent(new CustomEvent("orion-name", { detail: name }));
    window.dispatchEvent(new Event("orion-chain"));
  }

  function pickEmoji(item: string) {
    setEmoji(item);
    window.localStorage.setItem(AVATAR_KEY, item);
    setPulse(true);
    const field = fieldRef.current;
    if (!owned && field && document.activeElement === field) {
      const start = field.selectionStart ?? draft.length;
      const end = field.selectionEnd ?? draft.length;
      const next = `${draft.slice(0, start)}${item}${draft.slice(end)}`;
      setDraft(next);
      setFault("");
      requestAnimationFrame(() => {
        field.setSelectionRange(start + item.length, start + item.length);
      });
    } else if (!owned && !draft.trim()) {
      setDraft(item);
      setFault("");
    }
  }

  async function create() {
    const result = await claimName(draft);
    if ("error" in result) {
      setFault(result.error ?? "That name could not be reserved.");
      return;
    }
    window.localStorage.setItem(AVATAR_KEY, emoji);
    setNotice("");
    setFault("");
    setRecovery(result.recovery);
    setOwned(result.name);
    ownedRef.current = result.name;
    publish(result.name);
    window.dispatchEvent(new CustomEvent("orion-name-block", { detail: result.block }));
    onSync();
  }

  function remove() {
    const result = releaseName();
    if ("error" in result) {
      setFault(result.error ?? "That name could not be released.");
      return;
    }
    setNotice(result.notice);
    setFault("");
    setRecovery("");
    setDraft("");
    setOwned("");
    ownedRef.current = "";
    const guest = ensureSmon();
    publish(guest);
    window.dispatchEvent(new CustomEvent("orion-name-block", { detail: result.block }));
    onSync();
  }

  function restore() {
    const result = restoreName(recoveryDraft);
    if ("error" in result) {
      setFault(result.error ?? "That recovery key does not match a kept name.");
      return;
    }
    setRecoveryDraft("");
    setNotice("");
    setFault("");
    setOwned(result.name);
    ownedRef.current = result.name;
    setDraft(result.name);
    setRecovery(localRecovery());
    publish(result.name);
  }

  return (
    <section className="identity" aria-label="Permanent name">
      <div className="identity-orb" data-state={state} data-live={pulse ? "1" : "0"}>
        <span className="identity-emoji" aria-hidden="true">{emoji}</span>
        <strong>{owned || clean || "Name"}</strong>
        <em>{status}</em>
      </div>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (!owned) void create(); }}>
        <h2>{owned ? owned : "Create a permanent name"}</h2>
        <label htmlFor="permanent-name">Username</label>
        <input
          id="permanent-name"
          ref={fieldRef}
          className="field"
          value={owned || draft}
          readOnly={Boolean(owned)}
          aria-label="Permanent username"
          placeholder="Name or emoji"
          onChange={(event) => {
            setDraft(event.target.value);
            setPulse(true);
            setFault("");
          }}
        />
        <div className="identity-emoji-row" role="group" aria-label="Emoji">
          {EMOJI.map((item) => (
            <button key={item} type="button" aria-label={item} data-active={emoji === item} onClick={() => pickEmoji(item)}>
              {item}
            </button>
          ))}
        </div>
        <p className="identity-status" data-state={state} role="status">{fault || status}</p>
        {owned && block ? (
          <div className="identity-record">
            <span>Linked to {block.prev.slice(0, 12)}</span>
            <span>Record {block.id.slice(0, 12)}</span>
            <span>
              {link.on
                ? verified === 1
                  ? "Verified on 1 peered device"
                  : `Verified on ${verified} peered devices`
                : "Waiting for a peered device"}
              {link.on ? ` · ${link.peers} here` : ""}
            </span>
          </div>
        ) : null}
        {owned ? (
          <div className="row">
            <button className="primary" type="button" onClick={onSync}>Verify on peered devices</button>
            <button className="secondary" type="button" onClick={remove}>Delete name</button>
          </div>
        ) : (
          <button className="primary" type="submit" disabled={state !== "open"}>Create permanent name</button>
        )}
        {notice ? <p className="identity-release" role="status">{notice}</p> : null}
        {recovery ? <input className="field" readOnly value={recovery} aria-label="Name recovery key" title="Name recovery key" /> : null}
        {owned ? null : (
          <>
            <label htmlFor="name-recovery">Name recovery key</label>
            <input
              id="name-recovery"
              className="field"
              value={recoveryDraft}
              aria-label="Name recovery key"
              placeholder="orionname1…"
              onChange={(event) => setRecoveryDraft(event.target.value.trim())}
            />
            <button className="secondary" type="button" disabled={!recoveryDraft.trim()} onClick={restore}>Restore</button>
          </>
        )}
      </form>
    </section>
  );
}
