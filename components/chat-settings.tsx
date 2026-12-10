"use client";

import { useEffect, useState } from "react";
import { Bell, Shield } from "lucide-react";
import { cleanDisplay, loadPrefs, playChatSound, savePrefs, type ChatPrefs } from "@/lib/chat-keep";

const SOUNDS: { id: ChatPrefs["sound"]; label: string }[] = [
  { id: "soft", label: "Soft" },
  { id: "chime", label: "Chime" },
  { id: "pop", label: "Pop" },
  { id: "none", label: "None" },
];

export default function ChatSettings() {
  const [prefs, setPrefs] = useState<ChatPrefs>({ display: "", sound: "soft", receipts: true, online: true, requests: true });
  const [draft, setDraft] = useState("");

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
