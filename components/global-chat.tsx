"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Activity, Bell, Bookmark, Check, Clock, Code2, Cpu, Flame, Gamepad2, Globe, Home, MessageSquare, MoreHorizontal, PanelLeft, PanelLeftClose, PanelRight, PanelRightClose, Paperclip, Pin, Plus, Power, RadioTower, Reply, Search, Send, Settings, Shield, Smile, Sparkles, Users } from "lucide-react";
import {
  DEFAULT_PRIVACY,
  PUBLIC_WARNING,
  TOPIC_LABEL,
  TOPICS,
  acknowledgeGlobal,
  addDiscussion,
  adultContent,
  blockPeerLocal,
  globalAcknowledged,
  hideMessage,
  loadHidden,
  loadBlocks,
  loadDiscussions,
  loadFollowed,
  loadPrivacy,
  loadReports,
  loadSaved,
  loadTopics,
  loadMutes,
  muteActive,
  mutePeer,
  publicLinks,
  readNsfw,
  savePrivacy,
  saveReport,
  toggleFollow,
  togglePinned,
  toggleSaved,
  unblockPeerLocal,
  unmutePeer,
  type Discussion,
  type GlobalPrivacy,
  type Topic,
} from "@/lib/global-chat";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";

type Line = { id: string; peerId: string; name: string; text: string; self: boolean; at: number; quote?: { id: string; name: string; text: string }; topic?: Topic };
type Feed = "all" | "following" | "trending" | "active";
type Side = "explore" | "topics" | "following" | "trending" | "saved" | "activity";

const NAV: { id: Side; label: string; icon: typeof Home }[] = [
  { id: "explore", label: "Explore", icon: Home },
  { id: "topics", label: "Topics", icon: Sparkles },
  { id: "following", label: "Following", icon: Users },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "activity", label: "My Activity", icon: Clock },
];

const FEEDS: { id: Feed; label: string }[] = [
  { id: "all", label: "All Discussions" },
  { id: "following", label: "Following" },
  { id: "trending", label: "Trending" },
  { id: "active", label: "Most Active" },
];

const TOPIC_ICON: Record<Topic, typeof Home> = {
  general: MessageSquare,
  technology: Cpu,
  gaming: Gamepad2,
  science: Sparkles,
  development: Code2,
  entertainment: Flame,
  help: Shield,
  community: Users,
};

