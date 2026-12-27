"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { isStationRef, stationById } from "@/lib/broadcast";
import { useOnScreen } from "@/components/on-screen";

type Playable = { id: string; title: string; kind: "tv" | "radio" | "camera"; stream: string; still?: string };

async function resolveStation(id: string): Promise<Playable | null> {
  const known = stationById(id);
  if (known?.kind === "camera" && known.still) {
    return { id: known.id, title: known.title, kind: "camera", stream: "", still: known.still };
  }
  if (known?.stream && (known.kind === "tv" || known.kind === "radio")) {
    return { id: known.id, title: known.title, kind: known.kind, stream: known.stream };
  }
  if (!isStationRef(id)) return null;
  const response = await fetch(`/api/stations?id=${encodeURIComponent(id)}`);
  const body = response.ok ? await response.json().catch(() => null) : null;
  if (!body?.stream?.startsWith("https://") || (body.kind !== "tv" && body.kind !== "radio")) return null;
  return { id, title: body.title || "Channel", kind: body.kind, stream: body.stream };
}

export default function StationPost({ id, play = true }: { id: string; play?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const mutedRef = useRef(true);
  const { ref, onScreen } = useOnScreen(play);
  const live = play && onScreen;
  const [feed, setFeed] = useState<Playable | null>(null);
  const [fault, setFault] = useState("");
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    mutedRef.current = muted;
    if (video.current) video.current.muted = muted;
    if (audio.current) audio.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    let cancelled = false;
    setFeed(null);
    setFault("");
    setMuted(true);
    void resolveStation(id).then((next) => {
      if (cancelled) return;
      if (!next) setFault("This stream is not available on this device.");
      else setFeed(next);
    }).catch(() => {
      if (!cancelled) setFault("This stream is not available on this device.");
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const node = video.current;
    if (!live || !node || !feed || feed.kind !== "tv") return;
    let player: { destroy: () => void } | null = null;
    let cancelled = false;
    const start = () => {
      node.muted = mutedRef.current;
      void node.play().catch(() => undefined);
    };
    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled || !node) return;
      if (Hls.isSupported()) {
        const next = new Hls({
          enableWorker: true,
          maxBufferLength: 8,
          maxMaxBufferLength: 12,
          maxBufferSize: 8 * 1000 * 1000,
          manifestLoadingMaxRetry: 2,
          levelLoadingMaxRetry: 2,
        });
        next.loadSource(feed.stream);
        next.attachMedia(node);
        next.on(Hls.Events.MANIFEST_PARSED, start);
        next.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) setFault("This stream did not open.");
        });
        player = next;
        return;
      }
      if (node.canPlayType("application/vnd.apple.mpegurl")) {
        node.src = feed.stream;
        node.onloadedmetadata = start;
      }
    });
    return () => {
      cancelled = true;
      player?.destroy();
      node.pause();
      node.onloadedmetadata = null;
      node.removeAttribute("src");
      node.load();
    };
  }, [feed, live]);

  useEffect(() => {
    const node = audio.current;
    if (!live || !node || !feed || feed.kind !== "radio") return;
    node.src = feed.stream;
    node.muted = mutedRef.current;
    void node.play().catch(() => undefined);
    return () => {
      node.pause();
      node.removeAttribute("src");
      node.load();
    };
  }, [feed, live]);

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    if (video.current) {
      video.current.muted = next;
      if (!next) void video.current.play().catch(() => undefined);
    }
    if (audio.current) {
      audio.current.muted = next;
      if (!next) void audio.current.play().catch(() => undefined);
    }
    setMuted(next);
  }

  if (!play) {
    return (
      <div className="gc-station" data-play="off">
        <p className="gc-station-label">{feed?.title || "Live stream"} · live · playing in the open thread</p>
      </div>
    );
  }
  if (fault) return <p className="gc-note">{fault}</p>;
  return (
    <div ref={ref} className="gc-station" data-play={live ? "on" : "wait"} onClick={(event) => event.stopPropagation()}>
      <p className="gc-station-label">{feed ? `${feed.title} · live` : "Live stream"}{live ? "" : " · waiting until this post is on screen"}</p>
      <div className="gc-station-stage">
        {live && feed?.kind === "tv" ? <video ref={video} controls playsInline muted={muted} autoPlay preload="none" /> : null}
        {live && feed?.kind === "radio" ? <audio ref={audio} controls autoPlay muted={muted} preload="none" /> : null}
        {live && feed?.kind === "camera" && feed.still ? <img src={`${feed.still}?t=${Math.floor(Date.now() / 60000)}`} alt={feed.title} /> : null}
        {!live || !feed ? <div className="gc-station-wait" aria-hidden="true" /> : null}
        {live && feed ? (
          <button
            type="button"
            className="gc-station-mute"
            aria-label={muted ? "Unmute" : "Mute"}
            title={muted ? "Unmute" : "Mute"}
            onClick={(event) => {
              event.stopPropagation();
              toggleMute();
            }}
          >
            {muted ? <VolumeX size={18} strokeWidth={1.75} /> : <Volume2 size={18} strokeWidth={1.75} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
