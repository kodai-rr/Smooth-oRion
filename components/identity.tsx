"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { activeHolder, claimName, connectedPeerHas, hydrateRecovery, isKeptName, keptHandle, loadChain, localRecovery, nameInUse, normalizeName, recoveryHeldByDevice, releaseName, relinquishLostName, restoreName, revealRecovery } from "@/lib/name-chain";
import { loadPrefs } from "@/lib/chat-keep";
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
  const [showRecovery, setShowRecovery] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [tick, setTick] = useState(0);
  const [photo, setPhoto] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const ownedRef = useRef("");

  useEffect(() => {
    const saved = window.localStorage.getItem(AVATAR_KEY);
    if (saved) setEmoji(saved);
    const pullPhoto = () => setPhoto(loadPrefs().photo);
    pullPhoto();
    window.addEventListener("orion-chat-prefs", pullPhoto);
    const onChain = () => setTick((value) => value + 1);
    window.addEventListener("orion-chain", onChain);
    return () => {
      window.removeEventListener("orion-chain", onChain);
      window.removeEventListener("orion-chat-prefs", pullPhoto);
    };
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      await hydrateRecovery();
      const lost = await relinquishLostName();
      if (!live) return;
      const kept = keptHandle() ?? "";
      setOwned(kept);
      setRecovery(localRecovery());
      if (lost) {
        setFault("That name is already kept.");
        setDraft("");
        setNotice("");
        ownedRef.current = "";
        const guest = ensureSmon();
        onName(guest);
        window.dispatchEvent(new CustomEvent("orion-name", { detail: guest }));
        return;
      }
      if (kept && !ownedRef.current) setDraft(kept);
      ownedRef.current = kept;
    })();
    return () => {
      live = false;
    };
  }, [tick, onName]);

  useEffect(() => {
    if (!copiedKey) return;
    const timer = window.setTimeout(() => setCopiedKey(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedKey]);

  useEffect(() => {
    if (!pulse) return;
    const timer = window.setTimeout(() => setPulse(false), 220);
    return () => window.clearTimeout(timer);
  }, [pulse, emoji, draft]);

  const clean = normalizeName(draft);
  const holder = clean ? activeHolder(clean) : null;
  const used = clean ? nameInUse(clean) : false;
  const state = owned ? "yours" : !clean ? "empty" : !isKeptName(clean) ? "invalid" : holder || used ? "taken" : "open";
  const status = state === "yours" ? "Yours" : state === "open" ? "Open" : state === "taken" ? "Already kept" : state === "invalid" ? "Use letters, numbers, underscores, dashes, or emoji, up to 16." : "Choose a name";
  const block = owned ? loadChain().find((item) => item.id === (activeHolder(owned)?.id ?? "")) ?? activeHolder(owned) : null;
  const peerTaken = owned ? connectedPeerHas(owned) : false;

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

  async function remove() {
    const result = await releaseName();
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

  async function restore() {
    const result = await restoreName(recoveryDraft);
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
        {photo ? <img src={photo} alt="" /> : <span className="identity-emoji" aria-hidden="true">{emoji}</span>}
        <strong>{owned || clean || "Name"}</strong>
        <em>{status}</em>
      </div>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (!owned) void create(); }}>
        <h2>{owned ? owned : "Create a permanent name"}</h2>
        <p className="field-hint">{owned ? "This name is yours on this phone." : "Letters, numbers, underscores, dashes, or emoji. Up to 16."}</p>
        <div className="field-block">
          <label htmlFor="permanent-name">Username</label>
          <input
            id="permanent-name"
            ref={fieldRef}
            className="field"
            data-state={state}
            value={owned || draft}
            readOnly={Boolean(owned)}
            aria-label="Permanent username"
            placeholder="Name or emoji"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            onChange={(event) => {
              setDraft(event.target.value);
              setFault("");
            }}
          />
        </div>
        <div className="field-block">
          <span className="field-label">Picture</span>
          <div className="identity-emoji-row" role="group" aria-label="Emoji">
            {EMOJI.map((item) => (
              <button key={item} type="button" aria-label={item} data-active={emoji === item} onClick={() => pickEmoji(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
        <p className="identity-status" data-state={state} role="status">{fault || status}</p>
        {owned && block ? (
          <div className="identity-record">
            <span>Linked to {block.prev.slice(0, 12)}</span>
            <span>Record {block.id.slice(0, 12)}</span>
            <span>{peerTaken ? "Already kept" : "Clear among connected peers"}</span>
          </div>
        ) : null}
        {owned ? (
          <div className="row">
            <button className="primary" type="button" onClick={onSync}>Check connected peers</button>
            <button className="secondary account-danger" type="button" onClick={remove}>Delete name</button>
          </div>
        ) : (
          <button className="primary" type="submit" disabled={state !== "open"}>Create permanent name</button>
        )}
        {notice ? <p className="identity-release" role="status">{notice}</p> : null}
        {owned && recoveryHeldByDevice() ? (
          <button className="secondary" type="button" onClick={() => void revealRecovery()}>Show recovery key</button>
        ) : null}
        {recovery ? (
          <div className="field-block">
            <label htmlFor="kept-recovery">Recovery key</label>
            <p className="field-hint">Save this. It restores the name if you leave this device.</p>
            <div className="secret-wrap">
              <input id="kept-recovery" className="field" readOnly type={showRecovery ? "text" : "password"} value={recovery} aria-label="Name recovery key" autoComplete="off" />
              <button className="ghost" type="button" onClick={() => setShowRecovery((value) => !value)}>{showRecovery ? "Hide" : "Show"}</button>
              <button
                className="ghost"
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(recovery).then(() => setCopiedKey(true), () => setCopiedKey(false));
                }}
              >
                {copiedKey ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        ) : null}
        {owned ? null : (
          <div className="field-block">
            <label htmlFor="name-recovery">Name recovery key</label>
            <p className="field-hint">Optional. Paste a key from another device to bring that name here.</p>
            <input
              id="name-recovery"
              className="field"
              value={recoveryDraft}
              aria-label="Name recovery key"
              placeholder="orionname1…"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setRecoveryDraft(event.target.value)}
            />
            <button className="secondary" type="button" disabled={!recoveryDraft.trim()} onClick={restore}>Restore</button>
          </div>
        )}
      </form>
    </section>
  );
}
