"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Shield } from "lucide-react";
import { cleanDisplay, loadPrefs, playChatSound, portraitPhoto, savePrefs, type ChatPrefs } from "@/lib/chat-keep";

const SOUNDS: { id: ChatPrefs["sound"]; label: string }[] = [
  { id: "soft", label: "Soft" },
  { id: "chime", label: "Chime" },
  { id: "pop", label: "Pop" },
  { id: "none", label: "None" },
];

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

export default function ChatSettings() {
  const [prefs, setPrefs] = useState<ChatPrefs>({ display: "", sound: "soft", receipts: true, online: true, requests: true, photo: "" });
  const [draft, setDraft] = useState("");
  const [crop, setCrop] = useState<{ image: HTMLImageElement; url: string; zoom: number; pan: { x: number; y: number } } | null>(null);
  const [fault, setFault] = useState("");
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stored = loadPrefs();
    setPrefs(stored);
    setDraft(stored.display);
  }, []);

  function commit(next: ChatPrefs) {
    const saved = savePrefs(next);
    setPrefs(saved);
    setDraft(saved.display);
  }

  function chooseFile(file: File | undefined) {
    setFault("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFault("Choose a picture file.");
      return;
    }
    if (file.size > 8_000_000) {
      setFault("That picture is larger than 8 MB.");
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
      setFault("That picture could not be opened.");
    };
    image.src = url;
  }

  function saveCrop() {
    if (!crop) return;
    const photo = exportPortrait(crop.image, crop.zoom, crop.pan);
    if (!photo) {
      setFault("That crop is too detailed to save. Zoom out a little and try again.");
      return;
    }
    commit({ ...prefs, photo });
    URL.revokeObjectURL(crop.url);
    setCrop(null);
  }

  const placed = crop ? (() => {
    const scale = coverScale(crop.image, VIEW) * crop.zoom;
    const dw = crop.image.naturalWidth * scale;
    const dh = crop.image.naturalHeight * scale;
    return { width: dw, height: dh, left: (VIEW - dw) / 2 + crop.pan.x, top: (VIEW - dh) / 2 + crop.pan.y };
  })() : null;

  return (
    <article className="card setup-card" id="chat-setup">
      <div className="setup-head">
        <h2>
          <Shield size={22} strokeWidth={1.75} />
          Chat
        </h2>
      </div>
      <p className="setup-lead">Friend chats stay on this device and have no room key to copy. Messages are sealed between the two phones. A display name replaces your username for friends.</p>
      <div className="field-block">
        <label>Profile picture</label>
        <div className="portrait-card">
          {prefs.photo ? <img src={prefs.photo} alt="" /> : <span className="portrait-empty">512</span>}
          <div className="row">
            <button className="secondary" type="button" onClick={() => fileRef.current?.click()}>Choose picture</button>
            {prefs.photo ? <button className="secondary account-danger" type="button" onClick={() => commit({ ...prefs, photo: "" })}>Remove</button> : null}
          </div>
        </div>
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
        <p className="field-hint">Square, 512 × 512. Drag the picture. Zoom out until the whole picture fits, then choose the part friends see.</p>
        {fault ? <p className="field-hint" role="status">{fault}</p> : null}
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
      <div className="field-block">
        <label htmlFor="display-name">Display name</label>
        <input
          id="display-name"
          className="field"
          value={draft}
          maxLength={24}
          placeholder="Kim"
          autoCapitalize="words"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commit({ ...prefs, display: cleanDisplay(draft) })}
        />
      </div>
      <div className="field-block">
        <label htmlFor="chat-sound">
          <Bell size={16} strokeWidth={1.75} /> Notification sound
        </label>
        <select
          id="chat-sound"
          className="field"
          value={prefs.sound}
          onChange={(event) => {
            const sound = event.target.value as ChatPrefs["sound"];
            commit({ ...prefs, sound });
            playChatSound(sound);
          }}
        >
          {SOUNDS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <p className="field-hint">Original tones included with the app. Choose None for a silent alert.</p>
      </div>
      <div className="row">
        <button className="secondary" type="button" aria-pressed={prefs.receipts} onClick={() => commit({ ...prefs, receipts: !prefs.receipts })}>
          Read receipts {prefs.receipts ? "on" : "off"}
        </button>
        <button className="secondary" type="button" aria-pressed={prefs.online} onClick={() => commit({ ...prefs, online: !prefs.online })}>
          Online status {prefs.online ? "on" : "off"}
        </button>
        <button className="secondary" type="button" aria-pressed={prefs.requests} onClick={() => commit({ ...prefs, requests: !prefs.requests })}>
          Friend requests {prefs.requests ? "on" : "off"}
        </button>
      </div>
    </article>
  );
}
