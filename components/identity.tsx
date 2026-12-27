"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { activeHolder, claimName, connectedPeerHas, hydrateRecovery, isKeptName, keptHandle, loadChain, localRecovery, nameInUse, normalizeName, recoveryHeldByDevice, releaseName, relinquishLostName, restoreName, revealRecovery } from "@/lib/name-chain";
import { loadPrefs, portraitPhoto, savePrefs } from "@/lib/chat-keep";
import { deviceUsername, ensureSmon, smonHandle } from "@/lib/smon";
import { deviceId } from "@/lib/device-id";
import { verifiedDisplay } from "@/lib/display-name";

const EMOJI = ["🪐", "🌙", "⭐", "🚀", "👁️", "🌊", "🔥", "🦊", "🐉", "🌸", "⚡", "🧿"];
const AVATAR_KEY = "smooth-orion-avatar";
const VIEW = 280;
const PORTRAIT = 512;

function coverScale(image: HTMLImageElement, view: number) {
  return Math.max(view / image.naturalWidth, view / image.naturalHeight);
}

function minZoom(image: HTMLImageElement) {
  const cover = coverScale(image, VIEW);
  const contain = Math.min(VIEW / image.naturalWidth, VIEW / image.naturalHeight);
  return Math.min(0.2, contain / cover);
}

function clampPan(image: HTMLImageElement, zoom: number, pan: { x: number; y: number }) {
  const scale = coverScale(image, VIEW) * zoom;
  const maxX = Math.max(0, (image.naturalWidth * scale - VIEW) / 2);
  const maxY = Math.max(0, (image.naturalHeight * scale - VIEW) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y)),
  };
}

