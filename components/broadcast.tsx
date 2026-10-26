"use client";

import { useEffect, useRef, useState } from "react";
import { BROADCASTS, type FeedKind } from "@/lib/broadcast";

const KINDS: { id: FeedKind; label: string }[] = [
  { id: "tv", label: "TV" },
  { id: "radio", label: "Radio" },
  { id: "camera", label: "Cameras" },
];

export default function Broadcast() {
  const [kind, setKind] = useState<FeedKind>("tv");
  const [id, setId] = useState("nasa-tv");
  const [stamp, setStamp] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const feed = BROADCASTS.find((item) => item.id === id) ?? BROADCASTS[0];
  const choices = BROADCASTS.filter((item) => item.kind === kind);

  useEffect(() => {
    if (kind !== "camera") return;
    const timer = window.setInterval(() => setStamp(Date.now()), 20000);
    return () => window.clearInterval(timer);
  }, [kind, id]);

  useEffect(() => {
    const node = video.current;
    if (!node || feed.kind !== "tv" || !feed.stream) return;
    const stream = feed.stream;
    let player: { destroy: () => void } | null = null;
    let cancelled = false;
    node.pause();
    if (node.canPlayType("application/vnd.apple.mpegurl")) {
      node.src = stream;
    } else {
      void import("hls.js").then(({ default: Hls }) => {
        if (cancelled || !node || !Hls.isSupported()) return;
        const next = new Hls({ enableWorker: true });
        next.loadSource(stream);
        next.attachMedia(node);
        player = next;
      });
    }
    return () => {
      cancelled = true;
      player?.destroy();
      node.removeAttribute("src");
      node.load();
    };
  }, [feed]);

  return (
    <div className="air">
      <div className="air-kinds">
        {KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="ghost"
            data-active={kind === item.id}
            onClick={() => {
              setKind(item.id);
              const first = BROADCASTS.find((entry) => entry.kind === item.id);
              if (first) setId(first.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="air-list">
        {choices.map((item) => (
          <button key={item.id} type="button" data-active={item.id === feed.id} onClick={() => setId(item.id)}>
            <strong>{item.title}</strong>
            <span>{item.detail}</span>
          </button>
        ))}
      </div>
      {feed.kind === "tv" ? <video ref={video} controls playsInline /> : null}
      {feed.kind === "radio" && feed.stream ? <audio key={feed.id} controls src={feed.stream} preload="none" /> : null}
      {feed.kind === "camera" && feed.still ? (
        <img src={stamp ? `${feed.still}?t=${stamp}` : feed.still} alt={feed.title} />
      ) : null}
      <p className="note">{feed.credit}. Public broadcast and earth cameras. Street cameras stay off this desk.</p>
    </div>
  );
}
