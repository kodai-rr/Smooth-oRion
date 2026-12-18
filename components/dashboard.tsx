"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Bell, Cpu, Flame, FlaskConical, Gamepad2, Globe, MessageCircle, MessageSquare, Plus, Radio, Rocket, Settings, Shield, Users, Zap, type LucideIcon } from "lucide-react";
import { loadFriends, loadGroups, loadPortraits, readChat, type KeptFriend, type KeptGroup } from "@/lib/chat-keep";
import { smonHandle } from "@/lib/smon";
import { loadDashEvents, loadPeerSamples, noteDashEvent, type DashEvent, type PeerSample } from "@/lib/dash-live";
import { TOPIC_LABEL, loadDiscussions, loadFollowed, loadPrivacy, type Discussion, type Topic } from "@/lib/global-chat";
import OrionMark from "./orion-mark";

type View = "dashboard" | "room" | "global" | "stations" | "eye" | "account" | "updates";

type Release = { tag: string; name: string; notes: string; url: string; publishedAt?: string };

const TOPIC_ICON: Record<Topic, LucideIcon> = {
  general: MessageSquare,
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
  return new Date(at).toLocaleString("en-SG", { timeZone: "Asia/Singapore", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
  network,
  updateInfo,
  onOpen,
  onFriend,
  onDash,
}: {
  name: string;
  network: { on: boolean; peers: number; since: number | null; privateNet: boolean; people: { id: string; name: string }[] };
  updateInfo: { current: string; updateAvailable: boolean; error?: string; latest: Release | null; releases?: Release[] } | null;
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
  const [talks, setTalks] = useState<Discussion[]>([]);
  const [filter, setFilter] = useState(true);
  const [samples, setSamples] = useState<PeerSample[]>([]);
  const [events, setEvents] = useState<DashEvent[]>([]);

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
    const pull = () => {
      setPortraits(loadPortraits());
      setFollowed(loadFollowed().length);
      const privacy = loadPrivacy();
      setFilter(privacy.filter);
      const found = loadDiscussions();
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
    const applySamples = () => setSamples(loadPeerSamples());
    const applyEvents = () => setEvents(loadDashEvents());
    applySamples();
    applyEvents();
    window.addEventListener("orion-peer-samples", applySamples);
    window.addEventListener("orion-dash-events", applyEvents);
    return () => {
      window.removeEventListener("orion-peer-samples", applySamples);
      window.removeEventListener("orion-dash-events", applyEvents);
    };
  }, []);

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

  const highlights = talks.slice(0, 4);
  const latestSample = samples.length ? samples[samples.length - 1] : undefined;
  const directCount = friends.length;
  const groupCount = groups.length;
  const updateCount = updateInfo?.updateAvailable ? 1 : updateInfo ? 0 : null;
  const connected = network.on || network.privateNet;

  return (
    <section className="ops" data-drawer={drawer ? "open" : "closed"}>
      <div className="ops-main">
        <button type="button" className="ops-drawer" onClick={() => setDrawer((open) => !open)}>{drawer ? "Close network panel" : "Network panel"}</button>
        <article className="ops-welcome">
          <div>
            <h2>Welcome back, {name}</h2>
            <p>{connected ? "Connected on this device." : "Not connected from this device."} Figures here are local, not the whole network.</p>
            <div className="ops-actions">
              <button type="button" className="ops-primary" onClick={() => onDash("dm")}><MessageCircle size={16} /> Start a New Chat</button>
              <button type="button" onClick={() => onOpen("global")}><Globe size={16} /> Explore Global Chat</button>
              <button type="button" onClick={() => onOpen("stations")}><Radio size={16} /> Open a Station</button>
            </div>
          </div>
          <OrionMark className="ops-logo" />
        </article>

        <div className="ops-stats">
          <article>
            <i><Users size={18} /></i>
            <strong>{network.on ? network.peers : "—"}</strong>
            <span>Connected peers</span>
            <em>{network.on ? "Seen from this device" : "Global chat is off"}</em>
          </article>
          <article>
            <i><MessageSquare size={18} /></i>
            <strong>{directCount + groupCount}</strong>
            <span>Active chats</span>
            <em>{directCount} direct · {groupCount} groups saved</em>
          </article>
          <article>
            <i><Globe size={18} /></i>
            <strong>{followed}</strong>
            <span>Followed topics</span>
            <em>In Global Chat on this device</em>
          </article>
          <article>
            <i><Bell size={18} /></i>
            <strong>{updateCount === null ? "—" : updateCount}</strong>
            <span>New updates</span>
            <em>{updateInfo?.updateAvailable ? "Release available" : updateInfo?.error ? "Check unavailable" : "App and network"}</em>
          </article>
        </div>

        <div className="ops-split">
          <article className="ops-card">
            <header>
              <h2><MessageSquare size={16} /> Recent conversations</h2>
              <button type="button" onClick={() => onOpen("room")}>View all</button>
            </header>
            {conversations.length ? (
              <ul>
                {conversations.map((row) => (
                  <li key={row.id}>
                    <button type="button" onClick={() => (row.kind === "direct" ? onFriend(row.id) : onDash("open-group", row.id))}>
                      {row.photo ? <img src={row.photo} alt="" /> : <span>{row.title.slice(0, 1).toUpperCase()}</span>}
                      <strong>{row.title}</strong>
                      <em>{row.preview}</em>
                      <time>{row.at ? stamp(row.at) : "No activity"}</time>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="ops-note">No saved conversations on this device.</p>}
          </article>
          <article className="ops-card">
            <header>
              <h2><Globe size={16} /> Global Chat highlights</h2>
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
                        <i style={{ color: TOPIC_TONE[item.topic] }}><Icon size={16} /></i>
                        <strong>[{TOPIC_LABEL[item.topic]}] {hidden ? "NSFW" : item.title}</strong>
                        <em>{hidden ? "Hidden on this device" : item.body || "No description stored"}</em>
                        <time>{stamp(item.at)}</time>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="ops-note">No discussions stored on this device. This is not the whole network.</p>}
          </article>
        </div>

        <article className="ops-card ops-quick-card">
          <header><h2><Zap size={16} /> Quick actions</h2></header>
          <div className="ops-quick">
            <button type="button" onClick={() => onDash("dm")}><MessageCircle size={18} /> New direct message</button>
            <button type="button" onClick={() => onDash("group")}><Users size={18} /> Create group</button>
            <button type="button" onClick={() => onOpen("stations")}><Plus size={18} /> New station</button>
            <button type="button" onClick={() => onOpen("account")}><Settings size={18} /> App settings</button>
          </div>
        </article>
      </div>

      <aside className="ops-side">
        <article className="ops-card">
          <header><h2><Radio size={16} /> Network status</h2></header>
          <p className={connected ? "ops-good" : "ops-muted"}>{network.on ? "Global chat connected" : "Global chat disconnected"} · {network.privateNet ? "Private chats on" : "Private chats off"}</p>
          <PeerChart samples={samples} />
          <p className="ops-note">{latestSample ? `${latestSample.peers} peers now, saved on this device` : "No peer history yet"}</p>
          <dl>
            <div><dt><Users size={14} /> Peers seen here</dt><dd>{network.on ? network.peers : "—"}</dd></div>
            <div><dt><Activity size={14} /> Network quality</dt><dd>Not measured</dd></div>
            <div><dt><Shield size={14} /> NAT</dt><dd>Unavailable</dd></div>
          </dl>
          <button type="button" className="ops-primary" onClick={() => onDash("connect")}>{network.on ? "Reconnect" : "Connect"}</button>
        </article>
        <article className="ops-card">
          <header><h2><Activity size={16} /> Recent activity</h2></header>
          {events.length ? (
            <ul className="ops-activity">
              {events.slice().reverse().filter((item, index, list) => list.findIndex((other) => other.text === item.text) === index).slice(0, 6).map((item) => (
                <li key={item.id}><span>{item.text}</span><time>{stamp(item.at)}</time></li>
              ))}
            </ul>
          ) : <p className="ops-note">No local events stored yet.</p>}
        </article>
        <article className="ops-card">
          <header><h2><Rocket size={16} /> Updates and announcements</h2></header>
          {updateInfo?.latest ? (
            <p><strong>{updateInfo.latest.name || updateInfo.latest.tag}</strong> {updateInfo.updateAvailable ? "is available." : "is the current release."}</p>
          ) : <p className="ops-note">{updateInfo?.error || "No release metadata yet."}</p>}
          {updateInfo?.latest?.notes ? <p className="ops-note">{updateInfo.latest.notes.slice(0, 280)}</p> : null}
          <button type="button" onClick={() => onOpen("updates")}>Open updates</button>
        </article>
      </aside>
    </section>
  );
}