function exportPortrait(image: HTMLImageElement, zoom: number, pan: { x: number; y: number }) {
  const canvas = document.createElement("canvas");
  canvas.width = PORTRAIT;
  canvas.height = PORTRAIT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#07131c";
  ctx.fillRect(0, 0, PORTRAIT, PORTRAIT);
  const ratio = PORTRAIT / VIEW;
  const scale = coverScale(image, VIEW) * zoom * ratio;
  const dw = image.naturalWidth * scale;
  const dh = image.naturalHeight * scale;
  ctx.drawImage(image, (PORTRAIT - dw) / 2 + pan.x * ratio, (PORTRAIT - dh) / 2 + pan.y * ratio, dw, dh);
  let quality = 0.86;
  let url = canvas.toDataURL("image/jpeg", quality);
  while (url.length > 90000 && quality > 0.5) {
    quality -= 0.08;
    url = canvas.toDataURL("image/jpeg", quality);
  }
  return portraitPhoto(url);
}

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
  const [crop, setCrop] = useState<{ image: HTMLImageElement; url: string; zoom: number; pan: { x: number; y: number } } | null>(null);
  const [photoFault, setPhotoFault] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ownedRef = useRef("");
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(AVATAR_KEY);
    if (saved) setEmoji(saved);
    const pullPhoto = () => {
      const prefs = loadPrefs();
      setPhoto(prefs.photo);
    };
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
  const shownName = verifiedDisplay() || owned || clean || "You";
  const device = typeof window === "undefined" ? "" : deviceId();
  const username = owned || (typeof window === "undefined" ? "" : deviceUsername());

  function publish(name: string) {
    onName(name);
    window.dispatchEvent(new CustomEvent("orion-name", { detail: name }));
    window.dispatchEvent(new Event("orion-chain"));
  }

  function pickEmoji(item: string) {
    setEmoji(item);
    window.localStorage.setItem(AVATAR_KEY, item);
    setPulse(true);
    if (photo) savePrefs({ ...loadPrefs(), photo: "" });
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
    }
  }

  function chooseFile(file: File | undefined) {
    setPhotoFault("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoFault("Choose a picture file.");
      return;
    }
    if (file.size > 8_000_000) {
      setPhotoFault("That picture is larger than 8 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setCrop((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { image, url, zoom: 1, pan: { x: 0, y: 0 } };
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setPhotoFault("That picture could not be opened.");
    };
    image.src = url;
  }

  function saveCrop() {
    if (!crop) return;
    const next = exportPortrait(crop.image, crop.zoom, crop.pan);
    if (!next) {
      setPhotoFault("That crop is too detailed to save. Zoom out a little and try again.");
      return;
    }
    savePrefs({ ...loadPrefs(), photo: next });
    URL.revokeObjectURL(crop.url);
    setCrop(null);
  }

  const placed = crop ? (() => {
    const scale = coverScale(crop.image, VIEW) * crop.zoom;
    const dw = crop.image.naturalWidth * scale;
    const dh = crop.image.naturalHeight * scale;
    return { width: dw, height: dh, left: (VIEW - dw) / 2 + crop.pan.x, top: (VIEW - dh) / 2 + crop.pan.y };
  })() : null;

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
    <section className="identity" aria-label="Profile">
      <div className="identity-profile">
        <button className="identity-avatar" type="button" aria-label="Change profile picture" onClick={() => fileRef.current?.click()}>
          {photo ? <img src={photo} alt="" /> : <span className="identity-emoji" aria-hidden="true">{emoji}</span>}
        </button>
        <div className="identity-who">
          <strong>{shownName}</strong>
          <em>{username ? smonHandle(username) : "Guest on this device"}</em>
          {device ? <em>This device</em> : null}
          <span className="identity-orb-status" data-state={state}>{owned ? "Permanent name on this device" : "Guest name for now"}</span>
        </div>
        <div className="identity-avatar-pick" role="group" aria-label="Avatar picker">
          <div className="row">
            <button className="secondary" type="button" onClick={() => fileRef.current?.click()}>Choose picture</button>
            {photo ? <button className="secondary account-danger" type="button" onClick={() => savePrefs({ ...loadPrefs(), photo: "" })}>Remove</button> : null}
          </div>
          <div className="identity-emoji-row" role="group" aria-label="Emoji">
            {EMOJI.map((item) => (
              <button key={item} type="button" aria-label={item} data-active={emoji === item && !photo} onClick={() => pickEmoji(item)}>
                {item}
              </button>
            ))}
          </div>
          <p className="field-hint">Square, 512 × 512. Drag the picture, zoom, then keep the part friends see. An emoji is used when no picture is set.</p>
          {photoFault ? <p className="field-hint" role="status">{photoFault}</p> : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              chooseFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {crop && placed ? (
            <div className="portrait-crop">
              <div
                className="portrait-frame"
                role="application"
                aria-label="Crop profile picture"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { x: event.clientX, y: event.clientY, pan: crop.pan };
                }}
                onPointerMove={(event) => {
                  const start = drag.current;
                  if (!start) return;
                  setCrop((current) => current ? { ...current, pan: clampPan(current.image, current.zoom, { x: start.pan.x + event.clientX - start.x, y: start.pan.y + event.clientY - start.y }) } : current);
                }}
                onPointerUp={() => { drag.current = null; }}
                onPointerCancel={() => { drag.current = null; }}
              >
                <img src={crop.url} alt="" draggable={false} style={{ width: placed.width, height: placed.height, left: placed.left, top: placed.top }} />
              </div>
              <label htmlFor="portrait-zoom">Zoom</label>
              <input
                id="portrait-zoom"
                type="range"
                min={minZoom(crop.image)}
                max={3}
                step={0.01}
                value={crop.zoom}
                aria-valuetext={`${Math.round(crop.zoom * 100)} percent`}
                onChange={(event) => {
                  const zoom = Number(event.target.value);
                  setCrop((current) => current ? { ...current, zoom, pan: clampPan(current.image, zoom, current.pan) } : current);
                }}
              />
              <div className="row">
                <button className="primary" type="button" onClick={saveCrop}>Use this crop</button>
                <button className="secondary" type="button" onClick={() => { URL.revokeObjectURL(crop.url); setCrop(null); }}>Cancel</button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (!owned) void create(); }}>
        <h2>{owned ? "Permanent name" : "Create a permanent name"}</h2>
        <p className="field-hint">{owned ? "This name stays on this device. Save the recovery key if you want to bring it to another device." : "No account is required. A permanent name is optional and stays on this device. Letters, numbers, underscores, dashes, or emoji. Up to 16."}</p>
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
        <p className="identity-status" data-state={state} role="status">{fault || (state === "empty" ? "Type a name to see if it is free." : status)}</p>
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
            <div className="secret-wrap">
              <input
                id="name-recovery"
                className="field"
                type={showRecovery ? "text" : "password"}
                value={recoveryDraft}
                aria-label="Name recovery key"
                placeholder="Paste a recovery key"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setRecoveryDraft(event.target.value)}
              />
              <button className="ghost" type="button" onClick={() => setShowRecovery((value) => !value)}>{showRecovery ? "Hide" : "Show"}</button>
            </div>
            <button className="secondary" type="button" disabled={!recoveryDraft.trim()} onClick={restore}>Restore</button>
          </div>
        )}
      </form>
    </section>
  );
}
