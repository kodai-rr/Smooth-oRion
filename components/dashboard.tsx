"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bell, Cpu, Flame, FlaskConical, Gamepad2, Globe, HardDrive, MessageCircle, MessageSquare, PenLine, Plus, Radio, Rocket, Settings, Shield, Trash2, Users, Zap, type LucideIcon } from "lucide-react";
import type { Headline, Leaning, StoryCluster } from "@/lib/news";
import NewsBoard from "./news-board";
import type { WatchedStation } from "@/lib/watched";
import { binOverLimit, clearTempAndCache, formatStore, measureAppStorage, STORAGE_EVENT, type StorageSlice } from "@/lib/app-storage";
import { loadFriends, loadGroups, loadPortraits, readChat, type KeptFriend, type KeptGroup } from "@/lib/chat-keep";
import { smonHandle } from "@/lib/smon";
import { loadDashEvents, loadPeerSamples, noteDashEvent, type DashEvent, type PeerSample } from "@/lib/dash-live";
import { ACTIVITY_EVENT, activityAutosaveOn, activityMatrixOn, activityStatusTone, downloadActivityCsv, downloadActivityLog, isDiagnosticEntry, isFrameworkNoise, isIntegrationEntry, loadActivityLog, pullServerTraces, setActivityAutosave, setActivityMatrix, type ActivityEntry } from "@/lib/activity-log";
import { APPEARANCE_EVENT } from "@/lib/appearance";
import { TOPIC_LABEL, loadDiscussions, loadFollowed, loadGone, loadHidden, loadPrivacy, type Discussion, type Topic } from "@/lib/global-chat";
import { loadFollowedPeople } from "@/lib/follow-people";
import { measureLiveNetwork, probeNat, type LiveRoom, type QualityRank } from "@/lib/net-measure";
import OrionMark from "./orion-mark";
import { OrionIcon } from "./orion-icons";
import GrokSend from "./grok-send";
import GlassBox from "./glass-box";

type View = "dashboard" | "desk" | "room" | "global" | "stations" | "eye" | "account" | "linking" | "preferences" | "updates";
type RecentTrack = { title: string; artists: string; art?: string; url: string; playedAt: string };

type Release = { tag: string; name: string; notes: string; url: string; publishedAt?: string };

const TOPIC_ICON: Record<Topic, LucideIcon> = {
  general: MessageSquare,
  broadcast: Radio,
  technology: Cpu,
  gaming: Gamepad2,
  science: FlaskConical,
  development: Cpu,
  entertainment: Flame,
  help: Shield,
  community: Users,
};

const TOPIC_TONE: Record<Topic, string> = {
  general: "#7ee7ff",
  broadcast: "#ff8f6b",
  technology: "#f2b65d",
  gaming: "#b77bff",
  science: "#19d99a",
  development: "#7eb6ff",
  entertainment: "#ff8f6b",
  help: "#f2b65d",
  community: "#7ee7ff",
};