const EMOJI = ["😀", "👍", "🔥", "🎉", "👀"];
const REACTS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
function ago(at: number) {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function NsfwAgeDialog({ onConfirm, onKeep }: { onConfirm: () => void; onKeep: () => void }) {
  return (
    <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="nsfw-age-title">
      <article className="gc-modal-card">
        <h2 id="nsfw-age-title"><span className="gc-nsfw">NSFW</span> View adult posts?</h2>
        <p>Blocking NSFW content is on for this device. That is the default. It hides a post when the author marks it NSFW, and it also hides a post this device detects as adult content. Spaced letters, lookalike characters, and number substitutions are still detected.</p>
        <p>Turning the block off shows those posts here. It does not delete them. It does not change the filter on anyone else's device. A public message can still be copied by other people.</p>
        <p>Continue only if you are of legal age where you live to view this kind of content.</p>
        <div className="gc-row">
          <button type="button" data-tone="warn" onClick={onConfirm}>I am of legal age</button>
          <button type="button" data-tone="safe" onClick={onKeep}>Keep blocking</button>
        </div>
      </article>
    </div>
  );
}

export function GlobalPrivacyCard() {
  const [privacy, setPrivacy] = useState<GlobalPrivacy>(DEFAULT_PRIVACY);
  const [ageAsk, setAgeAsk] = useState(false);
  useEffect(() => setPrivacy(loadPrivacy()), []);
  function update(next: GlobalPrivacy) {
    setPrivacy(savePrivacy(next));
  }
  return (
    <article className="card gc-settings" id="global-privacy">
      <h2>Global Chat and privacy</h2>
      <p>These choices stay on this device. Direct messages from people who are not friends stay off unless you allow them.</p>
      <label><input type="checkbox" checked={privacy.presence} onChange={(event) => update({ ...privacy, presence: event.target.checked })} /> Show online status</label>
      <label>
        Direct messages from strangers
        <select value={privacy.strangers} onChange={(event) => update({ ...privacy, strangers: event.target.value as GlobalPrivacy["strangers"] })}>
          <option value="none">Requests only</option>
          <option value="friends">Friends only</option>
          <option value="everyone">Everyone</option>
        </select>
      </label>
      <label><input type="checkbox" checked={privacy.filter} onChange={(event) => { if (event.target.checked) update({ ...privacy, filter: true }); else setAgeAsk(true); }} /> Block NSFW content</label>
      <p><span className="gc-nsfw">NSFW</span> Blocking is on by default. A post is tagged NSFW when its author marks it, or when this device detects adult content. Disguised spellings are still tagged. Turning this off requires confirming you are of legal age.</p>
      {ageAsk ? <NsfwAgeDialog onConfirm={() => { update({ ...privacy, filter: false }); setAgeAsk(false); }} onKeep={() => setAgeAsk(false)} /> : null}
    </article>
  );
}

export default function GlobalChat({
  lines,
  ready,
  connected,
  peers,
  people,
  dial = null,
  selfName,
  selfHandle,
  identity,
  knownNames,
  fault,
  signal,
  onSignal,
  onConnect,
  onDisconnect,
  onSend,
  onFile,
  onOpenDirect,
  onBlock,
  onUnblock,
  reactions,
  onReact,
}: {
  lines: Line[];
  ready: boolean;
  connected: boolean;
  peers: number;
  people: { id: string; name: string }[];
  dial?: { label: string; step: number } | null;
  selfName: string;
  selfHandle: string;
  identity: "Guest" | "Permanent identity";
  knownNames: string[];
  fault: string;
  signal: "local" | "nostr" | "custom";
  onSignal: (mode: "local" | "nostr" | "custom") => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onSend: (text: string, topic: Topic, quote?: { id: string; name: string; text: string } | null) => Promise<boolean>;
  onFile: (file: File) => void;
  onOpenDirect: () => void;
  onBlock: (id: string) => void;
  onUnblock: (id: string) => void;
  reactions: Record<string, Record<string, string[]>>;
  onReact: (id: string, emoji: string) => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [side, setSide] = useState<Side>("explore");
  const [feed, setFeed] = useState<Feed>("all");
  const [topic, setTopic] = useState<Topic>("general");
  const [composeTopic, setComposeTopic] = useState<Topic>("general");
  const [nsfwMark, setNsfwMark] = useState(false);
  const [ageAsk, setAgeAsk] = useState(false);
  const [replyTo, setReplyTo] = useState<Discussion | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [title, setTitle] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [step, setStep] = useState(0);
  const [privacy, setPrivacy] = useState<GlobalPrivacy>(DEFAULT_PRIVACY);
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [followed, setFollowed] = useState<Topic[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<string[]>([]);
  const [mutes, setMutes] = useState<Record<string, number>>({});
  const [topics, setTopics] = useState<Record<string, Topic>>({});
  const [menu, setMenu] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [about, setAbout] = useState(false);
  const [notices, setNotices] = useState(false);
  const [reportFor, setReportFor] = useState<Discussion | null>(null);
  const [reason, setReason] = useState("Spam");
  const [note, setNote] = useState("");
  const [linkAsk, setLinkAsk] = useState<{ href: string; domain: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [needLink, setNeedLink] = useState(false);
  const [sending, setSending] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [showNav, setShowNav] = useState(true);
  const [showInfo, setShowInfo] = useState(true);
  const [navWidth, setNavWidth] = useState(388);
  const [infoWidth, setInfoWidth] = useState(340);
  const [flowNav, setFlowNav] = useState(true);
  const [flowInfo, setFlowInfo] = useState(true);

  useEffect(() => {
    const open = (id: string) => {
      if (!id) return;
      const item = loadDiscussions().find((entry) => entry.id === id);
      if (item && loadPrivacy().filter && (item.nsfw || adultContent(`${item.title} ${item.body}`))) return;
      setOpenId(id);
      setSide("explore");
      setReplyTo(null);
    };
    const stored = window.sessionStorage.getItem("smooth-orion-open-discussion");
    if (stored) {
      window.sessionStorage.removeItem("smooth-orion-open-discussion");
      open(stored);
    }
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id === "string") open(id);
    };
    window.addEventListener("orion-open-discussion", onOpen);
    return () => window.removeEventListener("orion-open-discussion", onOpen);
  }, []);

  useEffect(() => {
    if (!privacy.filter) return;
    const blocked = (item: { title: string; body: string; nsfw: boolean } | null | undefined) => Boolean(item && (item.nsfw || adultContent(`${item.title} ${item.body}`)));
    if (blocked(replyTo)) setReplyTo(null);
    const opened = discussions.find((entry) => entry.id === openId);
    if (blocked(opened)) setOpenId(null);
  }, [privacy.filter, openId, replyTo, discussions]);

  useEffect(() => {
    setAck(globalAcknowledged());
    setPrivacy(loadPrivacy());
    setDiscussions(loadDiscussions());
    setFollowed(loadFollowed());
    setSaved(loadSaved());
    setBlocks(loadBlocks());
    setMutes(loadMutes());
    setHiddenIds(loadHidden());
    setTopics(loadTopics());
  }, [lines.length]);

  useEffect(() => {
    let next = loadDiscussions();
    let changed = false;
    const picked = (line: Line) => {
      if (line.topic && line.topic !== "general") return line.topic;
      const quoted = line.quote?.id ? topics[line.quote.id] : undefined;
      if (quoted && quoted !== "general") return quoted;
      return topics[line.id] || line.topic || "general";
    };
    const take = (id: string, topic: Topic, title: string, body: string, at: number, nsfw: boolean) => {
      const before = next.find((item) => item.id === id);
      next = addDiscussion({ id, topic, title, body, at, nsfw });
      const after = next.find((item) => item.id === id);
      if (!before || before.topic !== after?.topic || before.nsfw !== after?.nsfw || before.title !== after?.title) changed = true;
    };
    for (const line of lines) {
      const packed = readNsfw(line.text);
      if ((line.quote?.name === "Discussion" || line.quote?.name === "NSFW") && line.quote.id && line.quote.text) {
        const title = line.quote.text.slice(0, 120);
        const text = packed.text;
        if (text === title || text.startsWith(`${title} — `)) {
          const body = text.startsWith(`${title} — `) ? text.slice(title.length + 3) : "";
          take(line.quote.id, picked(line), title, body, line.at, packed.marked || line.quote.name === "NSFW" || adultContent(`${title} ${body}`));
        }
        continue;
      }
      if (line.quote?.id) continue;
      const title = packed.text.slice(0, 120);
      if (!title) continue;
      take(line.id, picked(line), title, "", line.at, packed.marked || adultContent(title));
    }
    if (changed) setDiscussions(next);
  }, [lines, topics]);

  useEffect(() => {
    setNavWidth(readPane("smooth-orion-gc-nav", 240, 480, 388));
    setInfoWidth(readPane("smooth-orion-gc-info", 320, 460, 340));
    const navQuery = window.matchMedia("(min-width: 901px)");
    const apply = () => {
      setFlowNav(navQuery.matches);
      setFlowInfo(true);
      if (!navQuery.matches) setShowNav(false);
    };
    apply();
    navQuery.addEventListener("change", apply);
    return () => navQuery.removeEventListener("change", apply);
  }, []);

  function resizeNav(event: ReactPointerEvent<HTMLDivElement>) {
    dragPane(event, navWidth, 240, 480, "grow-right", (next) => {
      setNavWidth(next);
      keepPane("smooth-orion-gc-nav", next);
    });
  }

  function resizeInfo(event: ReactPointerEvent<HTMLDivElement>) {
    dragPane(event, infoWidth, 320, 460, "grow-left", (next) => {
      setInfoWidth(next);
      keepPane("smooth-orion-gc-info", next);
    });
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const known = useMemo(() => new Set(knownNames.map((name) => name.trim().toLowerCase()).filter(Boolean)), [knownNames]);
  const counts = useMemo(() => {
    const byTopic: Record<Topic, { messages: number; people: Set<string>; latest: number }> = Object.fromEntries(TOPICS.map((id) => [id, { messages: 0, people: new Set<string>(), latest: 0 }])) as Record<Topic, { messages: number; people: Set<string>; latest: number }>;
    for (const line of lines) {
      if (blocks.includes(line.peerId)) continue;
      const id = (line.topic && line.topic !== "general" ? line.topic : "") || topics[line.id] || "general";
      byTopic[id].messages += 1;
      byTopic[id].people.add(line.name);
      byTopic[id].latest = Math.max(byTopic[id].latest, line.at);
    }
    return byTopic;
  }, [lines, topics, blocks, hiddenIds]);

  const needle = query.trim().toLowerCase();
  const cards = discussions
    .filter((item) => {
      if (side === "saved" && !saved.includes(item.id)) return false;
      if ((side === "following" || feed === "following") && !followed.includes(item.topic)) return false;
      if (side === "topics" && item.topic !== topic) return false;
      if (hiddenIds.includes(item.id)) return false;
      const searchable = privacy.filter && postIsNsfw(item) ? `nsfw ${TOPIC_LABEL[item.topic]}` : `${item.title} ${item.body} ${TOPIC_LABEL[item.topic]}`;
      if (needle && !searchable.toLowerCase().includes(needle)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (feed === "trending" || side === "trending") return counts[b.topic].messages - counts[a.topic].messages || b.at - a.at;
      if (feed === "active") return (counts[b.topic].latest || b.at) - (counts[a.topic].latest || a.at);
      return b.at - a.at;
    });

  const activeTopics = TOPICS.filter((id) => counts[id].latest > Date.now() - 6 * 60 * 60 * 1000);

  function updatePrivacy(next: GlobalPrivacy) {
    setPrivacy(savePrivacy(next));
  }

  function inDiscussion(line: Line, item: Discussion) {
    if (blocks.includes(line.peerId)) return false;
    if (line.quote?.id === item.id || line.id === item.id) return true;
    if (line.quote) return false;
    const text = readNsfw(line.text).text;
    return text === item.title || text.startsWith(`${item.title} — `);
  }

  function isReply(line: Line, item: Discussion) {
    if (!inDiscussion(line, item) || line.id === item.id) return false;
    const text = readNsfw(line.text).text;
    return text !== item.title && text !== `${item.title}${item.body ? ` — ${item.body}` : ""}`;
  }

  function lineIsNsfw(text: string) {
    const packed = readNsfw(text);
    return packed.marked || adultContent(packed.text);
  }

  function closeComposer() {
    setComposerOpen(false);
    setEmojiOpen(false);
    setReplyTo(null);
    setNsfwMark(false);
  }

  function postIsNsfw(item: Pick<Discussion, "title" | "body" | "nsfw">) {
    return item.nsfw || adultContent(`${item.title} ${item.body}`);
  }

  function reactionBar(id: string) {
    const bucket = reactions[id] || {};
    const mine = [selfHandle, selfName].filter(Boolean);
    const chosen = Object.entries(bucket).filter(([, names]) => names.length > 0);
    return (
      <div className="gc-reacts">
        <button type="button" className="gc-react-open" aria-expanded={reactFor === id} aria-label="React with an emoji" onClick={() => setReactFor((current) => current === id ? null : id)}><Smile size={16} /></button>
        {reactFor === id ? REACTS.map((emoji) => (
          <button key={emoji} type="button" aria-label={`React ${emoji}`} aria-pressed={mine.some((person) => (bucket[emoji] || []).includes(person))} onClick={() => { onReact(id, emoji); setReactFor(null); }}>{emoji}</button>
        )) : null}
        {chosen.map(([emoji, names]) => (
          <span key={emoji} className="gc-who" tabIndex={0} aria-label={`${emoji} from ${names.join(", ")}`}>
            {emoji} {names.length}
            <em>{names.join(", ")}</em>
          </span>
        ))}
      </div>
    );
  }

  function openReply(item: Discussion) {
    if (privacy.filter && postIsNsfw(item)) return;
    setMenu(null);
    setReplyTo(item);
    setComposeTopic(item.topic);
    setOpenId(item.id);
    setComposerOpen(true);
  }

  async function publish() {
    if (sending || !ack) return;
    if (!ready) {
      setNeedLink(true);
      return;
    }
    const text = draft.replace(/\s+/g, " ").trim();
    const heading = (title || text).replace(/\s+/g, " ").trim().slice(0, 120);
    const body = title.trim() ? text : "";
    const adult = nsfwMark || adultContent(replyTo ? text : `${heading} ${body}`);
    const stamp = adult ? "[NSFW] " : "";
    if (replyTo) {
      if (privacy.filter && postIsNsfw(replyTo)) return;
      if (!text) return;
      setSending(true);
      const sent = await onSend(`${stamp}${text}`, replyTo.topic, { id: replyTo.id, name: adult ? "NSFW" : "Discussion", text: replyTo.title.slice(0, 80) });
      setSending(false);
      if (!sent) return;
      setDraft("");
      setNsfwMark(false);
      setTopics(loadTopics());
      setComposerOpen(false);
      setEmojiOpen(false);
      return;
    }
    if (!heading) return;
    const id = crypto.randomUUID();
    const message = body ? `${heading} — ${body}` : heading;
    setSending(true);
    const sent = await onSend(`${stamp}${message}`, composeTopic, { id, name: adult ? "NSFW" : "Discussion", text: heading });
    setSending(false);
    if (!sent) return;
    setDiscussions(addDiscussion({ id, topic: composeTopic, title: heading, body, nsfw: adult }));
    setDraft("");
    setTitle("");
    setNsfwMark(false);
    setTopics(loadTopics());
    setComposerOpen(false);
    setEmojiOpen(false);
  }

  function requestSend() {
    if (!ack || sending) return;
    if (!ready) {
      setNeedLink(true);
      return;
    }
    if (replyTo) {
      if (!draft.trim()) return;
      void publish();
      return;
    }
    if (!title.trim() && !draft.trim()) return;
    void publish();
  }

  return (
    <section
      className="gc"
      aria-label="Global chat"
      data-nav={showNav ? "open" : "closed"}
      data-info={showInfo ? "open" : "closed"}
      data-link={ready ? "connected" : connected ? "connecting" : "disconnected"}
      style={{ "--gc-nav": !flowNav || !showNav ? "0px" : `${navWidth}px`, "--gc-info": !flowInfo || !showInfo ? "0px" : `${infoWidth}px` } as CSSProperties}
    >
      <header className="gc-banner">
        <span className="gc-globe" aria-hidden="true"><Globe size={22} strokeWidth={1.75} /></span>
        <div>
          <h1>Global Chat <em>PUBLIC</em></h1>
          <p>A decentralized, public space to discuss, share, and connect with the Smooth Orion community.</p>
        </div>
        <div className="gc-linkbox">
          <span className="gc-linkstate" role="status" title={ready ? "Connected" : connected ? "Connecting" : "Disconnected"} aria-label={ready ? "Connected" : connected ? "Connecting" : "Disconnected"}><RadioTower size={26} strokeWidth={1.75} /></span>
          <label className="gc-signal" data-mode={signal}>
            <select aria-label="Signaling path" value={signal} onChange={(event) => onSignal(event.target.value as "local" | "nostr" | "custom")}>
              <option value="local">Local network</option>
              <option value="nostr">Public relays</option>
              <option value="custom">My relay</option>
            </select>
          </label>
          <button type="button" className="gc-connect" data-on={connected ? "yes" : "no"} title={connected ? "Disconnect" : "Connect"} aria-label={connected ? "Disconnect" : "Connect"} onClick={connected ? onDisconnect : onConnect}><Power size={20} strokeWidth={1.75} /></button>
        </div>
        <button type="button" className="gc-direct" title="Direct messages" aria-label="Direct messages" onClick={onOpenDirect}><MessageSquare size={20} strokeWidth={1.75} /></button>
      </header>
      {dial ? (
        <div className="peer-dial" role="status" aria-label={dial.label}>
          <span>{dial.label}</span>
          <i><b style={{ width: `${dial.step}%` }} /></i>
        </div>
      ) : null}
      <div className="gc-shell">
        {showNav && flowNav ? <div className="pane-resize" style={{ left: navWidth }} role="separator" aria-orientation="vertical" aria-label="Resize Global Chat menu" aria-valuemin={240} aria-valuemax={480} aria-valuenow={navWidth} tabIndex={0} onPointerDown={resizeNav} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(480, Math.max(240, navWidth + (event.key === "ArrowRight" ? 24 : -24))); setNavWidth(next); keepPane("smooth-orion-gc-nav", next); }} /> : null}
        {showInfo && flowInfo ? <div className="pane-resize" style={{ right: infoWidth }} role="separator" aria-orientation="vertical" aria-label="Resize Global Chat info" aria-valuemin={320} aria-valuemax={460} aria-valuenow={infoWidth} tabIndex={0} onPointerDown={resizeInfo} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(460, Math.max(320, infoWidth + (event.key === "ArrowLeft" ? 24 : -24))); setInfoWidth(next); keepPane("smooth-orion-gc-info", next); }} /> : null}
        <nav className="gc-rail" aria-label="Global chat sections">
          {NAV.map((item) => (
            <button key={item.id} type="button" data-active={side === item.id} onClick={() => { setSide(item.id); if (item.id === "following") setFeed("following"); if (item.id === "trending") setFeed("trending"); if (item.id === "explore") setFeed("all"); }}>
              <item.icon size={16} strokeWidth={1.75} /> {item.label}
            </button>
          ))}
          <button type="button" className="gc-new" onClick={() => { setReplyTo(null); setOpenId(null); setSide("explore"); setComposerOpen(true); }}><Plus size={16} strokeWidth={1.75} /> New Discussion</button>
          <article className="gc-live">
            <h2><Activity size={16} strokeWidth={1.75} /> Active Now</h2>
            <p>Live discussions in the community. Counts are people seen on this device.</p>
            <ul>
              {activeTopics.map((id) => (
                <li key={id}>
                  <i />
                  <span>[{TOPIC_LABEL[id]}] {(() => { const live = cards.find((item) => item.topic === id); if (!live) return TOPIC_LABEL[id]; return privacy.filter && postIsNsfw(live) ? "NSFW" : live.title; })()}</span>
                  <b>{counts[id].people.size > 0 ? <><Users size={12} /> {counts[id].people.size}</> : "No count"}</b>
                </li>
              ))}
              {activeTopics.length === 0 ? <li>No live discussions on this device.</li> : null}
            </ul>
          </article>
        </nav>
        <div className="gc-feed">
          <div className="gc-tools">
            <button type="button" className="gc-pane" aria-pressed={showNav} aria-label={showNav ? "Hide sections" : "Show sections"} title={showNav ? "Hide sections" : "Show sections"} onClick={() => setShowNav((open) => !open)}>{showNav ? <PanelLeftClose size={16} /> : <PanelLeft size={16} />}</button>
            <label className="gc-search">
              <Search size={16} strokeWidth={1.75} />
              <input ref={searchRef} value={query} placeholder="Search discussions, topics, or users..." aria-label="Search global chat" onChange={(event) => setQuery(event.target.value)} />
              <kbd>⌘K</kbd>
            </label>
            <button type="button" aria-label="Notices" title="Notices on this device" onClick={() => setNotices((open) => !open)}><Bell size={16} />{loadReports().length > 0 ? <i className="gc-dot" /> : null}</button>
            <button type="button" className="gc-pane" aria-pressed={showInfo} aria-label={showInfo ? "Hide info" : "Show info"} title={showInfo ? "Hide info" : "Show info"} onClick={() => setShowInfo((open) => !open)}>{showInfo ? <PanelRightClose size={16} /> : <PanelRight size={16} />}</button>
          </div>
          {notices ? <p className="gc-note">Notices stay on this device. Stored reports: {loadReports().length}. Mentions are not collected across the network. You are {identity === "Guest" ? "a guest" : "using a permanent identity"}{selfName ? ` as ${selfName}` : ""}. {peers} peer connection{peers === 1 ? "" : "s"} from this device. Search covers this device only.</p> : null}
          <div className="gc-tabs" role="tablist">
            {FEEDS.map((item) => (
              <button key={item.id} type="button" role="tab" data-active={feed === item.id} onClick={() => setFeed(item.id)}>{item.label}</button>
            ))}
          </div>
          <div className="gc-scroll">
          {!ack ? (
            <article className="gc-card">
              <h2>{["Public communication", "Identity", "Privacy", "Safety", "Participation"][step]}</h2>
              <p>{[PUBLIC_WARNING, "A guest name is temporary. A permanent identity is the name on this device. A matching name is not verification.", "Strangers cannot message you unless you allow it. Online status stays off until you turn it on.", "Mute, block, and report affect this device. They do not erase copies other people already have.", "Topics organize your view. Everyone in the room can still receive the message."][step]}</p>
              <div className="gc-row">
                {step > 0 ? <button type="button" onClick={() => setStep((value) => value - 1)}>Back</button> : null}
                {step < 4 ? <button type="button" onClick={() => setStep((value) => value + 1)}>Next</button> : <button type="button" onClick={() => { acknowledgeGlobal(); setAck(true); }}>Enter Global Chat</button>}
              </div>
            </article>
          ) : null}
          {cards.length === 0 ? <p className="gc-note">{ready ? "No discussions on this device yet. Start one with New Discussion." : "Connect to take part. Search only covers this device."}</p> : null}
          {!openId ? cards.map((item) => {
            const Icon = TOPIC_ICON[item.topic];
            const explicit = postIsNsfw(item);
            const hidden = privacy.filter && explicit;
            const related = lines.filter((line) => inDiscussion(line, item));
            const replies = related.filter((line) => isReply(line, item)).length;
            const latest = related.reduce((at, line) => Math.max(at, line.at), item.at);
            const savedOn = saved.includes(item.id);
            const following = followed.includes(item.topic);
            const muted = mutes[item.id] != null && muteActive(mutes[item.id]);
            return (
              <article key={item.id} className="gc-card" data-topic={item.topic} data-pinned={item.pinned ? "true" : "false"} data-muted={muted ? "true" : "false"} data-menu={menu === item.id ? "open" : "closed"}>
                <span className="gc-mark"><Icon size={22} strokeWidth={1.75} /></span>
                <div className="gc-card-body">
                  <h2>
                    <button type="button" className="gc-open" disabled={hidden} onClick={() => { if (!hidden) openReply(item); }}>
                      <em>{TOPIC_LABEL[item.topic]}</em>
                      {explicit ? <span className="gc-nsfw">NSFW</span> : null}
                      <span>{hidden ? "Hidden" : item.title}</span>
                    </button>
                    {item.pinned ? <span className="gc-pin" title="Pinned on this device"><Pin size={13} /></span> : null}
                  </h2>
                  <p>{hidden ? "Hidden on this device. The content filter blocks NSFW posts." : item.body || "Public message"}</p>
                  {!hidden && known.has(item.title.trim().toLowerCase()) ? <p className="gc-warn">This name matches someone you know. A matching name is not the same key.</p> : null}
                  <p className="gc-meta">
                    <span><Reply size={13} /> {replies} {replies === 1 ? "reply" : "replies"}</span>
                    <span><Clock size={13} /> {ago(latest)}</span>
                  </p>
                  {reactionBar(item.id)}
                  {hidden ? null : publicLinks(item.body).map((link) => (
                    <button key={link.href} type="button" className="gc-link" onClick={() => setLinkAsk(link)}>Open {link.domain}</button>
                  ))}
                </div>
                <div className="gc-card-actions">
                  <button type="button" title={hidden ? "Blocked by the content filter" : "Reply"} aria-label={hidden ? "Blocked by the content filter" : "Reply"} disabled={hidden} onClick={() => { if (!hidden) openReply(item); }}><Reply size={16} /></button>
                  <button type="button" title={item.pinned ? "Unpin" : "Pin"} aria-label={item.pinned ? "Unpin" : "Pin"} aria-pressed={item.pinned} onClick={() => setDiscussions(togglePinned(item.id))}><Pin size={16} /></button>
                  <button type="button" className="gc-save" title={savedOn ? "Remove saved" : "Save"} aria-label={savedOn ? "Remove saved" : "Save"} aria-pressed={savedOn} onClick={() => setSaved(toggleSaved(item.id))}><Bookmark size={16} /></button>
                  <button type="button" title="More actions" aria-label="More actions" aria-expanded={menu === item.id} onClick={() => setMenu(menu === item.id ? null : item.id)}><MoreHorizontal size={16} /></button>
                  {menu === item.id ? (
                    <div className="gc-more" role="menu">
                      <button type="button" role="menuitem" onClick={() => { setFollowed(toggleFollow(item.topic)); setMenu(null); }}>{following ? "Unfollow" : "Follow"}</button>
                      <button type="button" role="menuitem" onClick={() => { setSaved(toggleSaved(item.id)); setMenu(null); }}>{savedOn ? "Remove saved" : "Save"}</button>
                      <button type="button" role="menuitem" onClick={() => { setDiscussions(togglePinned(item.id)); setMenu(null); }}>{item.pinned ? "Unpin" : "Pin on this device"}</button>
                      <button type="button" role="menuitem" onClick={() => { setMutes(muted ? unmutePeer(item.id) : mutePeer(item.id, Date.now() + 60 * 60 * 1000)); setMenu(null); }}>{muted ? "Unmute" : "Mute discussion"}</button>
                      <button type="button" role="menuitem" onClick={() => { setHiddenIds(hideMessage(item.id)); setMenu(null); }}>Hide on this device</button>
                      <button type="button" role="menuitem" onClick={() => { const peer = lines.find((line) => line.text.includes(item.title))?.peerId; if (!peer) return; setBlocks(blockPeerLocal(peer)); onBlock(peer); setMenu(null); }}>Block sender on this device</button>
                      <button type="button" role="menuitem" onClick={() => { const peer = lines.find((line) => line.text.includes(item.title))?.peerId; if (!peer) return; setBlocks(unblockPeerLocal(peer)); onUnblock(peer); setMenu(null); }}>Unblock</button>
                      <button type="button" role="menuitem" onClick={() => { setReportFor(item); setMenu(null); }}>Report discussion</button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          }) : null}
          {openId && !discussions.some((entry) => entry.id === openId && privacy.filter && postIsNsfw(entry)) ? (
            <article className="gc-thread">
              <button type="button" onClick={() => { setOpenId(null); setReplyTo(null); }}>Back to Explore</button>
              {(() => {
                const item = discussions.find((entry) => entry.id === openId);
                if (!item) return <p>This discussion is not on this device.</p>;
                const thread = lines.filter((line) => isReply(line, item));
                return (
                  <>
                    <p className="gc-public-note">PUBLIC · {TOPIC_LABEL[item.topic]} {postIsNsfw(item) ? <span className="gc-nsfw">NSFW</span> : null} · {identity}</p>
                    <h2>{item.title} <button type="button" title="Reply" aria-label="Reply" onClick={() => openReply(item)}><Reply size={16} /></button></h2>
                    <p>{item.body || "No description yet."}</p>
                    {reactionBar(item.id)}
                    {thread.map((line) => (
                      <div key={line.id} className="gc-reply">
                        <p><strong>{line.self ? selfName || "You" : line.name}</strong> · {line.self ? identity : "Public name"} · {ago(line.at)} {lineIsNsfw(line.text) || postIsNsfw(item) ? <span className="gc-nsfw">NSFW</span> : null} <button type="button" title="Reply" aria-label="Reply" disabled={privacy.filter && (lineIsNsfw(line.text) || postIsNsfw(item))} onClick={() => { if (!(privacy.filter && (lineIsNsfw(line.text) || postIsNsfw(item)))) openReply(item); }}><Reply size={14} /></button><br />{privacy.filter && (lineIsNsfw(line.text) || postIsNsfw(item)) ? "Hidden on this device. The content filter blocks NSFW posts." : readNsfw(line.text).text}</p>
                        {reactionBar(line.id)}
                      </div>
                    ))}
                    {thread.length === 0 ? <p>No matching messages on this device yet.</p> : null}
                  </>
                );
              })()}
            </article>
          ) : null}
          </div>
          {composerOpen ? <form className="gc-compose" data-mode={replyTo ? "reply" : "post"} onSubmit={(event) => { event.preventDefault(); requestSend(); }}>
            <div className="gc-modes" role="group" aria-label="What you are writing">
              <button type="button" data-active={replyTo ? "false" : "true"} onClick={() => { setReplyTo(null); setOpenId(null); }}>New post</button>
              <span className="gc-public-chip">PUBLIC</span>
              <button type="button" className="gc-compose-close" onClick={closeComposer}>Close</button>
            </div>
            {replyTo && !(privacy.filter && postIsNsfw(replyTo)) ? (
              <p className="gc-replying"><span><Reply size={14} /> Replying in {replyTo.title}</span><button type="button" onClick={() => { setReplyTo(null); setOpenId(null); }}>Write a new post</button></p>
            ) : (
              <>
                <input value={title} placeholder="Post title" aria-label="Discussion title" onChange={(event) => setTitle(event.target.value)} />
                <div className="gc-topics" role="group" aria-label="Topic">
                  {TOPICS.map((id) => (
                    <button key={id} type="button" data-topic={id} data-active={composeTopic === id} onClick={() => { setComposeTopic(id); if (side === "topics") setTopic(id); }}>{TOPIC_LABEL[id]}</button>
                  ))}
                </div>
              </>
            )}
            <div className="gc-nsfw-pick">
              <button type="button" aria-pressed={nsfwMark} data-choice="nsfw" onClick={() => setNsfwMark((on) => !on)}>NSFW</button>
            </div>
            <textarea rows={3} value={draft} placeholder={replyTo && !(privacy.filter && postIsNsfw(replyTo)) ? `Reply in ${replyTo.title}` : "Write a public post..."} aria-label="Global chat message" disabled={!ack || sending} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); requestSend(); } }} />
            <div className="gc-compose-row">
              <button type="button" className="gc-icon" aria-label="Emoji" onClick={() => setEmojiOpen((open) => !open)}><Smile size={18} /></button>
              <button type="button" className="gc-icon" aria-label="Attach a file" disabled={!ready} onClick={() => fileRef.current?.click()}><Paperclip size={18} /></button>
              <input ref={fileRef} type="file" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onFile(file); }} />
              <button type="submit" className="gc-send" disabled={!ack || sending || !((replyTo && !(privacy.filter && postIsNsfw(replyTo))) ? draft.trim() : title.trim() || draft.trim())}>{(replyTo && !(privacy.filter && postIsNsfw(replyTo))) ? <Reply size={16} /> : <Send size={16} />} {(replyTo && !(privacy.filter && postIsNsfw(replyTo))) ? "Reply" : "Post"}</button>
            </div>
          </form> : (
            <div className="gc-compose gc-compose-shut">
              <button type="button" onClick={() => { setReplyTo(null); setComposerOpen(true); }}>New post</button>
            </div>
          )}
          {emojiOpen ? <div className="gc-row">{EMOJI.map((emoji) => <button key={emoji} type="button" onClick={() => { setDraft((value) => `${value}${emoji}`); setEmojiOpen(false); }}>{emoji}</button>)}</div> : null}
          {fault ? <p className="gc-warn">{fault}</p> : null}
          <p className="gc-note">People in the room can copy a public message. {people.length} {people.length === 1 ? "name has" : "names have"} been announced here. A name is not verification.</p>
        </div>
        <aside className="gc-side">
          <article className="gc-panel gc-prefs" id="gc-prefs">
            <h2><Settings size={16} /> Your Global Chat Settings</h2>
            <label className="gc-choice" data-tone={privacy.strangers === "everyone" ? "everyone" : privacy.strangers === "friends" ? "friends" : "none"}>
              Allow DMs
              <select aria-label="Allow DMs from strangers" value={privacy.strangers === "everyone" ? "everyone" : privacy.strangers === "friends" ? "friends" : "none"} onChange={(event) => updatePrivacy({ ...privacy, strangers: event.target.value as GlobalPrivacy["strangers"] })}>
                <option value="none">Requests only</option>
                <option value="friends">Friends only</option>
                <option value="everyone">Everyone</option>
              </select>
            </label>
            <button type="button" className="gc-slider" aria-pressed={privacy.presence} onClick={() => updatePrivacy({ ...privacy, presence: !privacy.presence })}>
              <span>Show online status</span>
              <i data-on={privacy.presence ? "yes" : "no"} aria-hidden="true" />
              <b>{privacy.presence ? "On" : "Off"}</b>
            </button>
            <button type="button" className="gc-slider" aria-pressed={privacy.filter} onClick={() => { if (privacy.filter) setAgeAsk(true); else updatePrivacy({ ...privacy, filter: true }); }}>
              <span>Block NSFW content</span>
              <i data-on={privacy.filter ? "yes" : "no"} aria-hidden="true" />
              <b>{privacy.filter ? "On" : "Off"}</b>
            </button>
            <p><span className="gc-nsfw">NSFW</span> Blocking is on by default. A post is tagged NSFW when its author marks it, or when this device detects adult content. Disguised spellings are still tagged. Turning this off requires confirming you are of legal age.</p>
          </article>
          <article className="gc-panel">
            <h2><Globe size={16} /> About Global Chat</h2>
            <p>A public, community-driven space. Messages are public and can be received, copied or shared by other participants.</p>
            <ul>
              <li data-ok="true"><Check size={14} /> Decentralized (P2P)</li>
              <li data-ok="true"><Check size={14} /> Public discussions</li>
              <li>Topic labels on this device</li>
              <li>Signed community moderation is not available</li>
            </ul>
            <button type="button" onClick={() => setAbout((open) => !open)}>Learn More</button>
            {about ? <p>There is no Smooth Orion server for this room. Topic labels and pins are kept on this device. Other peers still receive the message text. This is not end-to-end private.</p> : null}
          </article>
          <article className="gc-panel">
            <h2><Shield size={16} /> Community Guidelines</h2>
            <ul>
              <li>Be respectful and constructive</li>
              <li>No spam or mass advertising</li>
              <li>No malicious links or files</li>
              <li>No harassment or impersonation</li>
            </ul>
            <button type="button" onClick={() => setGuide((open) => !open)}>Read Full Guidelines</button>
            {guide ? <p>{PUBLIC_WARNING} Deleting or hiding a message here does not erase copies other participants already have.</p> : null}
          </article>
        </aside>
      </div>
      {ageAsk ? <NsfwAgeDialog onConfirm={() => { updatePrivacy({ ...privacy, filter: false }); setAgeAsk(false); }} onKeep={() => setAgeAsk(false)} /> : null}
      {needLink ? (
        <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="need-link-title">
          <article className="gc-modal-card" data-tone="link">
            <h2 id="need-link-title"><RadioTower size={22} strokeWidth={1.75} /> Connect before sending</h2>
            <p>Connect to Global Chat before sending this post.</p>
            <div className="gc-row">
              <button type="button" data-tone="safe" onClick={() => { setNeedLink(false); if (!connected) onConnect(); }}>Connect</button>
              <button type="button" data-tone="quiet" onClick={() => setNeedLink(false)}>Close</button>
            </div>
          </article>
        </div>
      ) : null}
      {reportFor ? (
        <form className="gc-report" onSubmit={(event) => {
          event.preventDefault();
          saveReport({ id: crypto.randomUUID(), at: Date.now(), reason, note: note.slice(0, 500), messageId: reportFor.id, sender: selfName || "public", peerId: reportFor.id, submitted: false });
          setReportFor(null);
          setNote("");
        }}>
          <h2>Report</h2>
          <p>This stays on this device. It is not sent to a moderator. It stores the discussion title, your reason, and your note. It does not include private chats or keys.</p>
          <select value={reason} onChange={(event) => setReason(event.target.value)}>
            {["Spam", "Harassment", "Impersonation", "Threats", "Malicious links", "Scams", "Inappropriate content", "Other abuse"].map((item) => <option key={item}>{item}</option>)}
          </select>
          <textarea value={note} maxLength={500} placeholder="What happened" onChange={(event) => setNote(event.target.value)} />
          <div className="gc-row">
            <button type="submit">Keep on this device</button>
            <button type="button" onClick={() => setReportFor(null)}>Cancel</button>
          </div>
        </form>
      ) : null}
      {linkAsk ? (
        <div className="gc-report" role="dialog" aria-label="Open link">
          <h2>Open {linkAsk.domain}</h2>
          <p>This leaves Smooth Orion. The page is not checked by this app.</p>
          <div className="gc-row">
            <button type="button" onClick={() => { window.open(linkAsk.href, "_blank", "noopener,noreferrer"); setLinkAsk(null); }}>Open</button>
            <button type="button" onClick={() => setLinkAsk(null)}>Cancel</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
