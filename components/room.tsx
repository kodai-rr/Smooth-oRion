"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Users } from "lucide-react";
import { openChat, roomPassword, sealChat, type SealedMessage } from "@/lib/room-seal";

type Line = {
  id: string;
  name: string;
  text: string;
  at: number;
  self: boolean;
};

const APP_ID = "kodai-community";
const ROOM_ID = "lounge";

function readName() {
  if (typeof window === "undefined") return "Guest";
  const saved = window.localStorage.getItem("kodai-room-name")?.trim();
  return saved ? saved.slice(0, 24) : "Guest";
}

export default function Room() {
  const [name, setName] = useState(readName);
  const [draft, setDraft] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [peers, setPeers] = useState(0);
  const [ready, setReady] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const sendRef = useRef<((payload: SealedMessage) => Promise<void>) | null>(null);
  const nameRef = useRef(name);

  useEffect(() => {
    nameRef.current = name.trim().slice(0, 24) || "Guest";
    window.localStorage.setItem("kodai-room-name", nameRef.current);
  }, [name]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [lines]);

  useEffect(() => {
    let cancelled = false;
    let leave: (() => Promise<void>) | null = null;

    void (async () => {
      const { joinRoom } = await import("trystero");
      if (cancelled) return;
      const room = joinRoom({ appId: APP_ID, password: roomPassword }, ROOM_ID);
      leave = () => room.leave();
      const chat = room.makeAction<SealedMessage>("chat");
      sendRef.current = (payload) => chat.send(payload);
      chat.onMessage = (data) => {
        void openChat(data).then((message) => {
          if (!message) return;
          setLines((current) => [
            ...current.slice(-80),
            { id: crypto.randomUUID(), ...message, self: false },
          ]);
        });
      };
      const recount = () => setPeers(Object.keys(room.getPeers()).length);
      room.onPeerJoin = recount;
      room.onPeerLeave = recount;
      setReady(true);
    })().catch(() => {
      if (!cancelled) setReady(false);
    });

    return () => {
      cancelled = true;
      sendRef.current = null;
      void leave?.();
    };
  }, []);

  async function send() {
    const text = draft.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text || !sendRef.current) return;
    const payload = { name: nameRef.current, text, at: Date.now() };
    const sealed = await sealChat(payload);
    setLines((current) => [...current.slice(-80), { id: crypto.randomUUID(), ...payload, self: true }]);
    setDraft("");
    await sendRef.current(sealed);
  }

  const presence = !ready ? "Joining the room" : peers === 0 ? "You are the only one here" : peers === 1 ? "1 person with you" : `${peers} people with you`;

  return (
    <section className="talk room">
      <div className="thread" ref={threadRef}>
        {lines.length === 0 ? (
          <div className="empty room-empty">
            <h2>The room is quiet.</h2>
            <p>Say something. It is sealed before it leaves, and the studio does not keep a copy.</p>
          </div>
        ) : (
          lines.map((line) => (
            <article key={line.id} className={`bubble ${line.self ? "user" : "assistant"}`}>
              <div className="kicker">{line.self ? "You" : line.name}</div>
              <div className="body">{line.text}</div>
            </article>
          ))
        )}
      </div>
      <form
        className="dock"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          className="field room-name"
          value={name}
          maxLength={24}
          aria-label="Your name"
          onChange={(event) => setName(event.target.value)}
        />
        <textarea
          value={draft}
          rows={2}
          placeholder="Message the room"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <button className="primary" type="submit" disabled={!ready || !draft.trim()}>
          <ArrowUp size={16} strokeWidth={1.75} />
          Send
        </button>
        <div className="hint">
          <Users size={14} strokeWidth={1.75} />
          {presence}
        </div>
      </form>
    </section>
  );
}
