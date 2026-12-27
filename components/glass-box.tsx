"use client";

import { useEffect, useState } from "react";
import { ACTIVITY_EVENT, loadActivityLog } from "@/lib/activity-log";
import { AIRGAP_EVENT, localOnlyOn, setLocalOnly } from "@/lib/airgap";

function explain(host: string, route: string) {
  if (route.startsWith("/api/news") || /rss|feeds\.|nytimes|guardian|bbc|npr/.test(host)) return "Headline check";
  if (route.startsWith("/api/update") || host.includes("github")) return "Release check";
  if (route.startsWith("/api/eye") || route.startsWith("/api/sky") || route.startsWith("/api/safety") || /opensky|adsb|gdelt|usgs|gdacs|reliefweb/.test(host)) return "Sky picture";
  if (route.startsWith("/api/stations") || route.startsWith("/api/tile")) return "Live streams or maps";
  if (host) return `Call to ${host}`;
  return "Local app call";
}

export default function GlassBox() {
  const [open, setOpen] = useState(false);
  const [localOnly, setLocal] = useState(false);
  const [hosts, setHosts] = useState<{ host: string; why: string; at: number }[]>([]);

  useEffect(() => {
    const pull = () => {
      setLocal(localOnlyOn());
      const rows = loadActivityLog().filter((item) => item.kind === "network" && item.host && item.host !== "localhost" && item.host !== "127.0.0.1");
      const seen = new Set<string>();
      const next: { host: string; why: string; at: number }[] = [];
      for (const item of rows.slice().reverse()) {
        const host = item.host || "";
        if (!host || seen.has(host)) continue;
        seen.add(host);
        next.push({ host, why: explain(host, item.route || ""), at: item.at });
        if (next.length >= 6) break;
      }
      setHosts(next);
    };
    pull();
    window.addEventListener(ACTIVITY_EVENT, pull);
    window.addEventListener(AIRGAP_EVENT, pull);
    return () => {
      window.removeEventListener(ACTIVITY_EVENT, pull);
      window.removeEventListener(AIRGAP_EVENT, pull);
    };
  }, []);

  return (
    <div className="glass-box">
      <button type="button" className="glass-pill" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {localOnly ? "Local-only" : hosts.length ? `${hosts.length} outside hosts` : "Glass Box"}
      </button>
      {open ? (
        <div className="glass-panel" role="dialog" aria-label="Glass Box privacy">
          <strong>What left this device</strong>
          <p>Smooth Orion keeps chats and notes here. These are the latest outside hosts from the Activity Log.</p>
          {hosts.length ? (
            <ul>
              {hosts.map((item) => (
                <li key={item.host}><b>{item.host}</b><span>{item.why}</span></li>
              ))}
            </ul>
          ) : <p>No outside hosts recorded yet.</p>}
          <button
            type="button"
            className="primary"
            aria-pressed={localOnly}
            onClick={() => setLocal(setLocalOnly(!localOnly))}
          >
            {localOnly ? "Leave local-only mode" : "Turn on local-only mode"}
          </button>
          <p>{localOnly ? "News, sky, streams, and release checks stay paused until you turn this off." : "Local-only mode pauses outbound fetches. Pages already on this device keep working."}</p>
        </div>
      ) : null}
    </div>
  );
}
