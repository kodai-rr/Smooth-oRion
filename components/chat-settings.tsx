"use client";

import { useEffect, useState } from "react";
import { Bell, Shield } from "lucide-react";
import { loadPrefs, playChatSound, savePrefs, type ChatPrefs } from "@/lib/chat-keep";
import { DISPLAY_EVENT, pendingDisplay, requestDisplay, verifiedDisplay, verifyDisplay } from "@/lib/display-name";

const SOUNDS: { id: ChatPrefs["sound"]; label: string }[] = [
  { id: "soft", label: "Soft" },
  { id: "chime", label: "Chime" },
  { id: "pop", label: "Pop" },
  { id: "none", label: "None" },
];

function publicNames() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem("smooth-orion-public-names") || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export default function ChatSettings() {
  const [prefs, setPrefs] = useState<ChatPrefs>({ display: "", sound: "soft", receipts: true, online: true, requests: true, photo: "" });
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const [verified, setVerified] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    const pull = () => {
      const stored = loadPrefs();
      setPrefs(stored);
      setVerified(verifiedDisplay());
      setPending(pendingDisplay());
      setDraft(pendingDisplay() || verifiedDisplay() || stored.display);
    };
    pull();
    window.addEventListener(DISPLAY_EVENT, pull);
    window.addEventListener("orion-chat-prefs", pull);
    return () => {
      window.removeEventListener(DISPLAY_EVENT, pull);
      window.removeEventListener("orion-chat-prefs", pull);
    };
  }, []);

  function commit(next: ChatPrefs) {
    const saved = savePrefs({ ...next, display: verifiedDisplay() });
    setPrefs(saved);
  }

  function askVerify() {
    requestDisplay(draft);
    setPending(pendingDisplay());
    setNote(pendingDisplay() ? "Verify this display name before it can be used in public spaces." : "");
  }

  function confirmDisplay() {
    requestDisplay(draft);
    const result = verifyDisplay(publicNames());
    if ("error" in result) {
      setNote(result.error ?? "That display name could not be verified.");
      return;
    }
    setVerified(verifiedDisplay());
    setPending("");
    setDraft(verifiedDisplay());
    setNote(verifiedDisplay() ? "Display name verified for public spaces." : "Display name cleared.");
  }

  return (
    <article className="card setup-card" id="chat-setup">
      <div className="setup-head">
        <h2>
          <Shield size={22} strokeWidth={1.75} />
          Chat
        </h2>
      </div>
      <p className="setup-lead">Friend chats stay on this device and have no room key to copy. Messages are sealed between the two devices. A display name replaces your username in public spaces only after it is verified. Online status here is for friends. Global Chat has its own online-status switch below.</p>
      <div className="field-block">
        <label htmlFor="display-name">Display name</label>
        <input
          id="display-name"
          className="field"
          value={draft}
          maxLength={24}
          placeholder="Kim"
          autoCapitalize="words"
          onChange={(event) => { setDraft(event.target.value); setNote(""); }}
        />
        <p className="field-hint">
          {pending ? `Pending verification: ${pending}. Public spaces still show ${verified || "your username"}.` : verified ? `Verified for public spaces: ${verified}.` : "No verified display name. Public spaces use your username."}
        </p>
        <div className="row">
          <button className="secondary" type="button" onClick={askVerify}>Save display name</button>
          <button className="primary" type="button" onClick={confirmDisplay} disabled={!pending && !draft.trim()}>Verify and use this name</button>
        </div>
        {note ? <p className="field-hint" role="status">{note}</p> : null}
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