function stamp(at: number) {
  if (!at) return "";
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function PeerChart({ samples }: { samples: PeerSample[] }) {
  const width = 640;
  const height = 148;
  if (samples.length < 2) {
    return <p className="ops-note">Peer history starts once this device has watched the connection. Nothing is stored yet.</p>;
  }
  const minT = samples[0].t;
  const maxT = Math.max(samples[samples.length - 1].t, minT + 1);
  const maxPeers = Math.max(1, ...samples.map((item) => item.peers));
  const points = samples.map((item) => {
    const x = ((item.t - minT) / (maxT - minT)) * width;
    const y = height - 16 - (item.peers / maxPeers) * (height - 28);
    return [x, y] as const;
  });
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  return (
    <svg className="ops-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Peers seen from this device">
      <polygon points={area} fill="rgba(0, 229, 245, 0.16)" />
      <polyline points={line} fill="none" stroke="#00e5f5" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function Dashboard({
  name,
  named,
  network,
  updateInfo,
  watched,
  recentTracks,
  nowPlaying,
  modelReady,
  xConnected,
  grokReady,
  onWatch,
  onOpen,
  onFriend,
  onDash,
}: {
  name: string;
  named: boolean;
  network: { on: boolean; peers: number; since: number | null; privateNet: boolean; people: { id: string; name: string }[] };
  updateInfo: { current: string; updateAvailable: boolean; error?: string; latest: Release | null; releases?: Release[] } | null;
  watched: WatchedStation[];
  recentTracks: RecentTrack[];
  nowPlaying: string;
  modelReady: boolean;
  xConnected: boolean;
  grokReady: boolean;
  onWatch: (id: string) => void;
  onOpen: (view: View) => void;
  onFriend: (room: string) => void;
  onDash: (action: "dm" | "group" | "open-group" | "discussion" | "connect", id?: string) => void;
}) {
  const [drawer, setDrawer] = useState(false);
  const [friends, setFriends] = useState<KeptFriend[]>([]);
  const [groups, setGroups] = useState<KeptGroup[]>([]);
  const [previews, setPreviews] = useState<Record<string, { text: string; at: number }>>({});
  const [portraits, setPortraits] = useState<Record<string, string>>({});
  const [followed, setFollowed] = useState(0);
  const [followedPeers, setFollowedPeers] = useState(0);
  const [talks, setTalks] = useState<Discussion[]>([]);
  const [filter, setFilter] = useState(true);
  const [samples, setSamples] = useState<PeerSample[]>([]);
  const [events, setEvents] = useState<DashEvent[]>([]);
  const [log, setLog] = useState<ActivityEntry[]>([]);
  const [autosave, setAutosave] = useState(true);
  const [storage, setStorage] = useState<StorageSlice | null>(null);
  const [clearAsk, setClearAsk] = useState(false);
  const [storageNote, setStorageNote] = useState("");
  const [quality, setQuality] = useState("Measuring…");
  const [qualityTone, setQualityTone] = useState<QualityRank>("measuring");
  const [nat, setNat] = useState("Measuring…");
  const [headlines, setHeadlines] = useState<Headline[]>([]);
  const [newsPaused, setNewsPaused] = useState(false);
  const [clusters, setClusters] = useState<StoryCluster[]>([]);
  const [balance, setBalance] = useState<{ id: Leaning; label: string; count: number; share: number }[]>([]);
  const [logQuery, setLogQuery] = useState("");
  const [logKind, setLogKind] = useState("all");
  const [logStatus, setLogStatus] = useState("all");
  const [openLog, setOpenLog] = useState("");
  const [matrix, setMatrix] = useState(false);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const knownLogIds = useRef<Set<string>>(new Set());
  const logReady = useRef(false);

  useEffect(() => {
    let gone = false;
    const pull = () => {
      void (async () => {
        const [friendRows, groupRows] = await Promise.all([loadFriends(), loadGroups()]);
        if (gone) return;
        const visible = friendRows.filter((item) => !item.blocked);
        setFriends(visible);
        setGroups(groupRows);
        const next: Record<string, { text: string; at: number }> = {};
        for (const friend of visible) {
          const lines = await readChat(friend.room);
          const last = lines.at(-1);
          if (last) next[friend.room] = { text: last.text.replace(/\s+/g, " ").trim().slice(0, 90), at: last.at };
        }
        for (const group of groupRows) {
          const lines = await readChat(group.id);
          const last = lines.at(-1);
          if (last) next[group.id] = { text: last.text.replace(/\s+/g, " ").trim().slice(0, 90), at: last.at };
        }
        if (!gone) setPreviews(next);
      })();
    };
    pull();
    window.addEventListener("orion-friends", pull);
    return () => {
      gone = true;
      window.removeEventListener("orion-friends", pull);
    };
  }, []);

  useEffect(() => {
    let gone = false;
    let probedAt = 0;
    const tick = async () => {
      const room = (window as Window & { __orionPeerRoom?: () => LiveRoom | null }).__orionPeerRoom?.() || null;
      if (document.visibilityState === "hidden") return;
      const live = await measureLiveNetwork(room);
      if (gone) return;
      setQuality(live.quality);
      setQualityTone(live.rank);
      if (live.nat) setNat(live.nat);
      const stale = Date.now() - probedAt > 30_000;
      if (!live.nat && stale) {
        probedAt = Date.now();
        const probe = await probeNat();
        if (gone) return;
        if (probe.nat) setNat(probe.nat);
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 5000);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, [network.on]);

  useEffect(() => {
    const pull = () => {
      setPortraits(loadPortraits());
      setFollowed(loadFollowed().length);
      setFollowedPeers(loadFollowedPeople().length);
      const privacy = loadPrivacy();
      setFilter(privacy.filter);
      const hidden = new Set(loadHidden());
      const gone = new Set(loadGone());
      const found = loadDiscussions().filter((item) => !hidden.has(item.id) && !gone.has(item.id));
      setTalks(found);
      noteDashEvent("discussion", found.length ? `${found.length} discussion${found.length === 1 ? "" : "s"} stored on this device` : "No discussions stored on this device");
    };
    pull();
    window.addEventListener("orion-chat-prefs", pull);
    window.addEventListener("orion-portraits", pull);
    return () => {
      window.removeEventListener("orion-chat-prefs", pull);
      window.removeEventListener("orion-portraits", pull);
    };
  }, []);

  useEffect(() => {
    let gone = false;
    const pull = () => {
      void (async () => {
        let updates = 0;
        let extraCache = 0;
        try {
          const response = await fetch("/api/app-storage", { cache: "no-store" });
          const body = await response.json() as { updates?: number; cache?: number };
          if (response.ok && typeof body.updates === "number") updates = body.updates;
          if (response.ok && typeof body.cache === "number") extraCache = body.cache;
        } catch {
          updates = 0;
        }
        const next = await measureAppStorage(updates, extraCache);
        if (!gone) setStorage(next);
      })();
    };
    pull();
    window.addEventListener(STORAGE_EVENT, pull);
    window.addEventListener("orion-chat-prefs", pull);
    return () => {
      gone = true;
      window.removeEventListener(STORAGE_EVENT, pull);
      window.removeEventListener("orion-chat-prefs", pull);
    };
  }, []);

  useEffect(() => {
    const applySamples = () => setSamples(loadPeerSamples());
    const applyEvents = () => setEvents(loadDashEvents());
    const applyLog = () => {
      const next = loadActivityLog();
      if (!logReady.current) {
        knownLogIds.current = new Set(next.map((item) => item.id));
        logReady.current = true;
      }
      setLog(next);
      setAutosave(activityAutosaveOn());
      setMatrix(activityMatrixOn());
    };
    applySamples();
    applyEvents();
    applyLog();
    window.addEventListener("orion-peer-samples", applySamples);
    window.addEventListener("orion-dash-events", applyEvents);
    window.addEventListener(ACTIVITY_EVENT, applyLog);
    window.addEventListener(APPEARANCE_EVENT, applyLog);
    void pullServerTraces();
    const timer = window.setInterval(() => void pullServerTraces(), 15000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("orion-peer-samples", applySamples);
      window.removeEventListener("orion-dash-events", applyEvents);
      window.removeEventListener(ACTIVITY_EVENT, applyLog);
      window.removeEventListener(APPEARANCE_EVENT, applyLog);
    };
  }, []);

  useEffect(() => {
    const ids = log.map((item) => item.id);
    if (!logReady.current) {
      knownLogIds.current = new Set(ids);
      logReady.current = true;
      return;
    }
    const fresh = ids.filter((id) => !knownLogIds.current.has(id));
    knownLogIds.current = new Set(ids);
    if (!fresh.length) return;
    setFreshIds(fresh);
    const timer = window.setTimeout(() => setFreshIds([]), 720);
    return () => window.clearTimeout(timer);
  }, [log]);

  const conversations = useMemo(() => {
    const rows = [
      ...friends.map((friend) => ({
        id: friend.room,
        kind: "direct" as const,
        title: friend.display || friend.name,
        photo: portraits[smonHandle(friend.name)] || "",
        preview: previews[friend.room]?.text || "No messages stored on this device",
        at: previews[friend.room]?.at || 0,
      })),
      ...groups.map((group) => ({
        id: group.id,
        kind: "group" as const,
        title: group.title,
        photo: "",
        preview: previews[group.id]?.text || "No messages stored on this device",
        at: previews[group.id]?.at || 0,
      })),
    ];
    return rows.sort((a, b) => b.at - a.at).slice(0, 5);
  }, [friends, groups, portraits, previews]);

  useEffect(() => {
    let gone = false;
    const pullNews = () => {
    const localOnly = window.localStorage.getItem("smooth-orion-local-only") === "on";
    if (localOnly) {
      setNewsPaused(true);
      setHeadlines([]);
      setClusters([]);
      setBalance([]);
      return;
    }
    setNewsPaused(false);
    void fetch("/api/news", { cache: "no-store" }).then(async (response) => {
      const body = response.ok ? await response.json().catch(() => null) as { headlines?: Headline[]; clusters?: StoryCluster[]; balance?: { id: Leaning; label: string; count: number; share: number }[]; paused?: boolean } | null : null;
      if (!gone && body?.paused) setNewsPaused(true);
      if (!gone) {
        setHeadlines(Array.isArray(body?.headlines) ? body.headlines : []);
        setClusters(Array.isArray(body?.clusters) ? body.clusters : []);
        setBalance(Array.isArray(body?.balance) ? body.balance : []);
      }
    }).catch(() => {
      if (!gone) {
        setHeadlines([]);
        setClusters([]);
        setBalance([]);
      }
    });
    };
    pullNews();
    window.addEventListener("orion-airgap", pullNews);
    return () => {
      gone = true;
      window.removeEventListener("orion-airgap", pullNews);
    };
  }, []);

  const highlights = talks.slice(0, 4);
  const setup = [
    { id: "name", done: named, label: "Choose a permanent name", view: "account" as const },
    { id: "global", done: network.on, label: "Join Global Chat", action: "connect" as const },
    { id: "studio", done: modelReady, label: "Add a model for Studio", view: "linking" as const },
    { id: "x", done: xConnected, label: "Connect X to publish", view: "linking" as const },
  ];
  const setupLeft = setup.filter((item) => !item.done);
  const latestSample = samples.length ? samples[samples.length - 1] : undefined;
  const directCount = friends.length;
  const groupCount = groups.length;
  const updateCount = updateInfo?.updateAvailable ? 1 : updateInfo ? 0 : null;
  const connected = network.on || network.privateNet;

  return (
    <section className="ops" data-drawer={drawer ? "open" : "closed"}>
      <div className="ops-main">
        <div className="ops-tools">
          <button type="button" className="ops-drawer" onClick={() => setDrawer((open) => !open)}>{drawer ? "Close network panel" : "Network panel"}</button>
          <GlassBox />
          <button type="button" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))}>Search</button>
          <button type="button" onClick={() => window.dispatchEvent(new Event("orion-open-brief"))}>Brief</button>
        </div>
        <article className="ops-welcome">
          <div>
            <h2>Welcome back, {name}</h2>
            <p>{connected ? "Connected on this device." : "Not connected from this device."} Figures here are local, not the whole network.</p>
            <div className="ops-actions">
              <button type="button" className="ops-primary" onClick={() => onDash("dm")}><OrionIcon name="chat" size={16} /> Start a New Chat</button>
              <button type="button" onClick={() => onOpen("desk")}><OrionIcon name="pen" size={16} /> Open Studio</button>
              <button type="button" onClick={() => onOpen("global")}><OrionIcon name="globe" size={16} /> Explore Global Chat</button>
              <button type="button" onClick={() => onOpen("stations")}><OrionIcon name="radio" size={16} /> Open Live Streams</button>
            </div>
          </div>
          <OrionMark className="ops-logo" />
        </article>

        {setupLeft.length ? (
          <article className="ops-card ops-setup">
            <header>
              <h2>Optional setup</h2>
              <span>{setup.length - setupLeft.length} of {setup.length} done</span>
            </header>
            <ol>
              {setup.map((item) => (
                <li key={item.id} data-done={item.done ? "yes" : "no"}>
                  <span>{item.label}</span>
                  {item.done ? <em>Done</em> : (
                    <button type="button" onClick={() => { if ("action" in item && item.action) onDash(item.action); else if ("view" in item) onOpen(item.view); }}>Open</button>
                  )}
                </li>
              ))}
            </ol>
          </article>
        ) : null}

        <div className="ops-stats">
          <article>
            <i><OrionIcon name="users" size={16} /></i>
            <span>Connected peers</span>
            <strong>{network.on ? network.peers : "—"}</strong>
            <em>{network.on ? "Seen from this device" : "Global chat is off"}</em>
          </article>
          <article>
            <i><OrionIcon name="chat" size={16} /></i>
            <span>Active chats</span>
            <strong>{directCount + groupCount}</strong>
            <em>{directCount} direct · {groupCount} groups saved</em>
          </article>
          <article>
            <i><OrionIcon name="users" size={16} /></i>
            <span>Followed peers</span>
            <strong>{followedPeers}</strong>
            <em>People followed in Global Chat</em>
          </article>
          <article>
            <i><OrionIcon name="globe" size={16} /></i>
            <span>Followed topics</span>
            <strong>{followed}</strong>
            <em>Topics followed in Global Chat</em>
          </article>
          <article>
            <i><OrionIcon name="bell" size={16} /></i>
            <span>New updates</span>
            <strong>{updateCount === null ? "—" : updateCount}</strong>
            <em>{updateInfo?.updateAvailable ? "Release available" : updateInfo?.error ? "Check unavailable" : "App and network"}</em>
          </article>
        </div>

        <div className="ops-split">
          <article className="ops-card">
            <header>
              <h2><OrionIcon name="chat" size={16} /> Recent conversations</h2>
              <button type="button" onClick={() => onOpen("room")}>View all</button>
            </header>
            {conversations.length ? (
              <ul>
                {conversations.map((row) => (
                  <li key={row.id}>
                    <button type="button" onClick={() => (row.kind === "direct" ? onFriend(row.id) : onDash("open-group", row.id))}>
                      {row.photo ? <img src={row.photo} alt="" /> : <span>{row.title.slice(0, 1).toUpperCase()}</span>}
                      <span className="ops-row-copy">
                        <strong>{row.title}</strong>
                        <em>{row.preview}</em>
                        <time>{row.at ? stamp(row.at) : "No activity"}</time>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="ops-empty">
                <p className="ops-note">No saved conversations on this device.</p>
                <button type="button" onClick={() => onDash("dm")}>Start a chat</button>
              </div>
            )}
          </article>
          <article className="ops-card">
            <header>
              <h2><OrionIcon name="globe" size={16} /> Global Chat highlights</h2>
              <button type="button" onClick={() => onOpen("global")}>View all</button>
            </header>
            {highlights.length ? (
              <ul>
                {highlights.map((item) => {
                  const Icon = TOPIC_ICON[item.topic];
                  const hidden = filter && item.nsfw;
                  return (
                    <li key={item.id}>
                      <button type="button" className="ops-topic" onClick={() => onDash("discussion", item.id)}>
                        <span className="ops-row-copy">
                          <strong><i style={{ color: TOPIC_TONE[item.topic] }}><Icon size={14} /></i> {TOPIC_LABEL[item.topic]} · {hidden ? "NSFW" : item.title}</strong>
                          <em>{hidden ? "Hidden on this device" : item.author ? `Posted by ${item.author}` : item.body || "No description stored"}</em>
                          <time>{stamp(item.at)}</time>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="ops-empty">
                <p className="ops-note">No discussions stored on this device. This is not the whole network.</p>
                <button type="button" onClick={() => onOpen("global")}>Open Global Chat</button>
              </div>
            )}
          </article>
        </div>

        <article className="ops-card watch-shelf">
          <header>
            <h2><OrionIcon name="radio" size={16} /> Continue watching</h2>
            <button type="button" onClick={() => onOpen("stations")}>Browse</button>
          </header>
          {watched.length ? (
            <div className="watch-rail">
              {watched.map((item) => (
                <button key={item.id} type="button" className="watch-card" onClick={() => onWatch(item.id)}>
                  <span className="watch-art" aria-hidden="true"><OrionIcon name="radio" size={18} /></span>
                  <span className="ops-row-copy">
                    <strong>{item.title}</strong>
                    <em>{item.group || item.kind || "Live stream"}</em>
                  </span>
                </button>
              ))}
            </div>
          ) : <p className="ops-note">Play a stream and it will show up here.</p>}
        </article>
        <NewsBoard headlines={headlines} clusters={clusters} balance={balance} paused={newsPaused} />

        {nowPlaying || recentTracks.length ? (
          <article className="ops-card">
            <header>
              <h2>Listening</h2>
              <button type="button" onClick={() => onOpen("linking")}>Spotify</button>
            </header>
            {nowPlaying ? <p>{nowPlaying}</p> : null}
            {recentTracks.length ? (
              <ul className="ops-tracks">
                {recentTracks.slice(0, 5).map((item) => (
                  <li key={`${item.url}-${item.playedAt}`}>
                    <a href={item.url} target="_blank" rel="noreferrer">{item.title} · {item.artists}</a>
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ) : null}

        <article className="ops-card ops-log" data-matrix={matrix ? "on" : "off"}>
          <header>
            <h2><OrionIcon name="activity" size={16} /> Activity log</h2>
            <div className="ops-log-actions">
              <button
                type="button"
                className="ops-log-save"
                aria-pressed={autosave}
                onClick={() => setAutosave(setActivityAutosave(!autosave))}
              >
                {autosave ? "Autosave on close: on" : "Autosave on close: off"}
              </button>
              <button
                type="button"
                className="ops-log-save"
                aria-pressed={matrix}
                onClick={() => setMatrix(setActivityMatrix(!matrix))}
              >
                {matrix ? "Matrix mode: on" : "Matrix mode: off"}
              </button>
              <button type="button" className="ops-log-save" onClick={() => downloadActivityLog()}>
                Download JSON
              </button>
              <button type="button" className="ops-log-save" onClick={() => downloadActivityCsv()}>
                Download CSV
              </button>
            </div>
          </header>
          <p className="ops-note">This device records outbound network calls, integration and webhook results, errors, and key session or update events. Each network row keeps host, resolved IP when the server made the call, method, route, status, and latency. Clicks and typing are not recorded. Tokens and secret fields stay hidden.</p>
          <div className="ops-log-tools">
            <input value={logQuery} placeholder="Search host, route, or text" aria-label="Search activity log" onChange={(event) => setLogQuery(event.target.value)} />
            <select value={logKind} aria-label="Filter activity category" onChange={(event) => setLogKind(event.target.value)}>
              <option value="all">All categories</option>
              <option value="network">Network</option>
              <option value="integration">Integrations</option>
              <option value="error">Errors</option>
              <option value="session">Session</option>
              <option value="update">Updates</option>
              <option value="connection">Connections</option>
              <option value="peer">Peers</option>
            </select>
            <select value={logStatus} aria-label="Filter activity status" onChange={(event) => setLogStatus(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="ok">Success</option>
              <option value="bad">Failed</option>
            </select>
          </div>
          {log.length ? (
            <ol className="ops-log-list">
              {log.slice().reverse().filter((item) => {
                if (!isDiagnosticEntry(item)) return false;
                if (isFrameworkNoise(item.route || "", `${item.text} ${item.detail}`)) return false;
                const hay = `${item.text} ${item.detail} ${item.host || ""} ${item.route || ""} ${item.ip || ""}`.toLowerCase();
                if (logQuery.trim() && !hay.includes(logQuery.trim().toLowerCase())) return false;
                if (logKind === "integration" && !isIntegrationEntry(item)) return false;
                if (logKind === "error" && item.kind !== "error" && item.status !== 0 && !(typeof item.status === "number" && item.status >= 400)) return false;
                if (logKind !== "all" && logKind !== "integration" && logKind !== "error" && item.kind !== logKind) return false;
                if (logStatus === "ok" && !(typeof item.status === "number" && item.status >= 200 && item.status < 400)) return false;
                if (logStatus === "bad" && !(item.status === 0 || (typeof item.status === "number" && item.status >= 400))) return false;
                return true;
              }).map((item) => (
                <li key={item.id} data-fresh={freshIds.includes(item.id) ? "1" : "0"} data-tone={item.kind === "error" || item.status === 0 ? "bad" : activityStatusTone(item.status)}>
                  <button type="button" className="ops-log-row" aria-expanded={openLog === item.id} onClick={() => setOpenLog((value) => value === item.id ? "" : item.id)}>
                    <time>{stamp(item.at)}</time>
                    <b data-dir={item.dir}>{item.dir === "in" ? "IN" : item.dir === "out" ? "OUT" : "LOCAL"}</b>
                    <em>{item.kind}</em>
                    <i className="ops-log-status" data-tone={item.kind === "error" || item.status === 0 ? "bad" : activityStatusTone(item.status)}>{item.status == null ? "—" : item.status}</i>
                    <span>
                      <strong>{item.text}</strong>
                      {item.detail ? <small>{item.detail}</small> : null}
                    </span>
                  </button>
                  {openLog === item.id ? (
                    <dl className="ops-log-detail">
                      <div><dt>Host</dt><dd>{item.host || "—"}</dd></div>
                      <div><dt>IP</dt><dd>{item.ip || "Not resolved in the browser"}</dd></div>
                      <div><dt>Method</dt><dd>{item.method || "—"}</dd></div>
                      <div><dt>Route</dt><dd>{item.route || "—"}</dd></div>
                      <div><dt>Status</dt><dd>{item.status == null ? "—" : item.status}</dd></div>
                      <div><dt>Duration</dt><dd>{item.ms == null ? "—" : `${item.ms} ms`}</dd></div>
                      <div><dt>Summary</dt><dd>{item.summary || item.detail || "—"}</dd></div>
                    </dl>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : <p className="ops-note">No activity recorded on this device yet.</p>}
        </article>

        <article className="ops-card ops-storage">
          <header>
            <h2><HardDrive size={16} /> App storage</h2>
            <strong>{storage ? formatStore(storage.total) : "—"}</strong>
          </header>
          <p className="ops-note">These figures are local to this device. They do not include other people’s files.</p>
          {storage && binOverLimit(storage.recycle) ? <p className="ops-warn" role="status">The recycle bin is over 1 GB. Open Global Chat and permanently delete items you no longer need.</p> : null}
          {storageNote ? <p role="status">{storageNote}</p> : null}
          <ul className="ops-store-list">
            <li><span>Updates</span><b>{storage ? formatStore(storage.updates) : "—"}</b></li>
            <li><span>Direct messages</span><b>{storage ? formatStore(storage.messages) : "—"}</b></li>
            <li><span>Posts</span><b>{storage ? formatStore(storage.posts) : "—"}</b></li>
            <li><span>Recycle bin</span><b>{storage ? formatStore(storage.recycle) : "—"}</b></li>
            <li><span>Cache and temp</span><b>{storage ? formatStore(storage.cache) : "—"}</b></li>
            <li><span>Other app data</span><b>{storage ? formatStore(storage.other) : "—"}</b></li>
          </ul>
          <button type="button" onClick={() => setClearAsk(true)}><Trash2 size={16} /> Delete temp data and cache</button>
        </article>

        <article className="ops-card ops-quick-card">
          <header><h2><OrionIcon name="zap" size={16} /> Quick actions</h2></header>
          <div className="ops-quick">
            <button type="button" onClick={() => onDash("dm")}><OrionIcon name="chat" size={18} /> New direct message</button>
            <button type="button" onClick={() => onDash("group")}><OrionIcon name="users" size={18} /> Create group</button>
            <button type="button" onClick={() => onOpen("stations")}><OrionIcon name="radio" size={18} /> Browse live streams</button>
            <button type="button" onClick={() => onOpen("desk")}><OrionIcon name="pen" size={18} /> Write in Studio</button>
            <GrokSend ready={grokReady} kind="summary" title="Dashboard" text={`Smooth Orion dashboard for ${name}. Model ${modelReady ? "ready" : "not linked"}. X ${xConnected ? "connected" : "not connected"}.`} onNeedLink={() => onOpen("linking")} />
            <button type="button" onClick={() => onOpen("preferences")}><OrionIcon name="settings" size={18} /> App settings</button>
          </div>
        </article>
      </div>

      <aside className="ops-side">
        <article className="ops-card">
          <header><h2><OrionIcon name="radio" size={16} /> Network status</h2></header>
          <p className={connected ? "ops-good" : "ops-muted"}>{network.on ? "Global chat connected" : "Global chat disconnected"} · {network.privateNet ? "Private chats on" : "Private chats off"}</p>
          <PeerChart samples={samples} />
          <p className="ops-note">{latestSample ? `${latestSample.peers} peers now, saved on this device` : "No peer history yet"}</p>
          <dl>
            <div><dt><OrionIcon name="users" size={14} /> Peers seen here</dt><dd>{network.on ? network.peers : "—"}</dd></div>
            <div className="ops-quality"><dt><OrionIcon name="activity" size={14} /> Network quality</dt><dd data-rank={qualityTone}>{quality}</dd></div>
            <div><dt><OrionIcon name="shield" size={14} /> NAT</dt><dd>{nat}</dd></div>
          </dl>
          <button type="button" className="ops-primary" onClick={() => onDash("connect")}>{network.on ? "Reconnect" : "Connect"}</button>
        </article>
        <article className="ops-card">
          <header><h2><OrionIcon name="activity" size={16} /> Recent activity</h2></header>
          {log.length ? (
            <ul className="ops-activity">
              {log.slice().reverse().filter((item) => isDiagnosticEntry(item)).slice(0, 6).map((item) => (
                <li key={item.id}><span>{item.text}</span><time>{stamp(item.at)}</time></li>
              ))}
            </ul>
          ) : events.length ? (
            <ul className="ops-activity">
              {events.slice().reverse().filter((item, index, list) => list.findIndex((other) => other.text === item.text) === index).slice(0, 6).map((item) => (
                <li key={item.id}><span>{item.text}</span><time>{stamp(item.at)}</time></li>
              ))}
            </ul>
          ) : <p className="ops-note">No local events stored yet.</p>}
        </article>
        <article className="ops-card">
          <header><h2><OrionIcon name="rocket" size={16} /> Updates and announcements</h2></header>
          {updateInfo?.latest ? (
            <p><strong>{updateInfo.latest.name || updateInfo.latest.tag}</strong> {updateInfo.updateAvailable ? "is available." : "is the current release."}</p>
          ) : <p className="ops-note">{updateInfo?.error || (updateInfo ? `This device is on ${updateInfo.current}.` : "Checking this release.")}</p>}
          {updateInfo?.latest?.notes ? <p className="ops-note">{updateInfo.latest.notes.slice(0, 280)}</p> : null}
          <button type="button" onClick={() => onOpen("updates")}>Open About</button>
        </article>
      </aside>
      {clearAsk ? (
        <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="clear-store-title">
          <article className="gc-modal-card">
            <h2 id="clear-store-title">Delete temp data and cache?</h2>
            <p>This clears Smooth Orion cache, temporary local records, and leftover update files on this computer. Chats, posts, identity, and other people’s files stay.</p>
            <div className="gc-row">
              <button type="button" data-tone="warn" onClick={() => {
                void (async () => {
                  const cleared = await clearTempAndCache();
                  try {
                    await fetch("/api/app-storage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true, scope: "temp" }) });
                  } catch {
                    /* local cache still cleared */
                  }
                  setClearAsk(false);
                  setStorageNote(`Cleared ${cleared.cache} cache store${cleared.cache === 1 ? "" : "s"} and ${cleared.temp} temporary record${cleared.temp === 1 ? "" : "s"}.`);
                })();
              }}>Delete temp data and cache</button>
              <button type="button" data-tone="quiet" onClick={() => setClearAsk(false)}>Keep</button>
            </div>
          </article>
        </div>
      ) : null}
    </section>
  );
}
