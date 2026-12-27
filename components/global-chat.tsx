"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import RelayAdmin from "@/components/relay-admin";
import PeerDial from "@/components/peer-dial";
import { sessionFeedPunch } from "@/lib/feed-punch";
import { joinRelayCredential, type JoinResult } from "@/lib/relay-join";
import { deviceOffline, DISCONNECTED_FILE_WARN, OFFLINE_FILE_WARN, OFFLINE_IMAGE_WARN } from "@/lib/offline-image";
import { announcePostCounts, markAllPostsSeen } from "@/lib/post-counts";
import { binOverLimit, formatStore, recycleBinBytes } from "@/lib/app-storage";
import { dropCopy } from "@/lib/copy-session";
import { ensureSmon } from "@/lib/smon";
import { Activity, Bell, BellOff, Bookmark, Camera, Check, CheckSquare, ChevronDown, ChevronRight, Clock, Code2, Cpu, Download, Flame, Gamepad2, Globe, Home, ListChecks, MessageSquare, MoreHorizontal, PanelRight, PanelRightClose, Paperclip, Pin, Plus, Power, Radio, RadioTower, Recycle, Reply, Search, Send, Settings, Shield, Smile, Sparkles, Square, Trash2, UserCheck, Users, Video, X } from "lucide-react";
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
  archivePost,
  dropArchived,
  forgetDiscussion,
  loadBin,
  loadGone,
  loadHidden,
  markGone,
  restoreArchived,
  loadBlocks,
  loadBoard,
  loadDiscussions,
  loadFollowed,
  loadPrivacy,
  loadReports,
  loadSaved,
  loadTopics,
  loadMutes,
  muteActive,
  mutePeer,
  postedWhen,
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
import { fileCaption, filePlays, inspectRoomFile, readFileToken } from "@/lib/room-media";
import { readStationToken, stationCaption } from "@/lib/station-post";
import { packPostStyle, POST_FONTS, postFontStack, readPostStyle, type PostFont } from "@/lib/post-style";
import { loadPostNotify, savePostNotify } from "@/lib/post-counts";
import { insertMention, loadTagNotices, loadTagSeen, mentionQuery, mentionsPerson, saveTagNotices, saveTagSeen, splitMentions, type TagNotice } from "@/lib/mentions";
import StationPost from "@/components/station-post";
import { VisibleVideo, useNeedWhenVisible } from "@/components/on-screen";
import { stripMediaMetadata } from "@/lib/media-clean";
import { scanLink, stripTrackingInText, type LinkScan } from "@/lib/safe-link";
import { dangerTagsForPost, type DangerFlag } from "@/lib/danger-flag";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";
import { followsPerson, loadFollowedPeople, toggleFollowPerson } from "@/lib/follow-people";
import { translateRoomText } from "@/lib/live-translation/engines";
import { nllbCode, translateLabel, type TranslateLang } from "@/lib/live-translation/languages";
import { LANG_EVENT, preferredLang } from "@/lib/app-lang";
import { loadTranslatePrefs, saveTranslatePrefs, TRANSLATE_EVENT } from "@/lib/dm-translate";
import { detectSourceLang } from "@/lib/guess-lang";

type Line = { id: string; peerId: string; name: string; text: string; self: boolean; at: number; quote?: { id: string; name: string; text: string }; topic?: Topic };

function DangerTags({ flags }: { flags: DangerFlag[] }) {
  if (!flags.length) return null;
  return (
    <div className="gc-danger-tags">
      {flags.map((flag) => (
        <span key={flag.tag} className="gc-danger-tag" tabIndex={0}>
          {flag.tag}
          <span className="gc-danger-tip" role="tooltip">
            <strong>{flag.tag}</strong>
            <span>{flag.meaning}</span>
            <span>{flag.why}</span>
          </span>
        </span>
      ))}
    </div>
  );
}
type Feed = "all" | "following" | "trending" | "active";
type Side = "explore" | "topics" | "following" | "trending" | "saved" | "activity";

const NAV: { id: Side; label: string; icon: typeof Home }[] = [
  { id: "explore", label: "Explore", icon: Home },
  { id: "topics", label: "Topics", icon: Sparkles },
  { id: "following", label: "Following", icon: UserCheck },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "activity", label: "My Activity", icon: Clock },
];

const FEEDS: { id: Feed; label: string }[] = [
  { id: "all", label: "All Discussions" },
  { id: "trending", label: "Trending" },
  { id: "active", label: "Most Active" },
];

const TOPIC_ICON: Record<Topic, typeof Home> = {
  general: MessageSquare,
  broadcast: Radio,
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
type SharedMedia = Record<string, { url: string; mime: string; name: string; size?: number }>;

export function RelayGuide({ signal, onCreate, onJoined, onAdminChanged, status }: { signal: string; onCreate: () => void; onJoined: (result: JoinResult) => void; onAdminChanged?: (status: { local?: string; network?: string[] }) => void; status: string }) {
  const [joinOpen, setJoinOpen] = useState(false);
  const [credentials, setCredentials] = useState("");
  const [whoName, setWhoName] = useState("");
  const [joinNote, setJoinNote] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    setWhoName(ensureSmon());
  }, []);

  async function connectRelay(event: FormEvent) {
    event.preventDefault();
    setJoining(true);
    setJoinNote("Connecting.");
    const result = await joinRelayCredential(credentials, whoName);
    setJoining(false);
    setJoinNote(result.message);
    onJoined(result);
  }

  return (
    <span className="gc-relay">
      <button type="button" onClick={onCreate}>Create my relay</button>
      {signal === "local" || signal === "custom" ? (
        <button type="button" aria-expanded={joinOpen} onClick={() => setJoinOpen((open) => !open)}>Join relay</button>
      ) : null}
      {joinOpen && (signal === "local" || signal === "custom") ? (
        <form className="gc-relay-join" onSubmit={(event) => { void connectRelay(event); }}>
          <label>
            Your name
            <input aria-label="Your name" placeholder="Name this relay will log" value={whoName} onChange={(event) => setWhoName(event.target.value)} />
          </label>
          <label>
            Relay credentials
            <input aria-label="Relay credentials" placeholder="Paste the join address and key" value={credentials} onChange={(event) => setCredentials(event.target.value)} />
          </label>
          <button type="submit" disabled={joining || !credentials.trim() || !whoName.trim()}>Connect</button>
          {joinNote ? <em role="status" data-ok={joinNote.startsWith("Connected") ? "yes" : joinNote === "Connecting." ? "wait" : "no"}>{joinNote}</em> : null}
        </form>
      ) : null}
      {signal === "local" || signal === "custom" ? <RelayAdmin kind={signal} onChanged={onAdminChanged} /> : null}
      {status ? <em role="status">{status}</em> : null}
    </span>
  );
}

function mediaKind(item: { kind: string }, saved: { mime: string }) {
  if (item.kind === "photo" || saved.mime.startsWith("image/")) return "image";
  if (saved.mime.startsWith("video/")) return "video";
  return "file";
}

function MentionText({ text }: { text: string }) {
  return <>{splitMentions(text).map((part, index) => part.mention ? <span key={`${part.text}-${index}`} className="gc-mention">{part.text}</span> : part.text)}</>;
}

function ChatMedia({ item, media, onNeed }: { item: { id: string; kind: "photo" | "voice" | "file" }; media: SharedMedia; onNeed?: (id: string) => void }) {
  const saved = media[item.id];
  const waitForScreen = item.kind === "file";
  const needRef = useNeedWhenVisible(item.id, waitForScreen && !saved, saved ? undefined : onNeed);
  if (!saved) return <div ref={needRef}><p className="gc-note">{waitForScreen ? "Video preview waits until this post is on screen." : "Streaming this file from the copy session."}</p></div>;
  const kind = mediaKind(item, saved);
  function keep() {
    if (!saved) return;
    const link = document.createElement("a");
    link.href = saved.url;
    link.download = saved.name || "file";
    link.click();
  }
  return (
    <div className="gc-preview">
      {kind === "image" ? <img src={saved.url} alt={item.kind === "photo" ? "Photo" : "Picture"} /> : null}
      {kind === "video" ? <VisibleVideo src={saved.url} /> : null}
      {kind === "file" ? <p className="gc-note">File</p> : null}
      <button type="button" className="gc-download" aria-label="Download" title="Download" onClick={(event) => { event.stopPropagation(); keep(); }}><Download size={16} /></button>
    </div>
  );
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
          <option value="followed">People I follow</option>
          <option value="everyone">Everyone</option>
        </select>
      </label>
      <label><input type="checkbox" checked={privacy.filter} onChange={(event) => { if (event.target.checked) update({ ...privacy, filter: true }); else setAgeAsk(true); }} /> Block NSFW content</label>
      <p><span className="gc-nsfw">NSFW</span> Blocking is on by default. A post is tagged NSFW when its author marks it, or when this device detects adult content. Disguised spellings are still tagged. Turning this off requires confirming you are of legal age.</p>
      {ageAsk ? <NsfwAgeDialog onConfirm={() => { update({ ...privacy, filter: false }); setAgeAsk(false); }} onKeep={() => setAgeAsk(false)} /> : null}
    </article>
  );
}

const EMPTY_LINES = [
  { title: "The feed packed a lunch and left.", urge: "Write the first post and give it a reason to come back." },
  { title: "Zero posts. The void is doing stand-up.", urge: "Save the room. Create something punchy." },
  { title: "This feed is so empty it echoes.", urge: "Make the first noise. Post it." },
  { title: "Digital tumbleweeds. No opinions yet.", urge: "Be the tumbleweed with a take." },
  { title: "Blank feed. Perfect crime scene.", urge: "Leave the first clue. Create a post." },
];

const OFFLINE_LINES = [
  { title: "No signal. The packets went home.", urge: "You are not connected. Connect, then create something." },
  { title: "Disconnected. The feed cannot hear you.", urge: "The network is dark. Connect, then write the first post." },
  { title: "Offline. Even the spinner took a nap.", urge: "Wake the room up: connect, then create something." },
];

const DEVICE_OFFLINE_LINES = [
  { title: "No signal. The packets went home.", urge: "This device has no network. Wait for a connection, then create something." },
  { title: "The feed cannot hear you.", urge: "Global Chat is waiting on this device's network. Create something when you are back." },
  { title: "Offline. Even the spinner took a nap.", urge: "Wake the room up when the network returns, then create something." },
];

function OfflineNotice({ ready, onConnect }: { ready: boolean; onConnect: () => void }) {
  const [offline, setOffline] = useState(() => deviceOffline());
  useEffect(() => {
    const sync = () => setOffline(deviceOffline());
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (ready && !offline) return null;
  return (
    <aside className="gc-offline-banner" role="status">
      <span className="gc-offline-pulse" aria-hidden="true" />
      <div>
        <strong>You are not connected</strong>
        <p>{offline ? "This device has no network. Global Chat cannot send or receive posts." : "Global Chat is offline on this device. Connect to join the room."}</p>
      </div>
      {!ready ? <button type="button" onClick={onConnect}>Connect</button> : null}
    </aside>
  );
}

const TAB_EMPTY: Record<string, { title: string; urge: string }[]> = {
  following: [
    { title: "Following is quieter than a library during a fire drill.", urge: "Follow a person and their posts will actually show up here." },
    { title: "No followed people. The feed brought an empty chair.", urge: "Follow someone worth reading, then come back." },
    { title: "Following has tumbleweeds and one unpaid intern.", urge: "Pick a person to follow. The intern cannot do it for you." },
  ],
  activity: [
    { title: "Your activity log filed for unemployment.", urge: "Post or reply and this tab will have something to gossip about." },
    { title: "My Activity is a blank timesheet.", urge: "Clock in with a post. The void does not count as work." },
    { title: "Nothing from you yet. The archive yawned.", urge: "Write a post and give this tab a job." },
  ],
  saved: [
    { title: "Saved is empty. The bookmarks went for a walk.", urge: "Save a post and they might come back with it." },
    { title: "No saved posts. The shelf is just shelf.", urge: "Bookmark something before it scrolls into legend." },
  ],
  topics: [
    { title: "This topic is quieter than a muted microphone.", urge: "Be the first voice, or pick another topic." },
    { title: "Zero posts in this topic. Even the echo left.", urge: "Start the thread and give the echo a reason to return." },
  ],
  trending: [
    { title: "Nothing is trending. The charts took a nap.", urge: "Post something loud enough to wake them." },
    { title: "Trending is empty. Fame called in sick.", urge: "Make the first spike and steal the chart." },
  ],
  active: [
    { title: "Most Active has nothing to brag about yet.", urge: "Start a thread and give the leaderboard a pulse." },
    { title: "No active discussions. The room is holding its breath.", urge: "Say something and let the replies pile up." },
  ],
};

function TabEmpty({ kind }: { kind: string }) {
  const lines = TAB_EMPTY[kind] || TAB_EMPTY.following;
  const [line, setLine] = useState(0);
  useEffect(() => {
    setLine(sessionFeedPunch(`tab-${kind}`, lines.length));
  }, [kind, lines.length]);
  const copy = lines[line % lines.length];
  return (
    <section className="gc-empty" aria-label="Empty tab">
      <p className="gc-empty-kicker">Nothing here yet</p>
      <h2>{copy.title}</h2>
      <p>{copy.urge}</p>
    </section>
  );
}

function FeedWait({ ready, onConnect, onCreate }: { ready: boolean; onConnect: () => void; onCreate: () => void }) {
  const [offline, setOffline] = useState(() => deviceOffline());
  const [line, setLine] = useState(0);
  const [game, setGame] = useState<"packet" | "signal" | "orbit">("packet");
  const [score, setScore] = useState(0);
  const [spot, setSpot] = useState({ x: 46, y: 42 });
  const [lit, setLit] = useState(1);
  const [orbit, setOrbit] = useState(0);
  const cutOff = !ready || offline;
  const kind = !ready ? "offline" : offline ? "device" : "empty";
  const lines = !ready ? OFFLINE_LINES : offline ? DEVICE_OFFLINE_LINES : EMPTY_LINES;
  const copy = lines[line % lines.length];

  useEffect(() => {
    const sync = () => setOffline(deviceOffline());
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  useEffect(() => {
    setLine(sessionFeedPunch(kind, lines.length));
  }, [kind, lines.length]);

  useEffect(() => {
    if (game !== "orbit") return;
    const timer = window.setInterval(() => setOrbit((value) => (value + 8) % 360), 80);
    return () => window.clearInterval(timer);
  }, [game]);

  function scored() {
    setScore((value) => value + 1);
  }

  return (
    <section className={`gc-empty${cutOff ? " gc-empty-offline" : ""}`} aria-label={cutOff ? "Not connected" : "Empty feed"}>
      {cutOff ? (
        <div className="gc-offline-cast" aria-hidden="true">
          <span className="gc-offline-tower" />
          <i />
          <i />
          <i />
          <b />
        </div>
      ) : (
        <div className="gc-empty-cast" aria-hidden="true">
          <i />
          <b />
          <em />
        </div>
      )}
      <p className="gc-empty-kicker">{cutOff ? "Not connected" : "No posts yet"}</p>
      <h2>{copy.title}</h2>
      <p>{copy.urge}</p>
      <div className="gc-empty-actions">
        {!ready ? <button type="button" className="gc-empty-create" onClick={onConnect}>Connect to Global Chat</button> : null}
        <button type="button" className="gc-empty-create" onClick={onCreate}>Create something</button>
      </div>
      <div className="gc-empty-games" role="tablist" aria-label="Feed games">
        <button type="button" role="tab" data-active={game === "packet"} onClick={() => setGame("packet")}>Catch packets</button>
        <button type="button" role="tab" data-active={game === "signal"} onClick={() => setGame("signal")}>Light the signal</button>
        <button type="button" role="tab" data-active={game === "orbit"} onClick={() => setGame("orbit")}>Tag the moon</button>
      </div>
      <div className="gc-empty-game">
        {game === "packet" ? (
          <button
            type="button"
            className="gc-empty-packet"
            style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
            aria-label="Catch the packet"
            onClick={() => {
              scored();
              setSpot({ x: 10 + Math.random() * 72, y: 16 + Math.random() * 58 });
            }}
          >
            ✦
          </button>
        ) : null}
        {game === "signal" ? (
          <div className="gc-empty-signal">
            {[0, 1, 2].map((index) => (
              <button
                key={index}
                type="button"
                data-lit={lit === index ? "yes" : "no"}
                aria-label={`Signal bar ${index + 1}`}
                onClick={() => {
                  if (lit !== index) return;
                  scored();
                  setLit((index + 1 + Math.floor(Math.random() * 2)) % 3);
                }}
              />
            ))}
          </div>
        ) : null}
        {game === "orbit" ? (
          <button
            type="button"
            className="gc-empty-moon"
            style={{ transform: `rotate(${orbit}deg) translateX(58px) rotate(${-orbit}deg)` }}
            aria-label="Tag the moon"
            onClick={scored}
          />
        ) : null}
      </div>
      <p role="status">{cutOff ? "Offline taps" : "Arcade score"}: {score}</p>
    </section>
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
  onDismissFault,
  media = {},
  onConnect,
  onDisconnect,
  onSend,
  onFile,
  onNeedMedia,
  onDeleteOwn,
  onOpenDirect,
  groups = [],
  onFriendRequest,
  onInviteGroup,
  incoming = null,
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
  onDismissFault?: () => void;
  media?: SharedMedia;
  onConnect: () => void;
  onDisconnect: () => void;
  onSend: (text: string, topic: Topic, quote?: { id: string; name: string; text: string } | null) => Promise<boolean>;
  onFile: (file: File, caption: string, topic: Topic, quote?: { id: string; name: string; text: string } | null) => Promise<boolean>;
  onNeedMedia?: (id: string) => void;
  onDeleteOwn?: (id: string, fileId?: string) => void;
  onOpenDirect: () => void;
  groups?: { id: string; title: string }[];
  onFriendRequest?: (person: { id: string; name: string }) => void;
  onInviteGroup?: (person: { id: string; name: string }, groupId: string) => void;
  incoming?: { text: string; action: string; onAccept: () => void; onDismiss: () => void } | null;
  onBlock: (id: string) => void;
  onUnblock: (id: string) => void;
  reactions: Record<string, Record<string, string[]>>;
  onReact: (id: string, emoji: string) => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const composeRef = useRef<HTMLFormElement>(null);
  const postCamRef = useRef<HTMLVideoElement>(null);
  const postLensRef = useRef<MediaStream | null>(null);
  const threadFileRef = useRef<HTMLInputElement>(null);
  const threadCamRef = useRef<HTMLVideoElement>(null);
  const threadLensRef = useRef<MediaStream | null>(null);
  const threadStopRef = useRef<(() => void) | null>(null);
  const [side, setSide] = useState<Side>("explore");
  const [followingOpen, setFollowingOpen] = useState(false);
  const [feed, setFeed] = useState<Feed>("all");
  const [topic, setTopic] = useState<Topic>("general");
  const [composeTopic, setComposeTopic] = useState<Topic>("general");
  const [nsfwMark, setNsfwMark] = useState(false);
  const [postItalic, setPostItalic] = useState(false);
  const [postFont, setPostFont] = useState<PostFont>("sans");
  const [ageAsk, setAgeAsk] = useState(false);
  const [replyTo, setReplyTo] = useState<Discussion | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [held, setHeld] = useState<{ file: File; url: string; mime: string } | null>(null);
  const [postLens, setPostLens] = useState<MediaStream | null>(null);
  const [threadHeld, setThreadHeld] = useState<{ file: File; url: string; mime: string } | null>(null);
  const [threadLens, setThreadLens] = useState<MediaStream | null>(null);
  const [threadLensMode, setThreadLensMode] = useState<"photo" | "video">("photo");
  const [threadRecording, setThreadRecording] = useState(false);
  const [holdFault, setHoldFault] = useState("");
  const [flashNote, setFlashNote] = useState("");
  const [offlineFlash, setOfflineFlash] = useState(false);
  const [deviceCut, setDeviceCut] = useState(() => deviceOffline());
  const offlineTimer = useRef(0);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [threadDraft, setThreadDraft] = useState("");
  const threadReplyRef = useRef<HTMLInputElement>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const replyTail = useRef("");
  const [title, setTitle] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [step, setStep] = useState(0);
  const [privacy, setPrivacy] = useState<GlobalPrivacy>(DEFAULT_PRIVACY);
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [followedPeople, setFollowedPeople] = useState<string[]>([]);
  const [followedTopics, setFollowedTopics] = useState<Topic[]>([]);
  const [gloss, setGloss] = useState<Record<string, { text: string; target: string; source: string }>>({});
  const [glossBusy, setGlossBusy] = useState("");
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [targetLang, setTargetLang] = useState<TranslateLang>("en");
  const translateQueue = useRef(Promise.resolve());
  const translateSeen = useRef(new Set<string>());
  const [saved, setSaved] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<string[]>([]);
  const [mutes, setMutes] = useState<Record<string, number>>({});
  const [topics, setTopics] = useState<Record<string, Topic>>({});
  const [menu, setMenu] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [about, setAbout] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [postNotify, setPostNotify] = useState(false);
  const [notices, setNotices] = useState(false);
  const [tagNotices, setTagNotices] = useState<TagNotice[]>([]);
  const [tagFlash, setTagFlash] = useState("");
  const tagSeeded = useRef(false);
  const tagFlashTimer = useRef(0);
  const [reportFor, setReportFor] = useState<Discussion | null>(null);
  const [reason, setReason] = useState("Spam");
  const [note, setNote] = useState("");
  const [linkAsk, setLinkAsk] = useState<{ href: string; domain: string } | null>(null);
  const [linkScan, setLinkScan] = useState<LinkScan | null>(null);
  const [scanDraft, setScanDraft] = useState("");
  const [scanResult, setScanResult] = useState<LinkScan | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusReplyId, setFocusReplyId] = useState<string | null>(null);
  const [replyLine, setReplyLine] = useState<Line | null>(null);
  const [personAsk, setPersonAsk] = useState<{ id: string; name: string } | null>(null);
  const [needLink, setNeedLink] = useState(false);
  const [sending, setSending] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [goneIds, setGoneIds] = useState<string[]>([]);
  const [ownDelete, setOwnDelete] = useState<Discussion | null>(null);
  const [foreverAsk, setForeverAsk] = useState<Discussion | null>(null);
  const [binBytes, setBinBytes] = useState(0);
  const [deletedOpen, setDeletedOpen] = useState(false);
  const [restoreNote, setRestoreNote] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [ownDeletes, setOwnDeletes] = useState<Discussion[]>([]);
  const [activeSince, setActiveSince] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [showInfo, setShowInfo] = useState(false);
  const [feedMoved, setFeedMoved] = useState(false);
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
      setFocusReplyId(null);
      setShowInfo(true);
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
    if (blocked(opened)) {
      setOpenId(null);
      setFocusReplyId(null);
      setShowInfo(false);
    }
  }, [privacy.filter, openId, replyTo, discussions]);

  useEffect(() => {
    const sync = () => setDeviceCut(deviceOffline());
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  useEffect(() => {
    setAck(globalAcknowledged());
    setPrivacy(loadPrivacy());
    setDiscussions(loadDiscussions());
    setFollowedPeople(loadFollowedPeople());
    setFollowedTopics(loadFollowed());
    setSaved(loadSaved());
    setBlocks(loadBlocks());
    setMutes(loadMutes());
    setHiddenIds(loadHidden());
    setGoneIds(loadGone());
    setTopics(loadTopics());
    setPostNotify(loadPostNotify());
    setTagNotices(loadTagNotices());
    setAutoTranslate(loadTranslatePrefs().auto);
    setTargetLang(preferredLang());
    markAllPostsSeen();
  }, [lines]);

  useEffect(() => {
    const sync = () => {
      setAutoTranslate(loadTranslatePrefs().auto);
      setTargetLang(preferredLang());
      translateSeen.current.clear();
    };
    window.addEventListener(LANG_EVENT, sync);
    window.addEventListener(TRANSLATE_EVENT, sync);
    return () => {
      window.removeEventListener(LANG_EVENT, sync);
      window.removeEventListener(TRANSLATE_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    announcePostCounts();
  }, [discussions, hiddenIds, goneIds]);

  useEffect(() => {
    void recycleBinBytes().then(setBinBytes);
  }, [deletedOpen, discussions, hiddenIds, goneIds]);

  useEffect(() => {
    let next = loadDiscussions();
    let changed = false;
    const picked = (line: Line) => {
      if (line.topic && line.topic !== "general") return line.topic;
      const quoted = line.quote?.id ? topics[line.quote.id] : undefined;
      if (quoted && quoted !== "general") return quoted;
      return topics[line.id] || line.topic || "general";
    };
    const take = (id: string, topic: Topic, title: string, body: string, at: number, nsfw: boolean, author: string, italic = false, font: PostFont = "sans") => {
      const before = next.find((item) => item.id === id);
      next = addDiscussion({ id, topic, title, body, at, nsfw, author, italic, font });
      const after = next.find((item) => item.id === id);
      if (!before || before.topic !== after?.topic || before.nsfw !== after?.nsfw || before.title !== after?.title || before.author !== after?.author || before.italic !== after?.italic || before.font !== after?.font) changed = true;
    };
    const authorOf = (line: Line) => line.self ? (selfName || line.name || "You") : line.name;
    for (const line of lines) {
      const packed = readNsfw(line.text);
      const styled = readPostStyle(packed.text);
      packed.text = styled.text;
      if ((line.quote?.name === "Discussion" || line.quote?.name === "NSFW") && line.quote.id && line.quote.text) {
        const title = readPostStyle(line.quote.text).text.slice(0, 120);
        const text = packed.text;
        if (text === title || text.startsWith(`${title} — `)) {
          const body = text.startsWith(`${title} — `) ? text.slice(title.length + 3) : "";
          take(line.quote.id, readStationToken(text) ? "broadcast" : picked(line), title, body, line.at, packed.marked || line.quote.name === "NSFW" || adultContent(`${title} ${body}`), authorOf(line), styled.italic, styled.font);
        }
        continue;
      }
      if (line.quote?.id) continue;
      const attached = readFileToken(packed.text);
      if (attached && (attached.kind === "photo" || attached.kind === "file")) {
        const caption = fileCaption(packed.text);
        const split = caption.indexOf(" — ");
        const title = (split > 0 ? caption.slice(0, split) : caption).slice(0, 120) || (attached.kind === "photo" ? "Photo" : "Video");
        take(line.id, picked(line), title, packed.text, line.at, packed.marked || adultContent(caption), authorOf(line), styled.italic, styled.font);
        continue;
      }
      const stream = readStationToken(packed.text);
      if (stream) {
        const caption = stationCaption(packed.text);
        const split = caption.indexOf(" — ");
        const title = (split > 0 ? caption.slice(0, split) : caption).slice(0, 120) || "Live stream";
        take(line.id, "broadcast", title, packed.text, line.at, packed.marked || adultContent(caption), authorOf(line), styled.italic, styled.font);
        continue;
      }
      const title = packed.text.slice(0, 120);
      if (!title) continue;
      take(line.id, picked(line), title, "", line.at, packed.marked || adultContent(title), authorOf(line), styled.italic, styled.font);
    }
    if (changed) setDiscussions(next);
  }, [lines, topics, selfName]);

  useEffect(() => {
    setNavWidth(readPane("smooth-orion-gc-nav", 240, 480, 388));
    setInfoWidth(readPane("smooth-orion-gc-info", 320, 460, 340));
    const navQuery = window.matchMedia("(min-width: 901px)");
    const apply = () => {
      setFlowNav(navQuery.matches);
      setFlowInfo(true);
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
        setSearchOpen(true);
        window.setTimeout(() => searchRef.current?.focus(), 0);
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
      const id = readStationToken(line.text) ? "broadcast" : (line.topic && line.topic !== "general" ? line.topic : "") || topics[line.id] || "general";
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
      if (side === "activity" && !ownPost(item) && !threadLines(item).some((line) => line.self)) return false;
      if (side !== "activity" && side !== "saved" && (side === "following" || feed === "following") && !followsPerson(postAuthor(item), followedPeople)) return false;
      if (side === "topics" && item.topic !== topic && !(topic === "broadcast" && (readStationToken(item.body) || readStationToken(item.title)))) return false;
      if (hiddenIds.includes(item.id) || goneIds.includes(item.id)) return false;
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

  const activePeers = [
    ...(ready ? [{ id: "self", name: selfName || "You" }] : []),
    ...people.filter((person) => person.id && person.name),
  ];
  const cardIds = cards.map((item) => item.id).join("|");

  useEffect(() => {
    if (!autoTranslate) return;
    const jobs: { id: string; text: string }[] = [];
    for (const item of cards) {
      if (privacy.filter && postIsNsfw(item)) continue;
      const title = stripTrackingInText(item.title);
      const body = shownBody(item);
      if (title) jobs.push({ id: `${item.id}:title`, text: title });
      if (body) jobs.push({ id: `${item.id}:body`, text: body });
    }
    const open = discussions.find((item) => item.id === openId);
    if (open && !(privacy.filter && postIsNsfw(open))) {
      const title = stripTrackingInText(open.title);
      const body = shownBody(open);
      if (title) jobs.push({ id: `${open.id}:title`, text: title });
      if (body) jobs.push({ id: `${open.id}:body`, text: body });
      for (const line of threadLines(open)) {
        const caption = stripTrackingInText(fileCaption(lineBody(line)));
        if (caption) jobs.push({ id: line.id, text: caption });
      }
    }
    for (const job of jobs) {
      const source = detectSourceLang(job.text);
      if (!source || source === targetLang) continue;
      if (gloss[job.id]?.target === targetLang) continue;
      const key = `${job.id}:${source}:${targetLang}`;
      if (translateSeen.current.has(key)) continue;
      translateSeen.current.add(key);
      translateQueue.current = translateQueue.current.then(async () => {
        const from = nllbCode(source);
        const to = nllbCode(targetLang);
        if (!from || !to || from === to) return;
        setGlossBusy(job.id);
        try {
          const translated = await translateRoomText(job.text, from, to, () => {});
          if (translated.trim()) setGloss((current) => ({ ...current, [job.id]: { text: translated, target: targetLang, source } }));
        } finally {
          setGlossBusy("");
        }
      }).catch(() => undefined);
    }
  }, [autoTranslate, cardIds, openId, lines, targetLang, privacy.filter, discussions]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    const node = threadCamRef.current;
    if (!node || !threadLens) return;
    node.srcObject = threadLens;
    void node.play().catch(() => undefined);
  }, [threadLens]);

  useEffect(() => {
    const node = postCamRef.current;
    if (!node || !postLens) return;
    node.srcObject = postLens;
    void node.play().catch(() => undefined);
  }, [postLens]);

  useEffect(() => {
    if (!composerOpen) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (composeRef.current?.contains(target)) return;
      if (target.closest(".gc-modal, .gc-report, .gc-settings-sheet, .gc-settings-launch")) return;
      closeComposer();
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [composerOpen]);

  useEffect(() => () => {
    threadStopRef.current?.();
    threadLensRef.current?.getTracks().forEach((track) => track.stop());
    postLensRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    const stamp = Date.now();
    setActiveSince((current) => {
      const next: Record<string, number> = {};
      for (const person of activePeers) next[person.id] = current[person.id] || stamp;
      return next;
    });
    setNow(stamp);
  }, [ready, people, selfName]);

  function updatePrivacy(next: GlobalPrivacy) {
    setPrivacy(savePrivacy(next));
  }

  function lineBody(line: Line) {
    return readPostStyle(readNsfw(line.text).text).text;
  }

  function isRootPost(line: Line, item: Discussion) {
    if (line.id === item.id) return true;
    if (line.quote?.id !== item.id) return false;
    const text = lineBody(line);
    const caption = fileCaption(text);
    return text === item.title || text.startsWith(`${item.title} — `) || caption === item.title || caption.startsWith(`${item.title} — `);
  }

  function threadLines(item: Discussion) {
    const ids = new Set<string>([item.id]);
    for (const line of lines) {
      if (!blocks.includes(line.peerId) && isRootPost(line, item)) ids.add(line.id);
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const line of lines) {
        if (blocks.includes(line.peerId) || ids.has(line.id) || !line.quote?.id) continue;
        if (ids.has(line.quote.id) && !isRootPost(line, item)) {
          ids.add(line.id);
          grew = true;
        }
      }
    }
    return lines.filter((line) => ids.has(line.id));
  }

  function inDiscussion(line: Line, item: Discussion) {
    if (blocks.includes(line.peerId)) return false;
    return threadLines(item).some((entry) => entry.id === line.id);
  }

  function postIdFor(line: Line) {
    const hit = discussions.find((item) => item.id === line.id || threadLines(item).some((entry) => entry.id === line.id));
    return hit?.id || line.quote?.id || line.id;
  }

  const tagPeople = useMemo(() => {
    const names = new Set<string>();
    for (const person of people) if (person.name) names.add(person.name);
    for (const line of lines) if (line.name && !line.self) names.add(line.name);
    for (const item of discussions) if (item.author) names.add(item.author);
    if (selfName) names.delete(selfName);
    if (selfHandle) names.delete(selfHandle);
    return [...names].sort((left, right) => left.localeCompare(right));
  }, [people, lines, discussions, selfName, selfHandle]);

  function tagChoices(value: string) {
    const query = mentionQuery(value);
    if (query == null) return [];
    const needle = query.toLowerCase();
    return tagPeople.filter((name) => name.toLowerCase().includes(needle)).slice(0, 6);
  }

  function pickMention(field: "title" | "draft" | "thread", name: string) {
    if (field === "title") setTitle((value) => insertMention(value, name));
    if (field === "draft") setDraft((value) => insertMention(value, name));
    if (field === "thread") setThreadDraft((value) => insertMention(value, name));
  }

  function mentionMenu(field: "title" | "draft" | "thread", value: string) {
    const choices = tagChoices(value);
    if (!choices.length) return null;
    return (
      <div className="gc-tag-pick" role="listbox" aria-label="Tag a person">
        {choices.map((name) => (
          <button key={name} type="button" role="option" onClick={() => pickMention(field, name)}>@{name}</button>
        ))}
      </div>
    );
  }

  useEffect(() => {
    const mine = [selfHandle, selfName].filter(Boolean);
    const seen = new Set(loadTagSeen());
    if (!tagSeeded.current) {
      if (!lines.length) return;
      for (const line of lines) seen.add(line.id);
      saveTagSeen([...seen]);
      tagSeeded.current = true;
      return;
    }
    const fresh: TagNotice[] = [];
    for (const line of lines) {
      if (seen.has(line.id)) continue;
      seen.add(line.id);
      if (line.self || blocks.includes(line.peerId) || !mentionsPerson(lineBody(line), mine)) continue;
      fresh.push({
        id: line.id,
        from: line.name || "Someone",
        text: fileCaption(lineBody(line)).slice(0, 180) || "Tagged you",
        at: line.at,
        postId: postIdFor(line),
        seen: false,
      });
    }
    saveTagSeen([...seen]);
    if (!fresh.length) return;
    setTagNotices((current) => saveTagNotices([...fresh, ...current.filter((item) => !fresh.some((notice) => notice.id === item.id))]));
    const latest = fresh[0];
    setTagFlash(`${latest.from} tagged you`);
    window.clearTimeout(tagFlashTimer.current);
    tagFlashTimer.current = window.setTimeout(() => setTagFlash(""), 4200);
    if (postNotify && typeof Notification !== "undefined" && Notification.permission === "granted") {
      const note = new Notification("Tagged", { body: `${latest.from}: ${latest.text}`.slice(0, 180), tag: `smooth-orion-tag-${latest.id}` });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    }
  }, [lines, discussions, blocks, selfHandle, selfName, postNotify]);

  useEffect(() => {
    if (!openId) {
      replyTail.current = "";
      return;
    }
    const item = discussions.find((entry) => entry.id === openId);
    if (!item) return;
    const thread = threadLines(item).filter((line) => isReply(line, item) && !hiddenIds.includes(line.id));
    const tail = `${focusReplyId || item.id}:${thread.map((line) => line.id).join(",")}`;
    const grew = tail !== replyTail.current && thread.length > 0;
    const opened = replyTail.current === "";
    replyTail.current = tail || "open";
    if (!grew && !opened) return;
    const newest = [...thread].sort((a, b) => b.at - a.at)[0];
    window.requestAnimationFrame(() => {
      const node = threadScrollRef.current;
      if (!node) return;
      const target = newest ? node.querySelector(`[data-reply="${newest.id}"]`) : null;
      if (target instanceof HTMLElement) target.scrollIntoView({ block: "nearest" });
      else node.scrollTop = 0;
    });
  }, [openId, focusReplyId, lines, discussions, hiddenIds]);

  function isReply(line: Line, item: Discussion) {
    return inDiscussion(line, item) && !isRootPost(line, item);
  }

  function replyTarget(line: Line, item: Discussion) {
    const parent = line.quote?.id ? lines.find((entry) => entry.id === line.quote?.id) : undefined;
    if (parent && parent.id !== item.id && !isRootPost(parent, item)) {
      return parent.self ? (selfName || "You") : parent.name;
    }
    const quoted = (line.quote?.name || "").trim();
    if (quoted && quoted !== "Discussion" && quoted !== "NSFW") return quoted;
    return stripTrackingInText(item.title);
  }

  function replyDepth(line: Line, item: Discussion) {
    let depth = 0;
    let current: Line | undefined = line;
    const seen = new Set<string>();
    while (current?.quote?.id && !seen.has(current.id)) {
      seen.add(current.id);
      if (current.quote.id === item.id || lines.some((entry) => entry.id === current?.quote?.id && isRootPost(entry, item))) break;
      const parent = lines.find((entry) => entry.id === current?.quote?.id);
      if (!parent) break;
      depth += 1;
      current = parent;
    }
    return depth;
  }

  function replyParentId(line: Line, item: Discussion) {
    const quoteId = line.quote?.id;
    if (!quoteId || quoteId === item.id) return item.id;
    const parent = lines.find((entry) => entry.id === quoteId);
    if (!parent || isRootPost(parent, item)) return item.id;
    return quoteId;
  }

  function childReplies(item: Discussion, parentId: string) {
    return threadLines(item)
      .filter((line) => isReply(line, item) && !hiddenIds.includes(line.id) && replyParentId(line, item) === parentId)
      .sort((a, b) => b.at - a.at);
  }

  function replyChain(line: Line, item: Discussion) {
    const chain: Line[] = [];
    let current: Line | undefined = line;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      chain.unshift(current);
      const parentId = replyParentId(current, item);
      if (parentId === item.id) break;
      current = lines.find((entry) => entry.id === parentId);
    }
    return chain;
  }

  function replyName(line: Line) {
    return line.self ? (selfName || "You") : line.name;
  }

  function lineIsNsfw(text: string) {
    const packed = readNsfw(text);
    return packed.marked || adultContent(packed.text);
  }

  function clearHeld() {
    setHeld((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  function clearThreadHeld() {
    setThreadHeld((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  function closeThreadCam() {
    threadStopRef.current?.();
    threadStopRef.current = null;
    threadLensRef.current?.getTracks().forEach((track) => track.stop());
    threadLensRef.current = null;
    setThreadLens(null);
    setThreadRecording(false);
  }

  function closePostCam() {
    postLensRef.current?.getTracks().forEach((track) => track.stop());
    postLensRef.current = null;
    setPostLens(null);
  }

  function closeComposer() {
    closePostCam();
    setComposerOpen(false);
    setEmojiOpen(false);
    setReplyTo(null);
    setReplyLine(null);
    setNsfwMark(false);
    clearHeld();
  }

  function uploadBlockReason() {
    if (deviceOffline()) return OFFLINE_FILE_WARN;
    if (!ready) return DISCONNECTED_FILE_WARN;
    return "";
  }

  function warnUploadBlocked() {
    const reason = uploadBlockReason();
    if (!reason) return false;
    setFlashNote(reason);
    setOfflineFlash(true);
    window.clearTimeout(offlineTimer.current);
    offlineTimer.current = window.setTimeout(() => {
      setOfflineFlash(false);
      setFlashNote("");
    }, 2200);
    if (!ready && !deviceOffline()) setNeedLink(true);
    return true;
  }

  async function holdThreadFile(file: File) {
    if (warnUploadBlocked()) return;
    const name = file.name || "";
    const image = file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/gif" || /\.(png|jpe?g|gif)$/i.test(name);
    const video = file.type === "video/mp4" || file.type === "video/webm" || /\.(mp4|webm)$/i.test(name);
    if (!image && !video) {
      setHoldFault("Global Chat takes a PNG, JPEG, GIF, MP4, or WebM.");
      return;
    }
    let bytes = new Uint8Array(await file.arrayBuffer());
    const incoming = inspectRoomFile(bytes, image ? "photo" : "file");
    if (!incoming.ok) {
      setHoldFault("Corrupt file rejected.");
      return;
    }
    bytes = stripMediaMetadata(bytes, incoming.mime);
    const check = inspectRoomFile(bytes, image ? "photo" : "file");
    if (!check.ok || !(await filePlays(bytes, check.mime))) {
      setHoldFault("Corrupt file rejected.");
      return;
    }
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const cleaned = new File([body], name || (image ? "photo.jpg" : "clip.mp4"), { type: check.mime });
    const url = URL.createObjectURL(cleaned);
    setHoldFault("");
    setThreadHeld((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return { file: cleaned, url, mime: check.mime };
    });
    closeThreadCam();
  }

  async function openThreadCamera(mode: "photo" | "video") {
    if (!navigator.mediaDevices?.getUserMedia) {
      setHoldFault("The camera is not available.");
      return;
    }
    closeThreadCam();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: mode === "video",
        video: { facingMode: "environment" },
      });
      threadLensRef.current = stream;
      setThreadLens(stream);
      setThreadLensMode(mode);
      setHoldFault("");
    } catch {
      if (mode === "video") {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: "environment" },
          });
          threadLensRef.current = stream;
          setThreadLens(stream);
          setThreadLensMode(mode);
          setHoldFault("");
          return;
        } catch {
          setHoldFault("The camera is not available.");
          return;
        }
      }
      setHoldFault("The camera is not available.");
    }
  }

  async function snapThreadPhoto() {
    const node = threadCamRef.current;
    if (!node) return;
    const width = node.videoWidth || 640;
    const height = node.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const context = canvas.getContext("2d");
    if (!context) {
      setHoldFault("The camera is not available.");
      return;
    }
    context.drawImage(node, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/jpeg", 0.9));
    if (!blob) {
      setHoldFault("The camera is not available.");
      return;
    }
    await holdThreadFile(new File([blob], "photo.jpg", { type: "image/jpeg" }));
  }

  function recordThreadVideo() {
    const stream = threadLensRef.current;
    if (!stream || threadStopRef.current) return;
    const choices = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    const mime = typeof MediaRecorder !== "undefined" ? choices.find((item) => MediaRecorder.isTypeSupported(item)) || "" : "";
    if (!mime) {
      setHoldFault("Video recording is not available on this device.");
      return;
    }
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime });
    } catch {
      setHoldFault("Video recording is not available on this device.");
      return;
    }
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) parts.push(event.data);
    };
    recorder.onstop = () => {
      const type = mime.split(";")[0];
      const blob = new Blob(parts, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      void holdThreadFile(new File([blob], `clip.${ext}`, { type }));
    };
    recorder.start();
    setThreadRecording(true);
    threadStopRef.current = () => {
      threadStopRef.current = null;
      setThreadRecording(false);
      if (recorder.state !== "inactive") recorder.stop();
    };
  }

  async function holdFile(file: File) {
    if (warnUploadBlocked()) return;
    const name = file.name || "";
    const image = file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/gif" || /\.(png|jpe?g|gif)$/i.test(name);
    const video = file.type === "video/mp4" || file.type === "video/webm" || /\.(mp4|webm)$/i.test(name);
    if (!image && !video) {
      setHoldFault("Global Chat takes a PNG, JPEG, GIF, MP4, or WebM.");
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = inspectRoomFile(bytes, image ? "photo" : "file");
    if (!check.ok || !(await filePlays(bytes, check.mime))) {
      setHoldFault("Corrupt file rejected.");
      return;
    }
    setHoldFault("");
    const url = URL.createObjectURL(file);
    setHeld((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return { file, url, mime: check.mime };
    });
    setComposerOpen(true);
    closePostCam();
  }

  async function openPostCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setHoldFault("The camera is not available.");
      return;
    }
    closePostCam();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment" } });
      postLensRef.current = stream;
      setPostLens(stream);
      setComposerOpen(true);
      setHoldFault("");
    } catch {
      setHoldFault("The camera is not available.");
    }
  }

  async function snapPostPhoto() {
    const node = postCamRef.current;
    if (!node) return;
    const width = node.videoWidth || 640;
    const height = node.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const context = canvas.getContext("2d");
    if (!context) {
      setHoldFault("The camera is not available.");
      return;
    }
    context.drawImage(node, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/jpeg", 0.9));
    if (!blob) {
      setHoldFault("The camera is not available.");
      return;
    }
    await holdFile(new File([blob], "photo.jpg", { type: "image/jpeg" }));
  }

  function shownBody(item: Discussion) {
    const stream = readStationToken(item.body) || readStationToken(item.title);
    if (stream) {
      const caption = stripTrackingInText(stationCaption(item.body || item.title));
      if (!caption || caption === item.title) return "";
      if (caption.startsWith(`${item.title} — `)) return caption.slice(item.title.length + 3);
      return caption;
    }
    const attached = readFileToken(item.body) || readFileToken(item.title);
    if (!attached) return stripTrackingInText(item.body);
    const caption = stripTrackingInText(fileCaption(item.body || item.title));
    if (caption.startsWith(`${item.title} — `)) return caption.slice(item.title.length + 3);
    return caption && caption !== item.title ? caption : "";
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

  function openConversation(item: Discussion, line?: Line | null) {
    if (privacy.filter && postIsNsfw(item)) return;
    setMenu(null);
    setOpenId(item.id);
    setShowInfo(true);
    setReplyTo(item);
    if (line && isReply(line, item)) {
      setFocusReplyId(line.id);
      setReplyLine(line);
    } else {
      setFocusReplyId(null);
      setReplyLine(null);
    }
  }

  function openReply(item: Discussion, line?: Line) {
    openConversation(item, line || null);
    window.setTimeout(() => threadReplyRef.current?.focus(), 0);
  }

  function closeThread() {
    setOpenId(null);
    setFocusReplyId(null);
    setShowInfo(false);
    setReplyTo(null);
    setReplyLine(null);
    clearThreadHeld();
    closeThreadCam();
  }

  function backConversation(item: Discussion) {
    if (!focusReplyId) {
      closeThread();
      return;
    }
    const focus = lines.find((entry) => entry.id === focusReplyId);
    if (!focus) {
      setFocusReplyId(null);
      setReplyLine(null);
      return;
    }
    const parentId = replyParentId(focus, item);
    if (parentId === item.id) {
      setFocusReplyId(null);
      setReplyLine(null);
      return;
    }
    const parent = lines.find((entry) => entry.id === parentId) || null;
    setFocusReplyId(parent?.id || null);
    setReplyLine(parent);
  }

  async function publishThreadReply() {
    const item = discussions.find((entry) => entry.id === openId) || replyTo;
    if (!item || sending || !ack) return;
    if (threadHeld && warnUploadBlocked()) return;
    if (!ready) {
      setNeedLink(true);
      return;
    }
    if (privacy.filter && postIsNsfw(item)) return;
    const text = stripTrackingInText(threadDraft.replace(/\s+/g, " ").trim());
    if (!text && !threadHeld) return;
    const adult = adultContent(text);
    const stamp = adult ? "[NSFW] " : "";
    const quote = replyLine
      ? { id: replyLine.id, name: replyLine.self ? selfName || "You" : replyLine.name, text: (fileCaption(lineBody(replyLine)) || "Reply").slice(0, 80) }
      : { id: item.id, name: adult ? "NSFW" : "Discussion", text: item.title.slice(0, 80) };
    setSending(true);
    const sent = threadHeld
      ? await onFile(threadHeld.file, `${stamp}${text}`.trim(), item.topic, quote)
      : await onSend(`${stamp}${text}`, item.topic, quote);
    setSending(false);
    if (!sent) return;
    setThreadDraft("");
    clearThreadHeld();
    setReplyLine(focusReplyId ? lines.find((entry) => entry.id === focusReplyId) || replyLine : null);
    setReplyTo(item);
    setTopics(loadTopics());
    window.setTimeout(() => threadReplyRef.current?.focus(), 0);
  }

  async function publish() {
    if (sending || !ack) return;
    if (held && warnUploadBlocked()) return;
    if (!ready) {
      setNeedLink(true);
      return;
    }
    const text = stripTrackingInText(draft.replace(/\s+/g, " ").trim());
    const heading = stripTrackingInText((title || text).replace(/\s+/g, " ").trim()).slice(0, 120);
    const body = title.trim() ? text : "";
    const adult = nsfwMark || adultContent(`${heading} ${body}`);
    const stamp = adult ? "[NSFW] " : "";
    if (!heading && !held) return;
    const id = crypto.randomUUID();
    const message = packPostStyle(body ? `${heading} — ${body}` : heading, { italic: postItalic, font: postFont });
    setSending(true);
    const sent = held
      ? await onFile(held.file, message ? `${stamp}${message}` : stamp.trim(), composeTopic, null)
      : await onSend(`${stamp}${message}`, composeTopic, { id, name: adult ? "NSFW" : "Discussion", text: heading });
    setSending(false);
    if (!sent) return;
    if (!held) setDiscussions(addDiscussion({ id, topic: composeTopic, title: heading, body, nsfw: adult, author: selfName || "You", italic: postItalic, font: postFont }));
    setDraft("");
    setTitle("");
    setNsfwMark(false);
    setPostItalic(false);
    setPostFont("sans");
    clearHeld();
    setTopics(loadTopics());
    setComposerOpen(false);
    setEmojiOpen(false);
  }

  function ownPost(item: Discussion) {
    if (lines.some((line) => line.self && (line.id === item.id || line.quote?.id === item.id))) return true;
    return loadBoard().some((post) => post.self && (post.id === item.id || post.reply === item.id));
  }

  function personFor(name: string, peerId?: string) {
    const clean = name.replace(/\s+/g, " ").trim();
    const listed = people.find((person) => person.name === clean || person.name.toLowerCase() === clean.toLowerCase());
    if (listed) return listed;
    if (peerId && peerId !== "self" && peerId !== "kept") return { id: peerId, name: clean };
    return { id: "", name: clean };
  }

  function openPerson(name: string, peerId?: string) {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean || clean === "You" || clean === selfName || clean === selfHandle) return;
    setPersonAsk(personFor(clean, peerId));
  }

  function personButton(name: string, peerId?: string) {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean || clean === "You" || clean === selfName || clean === selfHandle) return <strong>{clean || "You"}</strong>;
    return <button type="button" className="gc-person" onClick={(event) => { event.stopPropagation(); openPerson(clean, peerId); }}>{clean}</button>;
  }

  function renderReply(line: Line, item: Discussion, hiddenThread: boolean, focused = false) {
    const attached = readFileToken(lineBody(line));
    const caption = stripTrackingInText(fileCaption(lineBody(line)));
    const blocked = hiddenThread || (privacy.filter && lineIsNsfw(line.text));
    const links = blocked ? [] : publicLinks(lineBody(line));
    const plain = !blocked && !attached && links.length === 0;
    const compact = !blocked && links.length === 0;
    const kids = childReplies(item, line.id).length;
    return (
      <div
        key={line.id}
        className="gc-reply"
        data-reply={line.id}
        data-plain={plain ? "true" : "false"}
        data-focus={focused ? "true" : "false"}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button, a, video, audio, input, .gc-reacts")) return;
          openConversation(item, line);
        }}
      >
        {compact ? (
          <div className="gc-reply-head">
            <p className="gc-reply-meta">{personButton(replyName(line), line.peerId)} <span className="gc-reply-to">replied to <strong>{replyTarget(line, item)}</strong></span> · {postedWhen(line.at)} {lineIsNsfw(line.text) || postIsNsfw(item) ? <span className="gc-nsfw">NSFW</span> : null} <button type="button" title="Reply" aria-label="Reply" onClick={() => openReply(item, line)}><Reply size={12} /></button></p>
            {plain ? reactionBar(line.id) : null}
          </div>
        ) : (
          <p className="gc-reply-meta">{personButton(replyName(line), line.peerId)} <span className="gc-reply-to">replied to <strong>{replyTarget(line, item)}</strong></span> · {postedWhen(line.at)} {lineIsNsfw(line.text) || postIsNsfw(item) ? <span className="gc-nsfw">NSFW</span> : null} <button type="button" title="Reply" aria-label="Reply" disabled={blocked} onClick={() => { if (!blocked) openReply(item, line); }}><Reply size={12} /></button></p>
        )}
        {blocked ? <p>Hidden on this device. The content filter blocks NSFW posts.</p> : (
          <>
            {caption ? <p className="gc-reply-text"><MentionText text={caption} /></p> : attached ? null : <p className="gc-reply-text">Reply</p>}
            {autoTranslate && gloss[line.id]?.target === targetLang ? <p className="gc-gloss"><span>{translateLabel(gloss[line.id].source)} to {translateLabel(gloss[line.id].target)}</span>{gloss[line.id].text}</p> : null}
            {glossBusy === line.id ? <p className="gc-gloss">Translating on this device…</p> : null}
            {attached ? <ChatMedia item={attached} media={media} onNeed={onNeedMedia} /> : null}
            {links.map((link) => (
              <button key={link.href} type="button" className="gc-link" onClick={() => { setLinkAsk(link); setLinkScan(scanLink(link.href)); }}>Open {link.domain}</button>
            ))}
          </>
        )}
        {plain ? null : reactionBar(line.id)}
        {kids ? <p className="gc-reply-count">{kids} {kids === 1 ? "reply" : "replies"}</p> : null}
      </div>
    );
  }

  function renderReplyBranch(item: Discussion, parentId: string, hiddenThread: boolean) {
    const kids = childReplies(item, parentId);
    if (!kids.length) return null;
    return (
      <div className="gc-branch-kids">
        {kids.map((line) => (
          <div key={line.id} className="gc-branch">
            {renderReply(line, item, hiddenThread)}
            {renderReplyBranch(item, line.id, hiddenThread)}
          </div>
        ))}
      </div>
    );
  }

  function postAuthor(item: Discussion) {
    if (item.author) return item.author;
    const root = lines.find((line) => isRootPost(line, item) || line.id === item.id);
    if (root) return root.self ? (selfName || "You") : root.name;
    const titled = lines.find((line) => {
      const text = lineBody(line);
      return text === item.title || text.startsWith(`${item.title} — `) || text.includes(item.title);
    });
    if (titled) return titled.self ? (selfName || "You") : titled.name;
    const board = loadBoard().find((post) => post.id === item.id || post.text === item.title || post.text.startsWith(`${item.title} — `));
    if (board?.name) return board.self ? (selfName || board.name) : board.name;
    if (ownPost(item)) return selfName || "You";
    return "";
  }

  function attachedId(item: Discussion) {
    return readFileToken(item.body)?.id || readFileToken(item.title)?.id || "";
  }

  function archiveDiscussion(item: Discussion) {
    setHiddenIds(archivePost(item.id, threadLines(item).map((line) => line.id)));
    if (openId === item.id) {
      setOpenId(null);
      setShowInfo(false);
    }
  }

  function deletePost(item: Discussion) {
    setMenu(null);
    if (ownPost(item)) {
      setOwnDelete(item);
      setOwnDeletes([item]);
      return;
    }
    archiveDiscussion(item);
  }

  function deleteChosen(items: Discussion[]) {
    if (!items.length) return;
    const mine = items.filter((item) => ownPost(item));
    const others = items.filter((item) => !ownPost(item));
    for (const item of others) archivePost(item.id, threadLines(item).map((line) => line.id));
    setHiddenIds(loadHidden());
    if (openId && items.some((item) => item.id === openId) && !mine.some((item) => item.id === openId)) {
      setOpenId(null);
      setShowInfo(false);
    }
    setPicked([]);
    if (mine.length) {
      setOwnDelete(mine[0]);
      setOwnDeletes(mine);
      return;
    }
    setSelecting(false);
  }

  function confirmOwnDelete() {
    const items = ownDeletes.length ? ownDeletes : ownDelete ? [ownDelete] : [];
    if (!items.length) return;
    for (const item of items) {
      archivePost(item.id, threadLines(item).map((line) => line.id));
      if (openId === item.id) {
        setOpenId(null);
        setShowInfo(false);
      }
    }
    setHiddenIds(loadHidden());
    setOwnDelete(null);
    setOwnDeletes([]);
    setPicked([]);
    setSelecting(false);
  }

  function eraseForever(item: Discussion) {
    const thread = new Set(loadBin()[item.id] || [item.id]);
    const files = discussions.filter((entry) => thread.has(entry.id)).map(attachedId).filter(Boolean);
    const fileId = attachedId(item);
    if (ownPost(item)) {
      markGone(item.id);
      dropArchived(item.id);
      onDeleteOwn?.(item.id, fileId || undefined);
      setGoneIds(loadGone());
      setRestoreNote("That post is gone from the public peer network.");
    } else {
      setRestoreNote("That item was permanently deleted from this device.");
    }
    for (const id of files) void dropCopy(id);
    setDiscussions(forgetDiscussion(item.id));
    setHiddenIds(loadHidden());
    setForeverAsk(null);
    void recycleBinBytes().then(setBinBytes);
  }

  function activeFor(since: number) {
    const elapsed = Math.max(0, now - since);
    if (elapsed < 60_000) return "under 1 min";
    const mins = Math.floor(elapsed / 60_000);
    if (mins < 60) return `${mins} min`;
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    if (hours < 24) return rem ? `${hours} hr ${rem} min` : `${hours} hr`;
    const days = Math.floor(hours / 24);
    return `${days} ${days === 1 ? "day" : "days"}`;
  }

  function restorePost(id: string) {
    if (goneIds.includes(id) || loadGone().includes(id)) {
      setRestoreNote("The original poster deleted this post. It stays inaccessible to the public peer network.");
      return;
    }
    setHiddenIds(restoreArchived(id));
    setRestoreNote("Post and thread restored from the recycle bin.");
  }

  function requestSend() {
    if (!ack || sending) return;
    if (!ready) {
      setNeedLink(true);
      return;
    }
    if (!title.trim() && !draft.trim() && !held) return;
    void publish();
  }

  return (
    <section
      className="gc"
      aria-label="Global chat"
      data-nav="open"
      data-info={showInfo ? "open" : "closed"}
      data-compact={feedMoved || openId ? "yes" : "no"}
      data-link={ready ? "connected" : connected ? "connecting" : "disconnected"}
      style={{ "--gc-nav": !flowNav ? "0px" : `${navWidth}px`, "--gc-info": !flowInfo || !showInfo ? "0px" : `${infoWidth}px` } as CSSProperties}
    >
      <header className="gc-banner">
        <span className="gc-globe" aria-hidden="true"><Globe size={22} strokeWidth={1.75} /></span>
        <div>
          <h1>Global Chat <em>PUBLIC</em></h1>
          <p>A decentralized, public space to discuss, share, and connect with the Smooth Orion community.</p>
        </div>
        <div className="gc-linkbox">
          <span className="gc-linkstate" role="status" title={ready ? "Connected" : connected ? "Connecting" : "Disconnected"} aria-label={ready ? "Connected" : connected ? "Connecting" : "Disconnected"}><RadioTower size={26} strokeWidth={1.75} /></span>
          <button type="button" className="gc-connect" data-on={connected ? "yes" : "no"} title={connected ? "Disconnect" : "Connect"} aria-label={connected ? "Disconnect" : "Connect"} onClick={connected ? onDisconnect : onConnect}><Power size={20} strokeWidth={1.75} /></button>
        </div>
        <button type="button" className="gc-direct" title="Direct messages" aria-label="Direct messages" onClick={onOpenDirect}><MessageSquare size={20} strokeWidth={1.75} /></button>
      </header>
      <PeerDial dial={dial} />
      {incoming ? (
        <div className="gc-incoming" role="status" aria-live="polite">
          <span>{incoming.text}</span>
          <button type="button" data-tone="safe" onClick={incoming.onAccept}>{incoming.action}</button>
          <button type="button" data-tone="quiet" onClick={incoming.onDismiss}>Close</button>
        </div>
      ) : null}
      {ack ? <div className="gc-offline-slot"><OfflineNotice ready={ready} onConnect={onConnect} /></div> : null}
      <div className="gc-shell">
        {flowNav ? <div className="pane-resize" style={{ left: navWidth }} role="separator" aria-orientation="vertical" aria-label="Resize Global Chat menu" aria-valuemin={240} aria-valuemax={480} aria-valuenow={navWidth} tabIndex={0} onPointerDown={resizeNav} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(480, Math.max(240, navWidth + (event.key === "ArrowRight" ? 24 : -24))); setNavWidth(next); keepPane("smooth-orion-gc-nav", next); }} /> : null}
        {showInfo && flowInfo ? <div className="pane-resize" style={{ right: infoWidth }} role="separator" aria-orientation="vertical" aria-label="Resize Global Chat info" aria-valuemin={320} aria-valuemax={460} aria-valuenow={infoWidth} tabIndex={0} onPointerDown={resizeInfo} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(460, Math.max(320, infoWidth + (event.key === "ArrowLeft" ? 24 : -24))); setInfoWidth(next); keepPane("smooth-orion-gc-info", next); }} /> : null}
        <nav className="gc-rail" aria-label="Global chat sections">
          {NAV.map((item) => (
            <Fragment key={item.id}>
              <button type="button" data-active={side === item.id} aria-expanded={item.id === "following" ? followingOpen : undefined} onClick={() => {
                if (item.id === "following") {
                  if (followingOpen) {
                    setFollowingOpen(false);
                    return;
                  }
                  setFollowingOpen(true);
                  setSide("following");
                  setFeed("following");
                  return;
                }
                setFollowingOpen(false);
                setSide(item.id);
                if (item.id === "trending") setFeed("trending");
                else setFeed("all");
              }}>
                <item.icon size={16} strokeWidth={1.75} /> {item.label}
                {item.id === "following" ? (followingOpen ? <ChevronDown size={16} strokeWidth={1.75} /> : <ChevronRight size={16} strokeWidth={1.75} />) : null}
              </button>
              {item.id === "following" && followingOpen ? (
                <div className="gc-following-lists">
                  <article className="gc-live gc-follow-list" aria-label="People you follow">
                    <h2><Users size={16} strokeWidth={1.75} /> Followed people</h2>
                    <ul>
                      {followedPeople.map((name) => (
                        <li key={name}>
                          <button type="button" className="gc-person" onClick={() => openPerson(name)}>{name}</button>
                          <button type="button" className="gc-unfollow" onClick={() => setFollowedPeople(toggleFollowPerson(name))}>Unfollow</button>
                        </li>
                      ))}
                      {followedPeople.length === 0 ? <li>None yet</li> : null}
                    </ul>
                  </article>
                  <article className="gc-live gc-follow-list" aria-label="Topics you follow">
                    <h2><Sparkles size={16} strokeWidth={1.75} /> Followed topics</h2>
                    <ul>
                      {followedTopics.map((id) => {
                        const Icon = TOPIC_ICON[id];
                        return (
                          <li key={id}>
                            <button type="button" onClick={() => { setFollowingOpen(false); setSide("topics"); setTopic(id); setFeed("all"); }}><Icon size={14} strokeWidth={1.75} /> {TOPIC_LABEL[id]}</button>
                            <button type="button" className="gc-unfollow" onClick={() => setFollowedTopics(toggleFollow(id))}>Unfollow</button>
                          </li>
                        );
                      })}
                      {followedTopics.length === 0 ? <li>None yet</li> : null}
                    </ul>
                  </article>
                </div>
              ) : null}
            </Fragment>
          ))}
          <button type="button" className="gc-new" onClick={() => { setReplyTo(null); setOpenId(null); setFocusReplyId(null); setShowInfo(false); setSide("explore"); setComposerOpen(true); }}><Plus size={16} strokeWidth={1.75} /> New Discussion</button>
          <article className="gc-live">
            <h2><Activity size={16} strokeWidth={1.75} /> Active Now</h2>
            <p>Peers who are online, and how long each has been active.</p>
            <ul>
              {activePeers.map((person) => (
                <li key={person.id}>
                  <i />
                  {person.id === "self" ? <span>{person.name} · You</span> : <button type="button" className="gc-person" onClick={() => openPerson(person.name, person.id)}>{person.name}</button>}
                  <b>{activeFor(activeSince[person.id] || now)}</b>
                </li>
              ))}
              {activePeers.length === 0 ? <li>No active peers on this device.</li> : null}
            </ul>
          </article>
        </nav>
        <div className="gc-feed">
          <div className="gc-tools">
            {searchOpen ? (
              <label className="gc-search" data-open="true">
                <Search size={16} strokeWidth={1.75} />
                <input ref={searchRef} value={query} placeholder="Search" aria-label="Search global chat" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setQuery(""); setSearchOpen(false); } }} />
                <button type="button" aria-label="Close search" title="Close search" onClick={() => { setQuery(""); setSearchOpen(false); }}><X size={14} /></button>
              </label>
            ) : (
              <button type="button" aria-label="Search global chat" title="Search" onClick={() => { setSearchOpen(true); window.setTimeout(() => searchRef.current?.focus(), 0); }}><Search size={16} /></button>
            )}
            <button type="button" aria-pressed={selecting} aria-label="Select" title="Select" onClick={() => { setSelecting((on) => !on); if (selecting) setPicked([]); }}>{selecting ? <CheckSquare size={16} /> : <Square size={16} />}</button>
            <button type="button" aria-label="Select all" title="Select all" onClick={() => { setSelecting(true); setPicked(cards.map((item) => item.id)); }}><ListChecks size={16} /></button>
            <button type="button" aria-label="Delete all" title="Delete all" onClick={() => deleteChosen(picked.length ? cards.filter((item) => picked.includes(item.id)) : cards)}><Trash2 size={16} /></button>
            <button type="button" className="gc-deleted-launch" aria-pressed={deletedOpen} aria-label={deletedOpen ? "Close recycle bin" : "Recycle bin"} title={deletedOpen ? "Close recycle bin" : "Recycle bin"} onClick={() => setDeletedOpen((open) => !open)}><Recycle size={16} /></button>
            <button type="button" aria-label="Notices" title="Notices on this device" onClick={() => { setNotices((open) => !open); setTagNotices((current) => saveTagNotices(current.map((item) => ({ ...item, seen: true })))); }}><Bell size={16} />{loadReports().length > 0 || tagNotices.some((item) => !item.seen) ? <i className="gc-dot" /> : null}</button>
            <button
              type="button"
              className="gc-notify"
              aria-pressed={postNotify}
              aria-label={postNotify ? "Turn post notifications off" : "Turn post notifications on"}
              title={postNotify ? "Turn post notifications off" : "Turn post notifications on"}
              onClick={() => {
                if (postNotify) {
                  setPostNotify(savePostNotify(false));
                  return;
                }
                if (typeof Notification === "undefined") return;
                void Notification.requestPermission().then((result) => {
                  setPostNotify(savePostNotify(result === "granted"));
                });
              }}
            >
              {postNotify ? <Bell size={16} /> : <BellOff size={16} />}
            </button>
            <button type="button" className="gc-pane" aria-pressed={showInfo} aria-label={showInfo ? "Hide info" : "Show info"} title={showInfo ? "Hide info" : "Show info"} onClick={() => setShowInfo((open) => !open)}>{showInfo ? <PanelRightClose size={16} /> : <PanelRight size={16} />}</button>
          </div>
          {notices ? (
            <div className="gc-notices">
              {tagNotices.length ? tagNotices.map((item) => (
                <button key={item.id} type="button" className="gc-tag-notice" onClick={() => { setOpenId(item.postId); setFocusReplyId(null); setShowInfo(true); setNotices(false); }}>
                  <strong>{item.from} tagged you</strong>
                  <span><MentionText text={item.text} /></span>
                </button>
              )) : <p className="gc-note">No tagged notices yet.</p>}
              <p className="gc-note">Notices stay on this device. Stored reports: {loadReports().length}. You are {identity === "Guest" ? "a guest" : "using a permanent identity"}{selfName ? ` as ${selfName}` : ""}. {peers} peer connection{peers === 1 ? "" : "s"} from this device. Search covers this device only.</p>
            </div>
          ) : null}
          <div className="gc-tabs" role="tablist">
            {FEEDS.map((item) => (
              <button key={item.id} type="button" role="tab" data-active={side !== "following" && feed === item.id} onClick={() => { setFeed(item.id); if (side === "following") { setFollowingOpen(false); setSide(item.id === "trending" ? "trending" : "explore"); } }}>{item.label}</button>
            ))}
          </div>
          {side === "topics" ? (
            <div className="gc-topics" role="group" aria-label="Topic">
              {TOPICS.map((id) => {
                const Icon = TOPIC_ICON[id];
                const on = followedTopics.includes(id);
                return (
                  <span key={id} className="gc-topic-follow">
                    <button type="button" data-topic={id} data-active={topic === id} onClick={() => setTopic(id)}><Icon size={14} strokeWidth={1.75} /> {TOPIC_LABEL[id]}</button>
                    <button type="button" aria-pressed={on} onClick={() => setFollowedTopics(toggleFollow(id))}>{on ? "Unfollow" : "Follow"}</button>
                  </span>
                );
              })}
            </div>
          ) : null}
          <div className="gc-scroll" onScroll={(event) => setFeedMoved(event.currentTarget.scrollTop > 16)}>
          {!ack ? (
            <article className="gc-card">
              <h2>{["Public communication", "Identity", "Privacy", "Safety", "Participation"][step]}</h2>
              <p>{[PUBLIC_WARNING, "A guest name is temporary. A permanent identity is the name on this device. A matching name is not verification.", "Friend requests follow Preferences. Online status can be turned off there and in Global Chat settings.", "Mute, block, and report affect this device. They do not erase copies other people already have.", "Topics organize your view. Everyone in the room can still receive the message."][step]}</p>
              <div className="gc-row">
                {step > 0 ? <button type="button" onClick={() => setStep((value) => value - 1)}>Back</button> : null}
                {step < 4 ? <button type="button" onClick={() => setStep((value) => value + 1)}>Next</button> : <button type="button" onClick={() => { acknowledgeGlobal(); setAck(true); }}>Enter Global Chat</button>}
              </div>
            </article>
          ) : null}
          {cards.length === 0 && ack && !needle && ready && !deviceCut && (side !== "explore" || feed !== "all") ? <TabEmpty kind={side === "activity" || side === "saved" || side === "topics" || side === "following" ? side : feed === "following" ? "following" : feed === "trending" || side === "trending" ? "trending" : feed === "active" ? "active" : "following"} /> : null}
          {cards.length === 0 && ack && !needle && (!ready || deviceCut || (side === "explore" && feed === "all")) ? <FeedWait ready={ready} onConnect={onConnect} onCreate={() => { setReplyTo(null); setReplyLine(null); setComposerOpen(true); }} /> : null}
          {cards.length === 0 && needle ? <p className="gc-note">No posts match that search.</p> : null}
          {cards.map((item) => {
            const Icon = TOPIC_ICON[item.topic];
            const explicit = postIsNsfw(item);
            const hidden = privacy.filter && explicit;
            const related = threadLines(item);
            const replies = related.filter((line) => isReply(line, item)).length;
            const comments = related.filter((line) => isReply(line, item) && !hiddenIds.includes(line.id)).sort((a, b) => b.at - a.at).slice(0, 2);
            const latest = related.reduce((at, line) => Math.max(at, line.at), item.at);
            const savedOn = saved.includes(item.id);
            const author = postAuthor(item);
            const following = Boolean(author) && author !== "You" && author !== selfName && author !== selfHandle && followsPerson(author, followedPeople);
            const muted = mutes[item.id] != null && muteActive(mutes[item.id]);
            const attached = readFileToken(item.body) || readFileToken(item.title);
            const stream = readStationToken(item.body) || readStationToken(item.title);
            return (
              <article key={item.id} className="gc-card" data-topic={item.topic} data-stream={stream ? "true" : "false"} data-italic={item.italic ? "true" : "false"} data-font={item.font || "sans"} data-pinned={item.pinned ? "true" : "false"} data-muted={muted ? "true" : "false"} data-menu={menu === item.id ? "open" : "closed"} data-picked={picked.includes(item.id) ? "true" : "false"} style={{ fontFamily: postFontStack(item.font || "sans") }} onClick={(event) => { if (hidden) return; if ((event.target as HTMLElement).closest("button, a, video, audio, input, .gc-more, .gc-reacts, .gc-download, .gc-station, .gc-danger-tag")) return; if (selecting) { setPicked((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]); return; } openConversation(item); }}>
                {selecting ? <label className="gc-pick"><input type="checkbox" checked={picked.includes(item.id)} aria-label={`Select ${hidden ? "hidden post" : item.title}`} onChange={() => setPicked((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])} /></label> : null}
                <div className="gc-card-body">
                  <h2>
                    <button type="button" className="gc-open" disabled={hidden} onClick={() => { if (!hidden) openConversation(item); }}>
                      <em className="gc-topic"><Icon size={14} strokeWidth={1.75} /> {TOPIC_LABEL[item.topic]}</em>
                      {explicit ? <span className="gc-nsfw">NSFW</span> : null}
                      <span>{hidden ? "Hidden" : <MentionText text={stripTrackingInText(item.title)} />}</span>
                    </button>
                    {item.pinned ? <span className="gc-pin" title="Pinned on this device"><Pin size={13} /></span> : null}
                  </h2>
                  {!hidden ? <DangerTags flags={dangerTagsForPost(`${item.title} ${item.body}`, ownPost(item))} /> : null}
                  {!hidden && autoTranslate && gloss[`${item.id}:title`]?.target === targetLang ? <p className="gc-gloss"><span>{translateLabel(gloss[`${item.id}:title`].source)} to {translateLabel(gloss[`${item.id}:title`].target)}</span>{gloss[`${item.id}:title`].text}</p> : null}
                  {glossBusy === `${item.id}:title` ? <p className="gc-gloss">Translating on this device…</p> : null}
                  {postAuthor(item) ? <p className="gc-author">Posted by {personButton(postAuthor(item))}</p> : null}
                  {hidden ? <p className="gc-post-text">Hidden on this device. The content filter blocks NSFW posts.</p> : shownBody(item) ? <p className="gc-post-text"><MentionText text={shownBody(item)} /></p> : attached || stream ? null : <p className="gc-post-text">Public message</p>}
                  {!hidden && autoTranslate && gloss[`${item.id}:body`]?.target === targetLang ? <p className="gc-gloss"><span>{translateLabel(gloss[`${item.id}:body`].source)} to {translateLabel(gloss[`${item.id}:body`].target)}</span>{gloss[`${item.id}:body`].text}</p> : null}
                  {glossBusy === `${item.id}:body` ? <p className="gc-gloss">Translating on this device…</p> : null}
                  {!hidden && attached ? <ChatMedia item={attached} media={media} onNeed={onNeedMedia} /> : null}
                  {!hidden && stream ? <StationPost id={stream} play={openId !== item.id} /> : null}
                  {!hidden && known.has(item.title.trim().toLowerCase()) ? <p className="gc-warn">This name matches someone you know. A matching name is not the same key.</p> : null}
                  {!hidden && comments.length ? (
                    <ul className="gc-card-comments">
                      {comments.map((line) => {
                        const caption = stripTrackingInText(fileCaption(lineBody(line))) || (readFileToken(lineBody(line)) ? "Photo" : "Reply");
                        return <li key={line.id} className="gc-card-comment" onClick={(event) => { event.stopPropagation(); openConversation(item, line); }}>{personButton(line.self ? selfName || "You" : line.name, line.peerId)} replied to <strong>{replyTarget(line, item)}</strong> <MentionText text={caption} /></li>;
                      })}
                    </ul>
                  ) : null}
                  <p className="gc-meta">
                    <span><Reply size={13} /> {replies} {replies === 1 ? "reply" : "replies"}</span>
                    <span><Clock size={13} /> {postedWhen(item.at)}</span>
                  </p>
                  {reactionBar(item.id)}
                  {hidden ? null : publicLinks(`${item.title} ${item.body}`).map((link) => (
                    <button key={link.href} type="button" className="gc-link" onClick={() => { setLinkAsk(link); setLinkScan(scanLink(link.href)); }}>Open {link.domain}</button>
                  ))}
                </div>
                <div className="gc-card-actions">
                  <button type="button" title={hidden ? "Blocked by the content filter" : "Reply"} aria-label={hidden ? "Blocked by the content filter" : "Reply"} disabled={hidden} onClick={() => { if (!hidden) openReply(item); }}><Reply size={16} /></button>
                  <button type="button" title={item.pinned ? "Unpin" : "Pin"} aria-label={item.pinned ? "Unpin" : "Pin"} aria-pressed={item.pinned} onClick={() => setDiscussions(togglePinned(item.id))}><Pin size={16} /></button>
                  <button type="button" className="gc-save" title={savedOn ? "Remove saved" : "Save"} aria-label={savedOn ? "Remove saved" : "Save"} aria-pressed={savedOn} onClick={() => setSaved(toggleSaved(item.id))}><Bookmark size={16} /></button>
                  <button type="button" title="More actions" aria-label="More actions" aria-expanded={menu === item.id} onClick={() => setMenu(menu === item.id ? null : item.id)}><MoreHorizontal size={16} /></button>
                  {menu === item.id ? (
                    <div className="gc-more" role="menu">
                      {author && author !== "You" && author !== selfName && author !== selfHandle ? (
                        <button type="button" role="menuitem" onClick={() => { setFollowedPeople(toggleFollowPerson(author)); setMenu(null); }}>{following ? `Unfollow ${author}` : `Follow ${author}`}</button>
                      ) : null}
                      <button type="button" role="menuitem" onClick={() => { setFollowedTopics(toggleFollow(item.topic)); setMenu(null); }}>{followedTopics.includes(item.topic) ? `Unfollow ${TOPIC_LABEL[item.topic]}` : `Follow ${TOPIC_LABEL[item.topic]}`}</button>
                      <button type="button" role="menuitem" onClick={() => { setSaved(toggleSaved(item.id)); setMenu(null); }}>{savedOn ? "Remove saved" : "Save"}</button>
                      <button type="button" role="menuitem" onClick={() => { setDiscussions(togglePinned(item.id)); setMenu(null); }}>{item.pinned ? "Unpin" : "Pin on this device"}</button>
                      <button type="button" role="menuitem" onClick={() => { setMutes(muted ? unmutePeer(item.id) : mutePeer(item.id, Date.now() + 60 * 60 * 1000)); setMenu(null); }}>{muted ? "Unmute" : "Mute discussion"}</button>
                      <button type="button" role="menuitem" onClick={() => deletePost(item)}>Delete on this device</button>
                      <button type="button" role="menuitem" onClick={() => { const peer = lines.find((line) => line.text.includes(item.title))?.peerId; if (!peer) return; setBlocks(blockPeerLocal(peer)); onBlock(peer); setMenu(null); }}>Block sender on this device</button>
                      <button type="button" role="menuitem" onClick={() => { const peer = lines.find((line) => line.text.includes(item.title))?.peerId; if (!peer) return; setBlocks(unblockPeerLocal(peer)); onUnblock(peer); setMenu(null); }}>Unblock</button>
                      <button type="button" role="menuitem" onClick={() => { setReportFor(item); setMenu(null); }}>Report discussion</button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
          </div>
          {composerOpen ? <form ref={composeRef} className="gc-compose" data-mode="post" onSubmit={(event) => { event.preventDefault(); requestSend(); }}>
            <div className="gc-modes" role="group" aria-label="What you are writing">
              <button type="button" data-active="true">New post</button>
              <span className="gc-public-chip">PUBLIC</span>
              <button type="button" className="gc-compose-close" onClick={closeComposer}>Close</button>
            </div>
            <input value={title} placeholder="Post title" aria-label="Discussion title" onChange={(event) => setTitle(event.target.value)} />
            {mentionMenu("title", title)}
            <div className="gc-topics" role="group" aria-label="Topic">
              {TOPICS.map((id) => {
                const Icon = TOPIC_ICON[id];
                return <button key={id} type="button" data-topic={id} data-active={composeTopic === id} onClick={() => { setComposeTopic(id); if (side === "topics") setTopic(id); }}><Icon size={14} strokeWidth={1.75} /> {TOPIC_LABEL[id]}</button>;
              })}
            </div>
            <div className="gc-nsfw-pick">
              <button type="button" aria-pressed={nsfwMark} data-choice="nsfw" onClick={() => setNsfwMark((on) => !on)}>NSFW</button>
              <button type="button" aria-pressed={postItalic} data-choice="italic" onClick={() => setPostItalic((on) => !on)}>Italic</button>
              <label className="gc-font-pick">
                Font
                <select aria-label="Post font family" value={postFont} onChange={(event) => setPostFont(event.target.value as PostFont)}>
                  {POST_FONTS.map((font) => <option key={font} value={font}>{font === "sans" ? "Sans" : font === "serif" ? "Serif" : "Mono"}</option>)}
                </select>
              </label>
            </div>
            <textarea rows={3} value={draft} placeholder="Write a public post..." aria-label="Global chat message" disabled={!ack || sending} style={{ fontFamily: postFontStack(postFont), fontStyle: postItalic ? "italic" : "normal" }} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); requestSend(); } }} />
            {mentionMenu("draft", draft)}
            {postLens ? (
              <div className="gc-thread-cam">
                <video ref={postCamRef} autoPlay playsInline muted />
                <div className="gc-held-actions">
                  <button type="button" onClick={closePostCam}>Cancel</button>
                  <button type="button" onClick={() => void snapPostPhoto()}>Review shot</button>
                </div>
              </div>
            ) : null}
            {held ? (
              <div className="gc-held">
                {held.mime.startsWith("video/") ? <video src={held.url} controls playsInline /> : <img src={held.url} alt="Selected media" />}
                <div className="gc-held-actions">
                  <button type="button" onClick={() => (held.mime.startsWith("video/") ? videoRef.current : fileRef.current)?.click()}>Change</button>
                  <button type="button" onClick={clearHeld}>Cancel</button>
                </div>
              </div>
            ) : null}
            {emojiOpen ? <div className="gc-row">{EMOJI.map((emoji) => <button key={emoji} type="button" onClick={() => { setDraft((value) => `${value}${emoji}`); setEmojiOpen(false); }}>{emoji}</button>)}</div> : null}
            <div className="gc-compose-row">
              <button type="button" className="gc-icon" aria-label="Emoji" onClick={() => setEmojiOpen((open) => !open)}><Smile size={18} /></button>
              <button type="button" className="gc-icon" aria-label="Attach a file" onClick={() => { if (!warnUploadBlocked()) fileRef.current?.click(); }}><Paperclip size={18} /></button>
              <button type="button" className="gc-icon" aria-label="Post a video" title="Post a video" onClick={() => { if (!warnUploadBlocked()) videoRef.current?.click(); }}><Video size={18} /></button>
              <button type="button" className="gc-icon" aria-label="Take a camera shot" title="Take a camera shot" onClick={() => void openPostCamera()}><Camera size={18} /></button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,video/mp4,video/webm,.png,.jpg,.jpeg,.gif,.mp4,.webm" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void holdFile(file); }} />
              <input ref={videoRef} type="file" accept="video/mp4,video/webm,.mp4,.webm" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void holdFile(file); }} />
              <button type="submit" className="gc-send" disabled={!ack || sending || !(title.trim() || draft.trim() || held)}><Send size={16} /> Post</button>
            </div>
          </form> : (
            <div className="gc-compose gc-compose-shut">
              <button type="button" onClick={() => { setReplyTo(null); setReplyLine(null); setComposerOpen(true); }}>New post</button>
            </div>
          )}
          {fault || holdFault ? (
            <p className="gc-warn gc-warn-row" role="status">
              <span>{holdFault || fault}</span>
              <button type="button" className="gc-warn-close" aria-label="Close notification" onClick={() => { setHoldFault(""); onDismissFault?.(); }}>
                Close
              </button>
            </p>
          ) : null}
          <p className="gc-note">People in the room can copy a public message. {people.length} {people.length === 1 ? "name has" : "names have"} been announced here. A name is not verification.</p>
          {deletedOpen ? (
            <section className="gc-deleted" aria-label="Recycle bin">
              <h2>Recycle bin</h2>
              <p>Deleted posts and their threads stay here so an accidental delete can be restored. Permanent delete removes the item from this device only.</p>
              <p>Recycle bin size: {formatStore(binBytes)}</p>
              {binOverLimit(binBytes) ? <p className="gc-warn" role="status">The recycle bin is over 1 GB. Permanently delete items you no longer need.</p> : null}
              {restoreNote ? <p role="status">{restoreNote}</p> : null}
              <ul>
                {discussions.filter((item) => hiddenIds.includes(item.id) || goneIds.includes(item.id)).map((item) => (
                  <li key={item.id}>
                    <strong>{item.title}</strong>
                    {goneIds.includes(item.id) ? (
                      <div className="gc-held-actions">
                        <em>The original poster deleted this post.</em>
                        <button type="button" onClick={() => setForeverAsk(item)}>Delete forever</button>
                      </div>
                    ) : (
                      <div className="gc-held-actions">
                        <button type="button" onClick={() => restorePost(item.id)}>Restore</button>
                        <button type="button" onClick={() => setForeverAsk(item)}>Delete forever</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {discussions.every((item) => !hiddenIds.includes(item.id) && !goneIds.includes(item.id)) ? <p>The recycle bin is empty. Nothing to rescue.</p> : null}
            </section>
          ) : null}
        </div>
        <aside className="gc-side">
          {openId && !discussions.some((entry) => entry.id === openId && privacy.filter && postIsNsfw(entry)) ? (
            <article className="gc-thread">
              {(() => {
                const item = discussions.find((entry) => entry.id === openId);
                if (!item) return <p>This discussion is not on this device.</p>;
                const hiddenThread = privacy.filter && postIsNsfw(item);
                const focus = focusReplyId ? lines.find((entry) => entry.id === focusReplyId && isReply(entry, item)) : undefined;
                const ancestors = focus ? replyChain(focus, item).filter((entry) => entry.id !== focus.id) : [];
                const roots = childReplies(item, item.id);
                return (
                  <>
                    <div className="gc-thread-pin">
                      <div className="gc-thread-bar">
                        <button type="button" className="gc-thread-close" aria-label={focus ? "Back" : "Close"} title={focus ? "Back" : "Close"} onClick={() => backConversation(item)}>{focus ? "‹" : <X size={16} />}</button>
                        <p className="gc-public-note">PUBLIC · <span className="gc-topic">{(() => { const Icon = TOPIC_ICON[item.topic]; return <Icon size={14} strokeWidth={1.75} />; })()} {TOPIC_LABEL[item.topic]}</span> {postIsNsfw(item) ? <span className="gc-nsfw">NSFW</span> : null}{postAuthor(item) ? <> · Posted by {personButton(postAuthor(item))}</> : null}</p>
                      </div>
                      <h2 style={{ fontFamily: postFontStack(item.font || "sans"), fontStyle: item.italic ? "italic" : "normal" }}><MentionText text={stripTrackingInText(item.title)} /> <button type="button" title="Reply" aria-label="Reply" onClick={() => openReply(item)}><Reply size={16} /></button></h2>
                      <DangerTags flags={dangerTagsForPost(`${item.title} ${item.body}`, ownPost(item))} />
                      {autoTranslate && gloss[`${item.id}:title`]?.target === targetLang ? <p className="gc-gloss"><span>{translateLabel(gloss[`${item.id}:title`].source)} to {translateLabel(gloss[`${item.id}:title`].target)}</span>{gloss[`${item.id}:title`].text}</p> : null}
                      {shownBody(item) ? <p className="gc-post-text" style={{ fontFamily: postFontStack(item.font || "sans"), fontStyle: item.italic ? "italic" : "normal" }}><MentionText text={shownBody(item)} /></p> : null}
                      {autoTranslate && gloss[`${item.id}:body`]?.target === targetLang ? <p className="gc-gloss"><span>{translateLabel(gloss[`${item.id}:body`].source)} to {translateLabel(gloss[`${item.id}:body`].target)}</span>{gloss[`${item.id}:body`].text}</p> : null}
                      {readFileToken(item.body) ? <ChatMedia item={readFileToken(item.body)!} media={media} onNeed={onNeedMedia} /> : null}
                      {readStationToken(item.body) || readStationToken(item.title) ? <StationPost id={readStationToken(item.body) || readStationToken(item.title)} /> : shownBody(item) || readFileToken(item.body) ? null : <p>No description yet.</p>}
                      {publicLinks(`${item.title} ${item.body}`).map((link) => (
                        <button key={link.href} type="button" className="gc-link" onClick={() => { setLinkAsk(link); setLinkScan(scanLink(link.href)); }}>Open {link.domain}</button>
                      ))}
                      {reactionBar(item.id)}
                    </div>
                    <div className="gc-thread-scroll" ref={threadScrollRef}>
                    {focus ? (
                      <>
                        {ancestors.map((line) => renderReply(line, item, hiddenThread))}
                        {renderReply(focus, item, hiddenThread, true)}
                        {renderReplyBranch(item, focus.id, hiddenThread) || <p>No replies to this comment yet.</p>}
                      </>
                    ) : (
                      <>
                        {roots.map((line) => (
                          <div key={line.id} className="gc-branch">
                            {renderReply(line, item, hiddenThread)}
                            {renderReplyBranch(item, line.id, hiddenThread)}
                          </div>
                        ))}
                        {roots.length === 0 ? <p>No replies on this device yet.</p> : null}
                      </>
                    )}
                    </div>
                  </>
                );
              })()}
              {(() => {
                const item = discussions.find((entry) => entry.id === openId);
                if (!item || (privacy.filter && postIsNsfw(item))) return null;
                return (
                      <form className="gc-thread-reply" onSubmit={(event) => { event.preventDefault(); void publishThreadReply(); }}>
                        {threadLens ? (
                          <div className="gc-thread-cam">
                            <video ref={threadCamRef} autoPlay playsInline muted />
                            <div className="gc-held-actions">
                              <button type="button" onClick={closeThreadCam}>Cancel</button>
                              {threadLensMode === "photo" ? (
                                <button type="button" onClick={() => void snapThreadPhoto()}>Review photo</button>
                              ) : (
                                <button type="button" onClick={() => (threadRecording ? threadStopRef.current?.() : recordThreadVideo())}>{threadRecording ? "Stop and review" : "Record"}</button>
                              )}
                            </div>
                          </div>
                        ) : null}
                        {threadHeld ? (
                          <div className="gc-held">
                            {threadHeld.mime.startsWith("video/") ? <video src={threadHeld.url} controls playsInline /> : <img src={threadHeld.url} alt="Reply review" />}
                            <p>Review this before sending.</p>
                            <div className="gc-held-actions">
                              <button type="button" onClick={() => threadFileRef.current?.click()}>Change</button>
                              <button type="button" onClick={clearThreadHeld}>Cancel</button>
                            </div>
                          </div>
                        ) : null}
                        {mentionMenu("thread", threadDraft)}
                        {replyLine ? <p className="gc-replying-to">Replying to {replyName(replyLine)}</p> : <p className="gc-replying-to">Replying to {postAuthor(item) || item.title}</p>}
                        <div className="gc-thread-reply-row">
                          <input
                            ref={threadReplyRef}
                            value={threadDraft}
                            placeholder={replyLine ? `Reply to ${replyName(replyLine)}` : "Reply"}
                            aria-label="Thread reply"
                            disabled={!ack || sending}
                            onChange={(event) => setThreadDraft(event.target.value)}
                          />
                          <button type="button" aria-label="Add a file" title="Add a file" onClick={() => { if (!warnUploadBlocked()) threadFileRef.current?.click(); }}><Paperclip size={16} /></button>
                          <button type="button" aria-label="Take a photo" title="Take a photo" onClick={() => void openThreadCamera("photo")}><Camera size={16} /></button>
                          <button type="button" aria-label="Take a video" title="Take a video" onClick={() => void openThreadCamera("video")}><Video size={16} /></button>
                          <button type="submit" className="gc-send" aria-label="Send reply" disabled={!ack || sending || !(threadDraft.trim() || threadHeld)}><Reply size={16} /></button>
                        </div>
                        <input ref={threadFileRef} type="file" accept="image/png,image/jpeg,image/gif,video/mp4,video/webm,.png,.jpg,.jpeg,.gif,.mp4,.webm" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void holdThreadFile(file); }} />
                        {fault || holdFault ? (
                          <p className="gc-warn gc-warn-row" role="status">
                            <span>{holdFault || fault}</span>
                            <button type="button" className="gc-warn-close" aria-label="Close notification" onClick={() => { setHoldFault(""); onDismissFault?.(); }}>
                              Close
                            </button>
                          </p>
                        ) : null}
                      </form>
                );
              })()}
            </article>
          ) : (
            <article className="gc-thread gc-thread-empty">
              <p className="gc-note">Open a post to read its thread here.</p>
            </article>
          )}
        </aside>
      </div>
      <button type="button" className="gc-settings-launch" aria-expanded={settingsOpen} aria-controls="gc-settings" aria-label="Global Chat settings" title="Global Chat settings" onClick={() => setSettingsOpen((open) => !open)}><Settings size={20} strokeWidth={1.75} /></button>
      {settingsOpen ? (
        <div className="gc-settings-sheet" id="gc-settings" role="dialog" aria-label="Global Chat settings">
          <article className="gc-panel gc-prefs" id="gc-prefs">
            <h2><Settings size={16} /> Your Global Chat Settings</h2>
            <label className="gc-choice" data-tone={privacy.strangers === "everyone" ? "everyone" : privacy.strangers === "friends" ? "friends" : "none"}>
              Allow DMs
              <select aria-label="Allow DMs from strangers" value={privacy.strangers} onChange={(event) => updatePrivacy({ ...privacy, strangers: event.target.value as GlobalPrivacy["strangers"] })}>
                <option value="none">Requests only</option>
                <option value="friends">Friends only</option>
                <option value="followed">People I follow</option>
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
            <button
              type="button"
              className="gc-slider"
              aria-pressed={postNotify}
              onClick={() => {
                if (postNotify) {
                  setPostNotify(savePostNotify(false));
                  return;
                }
                if (typeof Notification === "undefined") return;
                void Notification.requestPermission().then((result) => {
                  setPostNotify(savePostNotify(result === "granted"));
                });
              }}
            >
              <span>Post notifications</span>
              <i data-on={postNotify ? "yes" : "no"} aria-hidden="true" />
              <b>{postNotify ? "On" : "Off"}</b>
            </button>
            <button type="button" className="gc-slider" aria-pressed={autoTranslate} onClick={() => { const next = saveTranslatePrefs({ ...loadTranslatePrefs(), auto: !autoTranslate }); setAutoTranslate(next.auto); }}>
              <span>Auto translate</span>
              <i data-on={autoTranslate ? "yes" : "no"} aria-hidden="true" />
              <b>{autoTranslate ? "On" : "Off"}</b>
            </button>
            <p><span className="gc-nsfw">NSFW</span> Blocking is on by default. A post is tagged NSFW when its author marks it, or when this device detects adult content. Disguised spellings are still tagged. Turning this off requires confirming you are of legal age.</p>
          </article>
          <article className="gc-panel">
            <h2><Shield size={16} /> Safe link scanner</h2>
            <p>Paste a link to strip tracking tags and check the address before you open it.</p>
            <input aria-label="Link to scan" placeholder="https://" value={scanDraft} onChange={(event) => setScanDraft(event.target.value)} />
            <button type="button" onClick={() => setScanResult(scanLink(scanDraft.trim()))}>Scan link</button>
            {scanResult ? (
              <div className="gc-scan" data-level={scanResult.level}>
                <strong>{scanResult.level === "safe" ? "No disguise found" : scanResult.level === "caution" ? "Check this link" : "Do not open yet"}</strong>
                <code>{scanResult.href || scanDraft}</code>
                {scanResult.findings.map((item) => <p key={item}>{item}</p>)}
                {scanResult.advice.map((item) => <p key={item}>{item}</p>)}
              </div>
            ) : null}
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
        </div>
      ) : null}
      {ageAsk ? <NsfwAgeDialog onConfirm={() => { updatePrivacy({ ...privacy, filter: false }); setAgeAsk(false); }} onKeep={() => setAgeAsk(false)} /> : null}
      {foreverAsk ? (
        <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="forever-delete-title">
          <article className="gc-modal-card">
            <h2 id="forever-delete-title">Permanently delete this item?</h2>
            <p>This removes “{foreverAsk.title}” from this device. It does not reach into another person’s files. This cannot be undone.</p>
            <div className="gc-row">
              <button type="button" data-tone="warn" onClick={() => eraseForever(foreverAsk)}>Delete forever</button>
              <button type="button" data-tone="quiet" onClick={() => setForeverAsk(null)}>Keep in recycle bin</button>
            </div>
          </article>
        </div>
      ) : null}
      {ownDelete ? (
        <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="own-delete-title">
          <article className="gc-modal-card">
            <h2 id="own-delete-title">{ownDeletes.length > 1 ? "Move your posts to the recycle bin?" : "Move your post to the recycle bin?"}</h2>
            <p>The post and its whole thread go to the recycle bin. You can restore an accidental delete from there. Delete forever from the recycle bin makes your post inaccessible to the public peer network.</p>
            <div className="gc-row">
              <button type="button" data-tone="warn" onClick={confirmOwnDelete}>Move to recycle bin</button>
              <button type="button" data-tone="quiet" onClick={() => { setOwnDelete(null); setOwnDeletes([]); }}>Keep post</button>
            </div>
          </article>
        </div>
      ) : null}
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
        <div className="gc-modal" role="alertdialog" aria-modal="true" aria-labelledby="open-link-title">
          <article className="gc-modal-card" data-tone="link">
            <h2 id="open-link-title">Check that this link is safe</h2>
            <p>Check that this link is safe before opening. This leaves Smooth Orion.</p>
            <code>{linkScan?.href || linkAsk.href}</code>
            {linkScan?.findings.map((item) => <p key={item}>{item}</p>)}
            <ul className="gc-scan-advice">
              {(linkScan?.advice || []).map((item) => <li key={item}>{item}</li>)}
            </ul>
            <div className="gc-row">
              <button type="button" data-tone="quiet" onClick={() => setLinkScan(scanLink(linkAsk.href))}>Scan link</button>
              <button type="button" data-tone="warn" disabled={linkScan?.level === "unsafe"} onClick={() => { window.open(linkScan?.href || linkAsk.href, "_blank", "noopener,noreferrer"); setLinkAsk(null); setLinkScan(null); }}>Open cleaned link</button>
              <button type="button" data-tone="safe" onClick={() => { setLinkAsk(null); setLinkScan(null); }}>Cancel</button>
            </div>
          </article>
        </div>
      ) : null}
      {offlineFlash ? <p className="net-flash" role="status">{flashNote || OFFLINE_IMAGE_WARN}</p> : null}
      {tagFlash ? <p className="gc-tag-flash" role="status">{tagFlash}</p> : null}
      {personAsk ? (
        <div className="gc-modal" role="dialog" aria-modal="true" aria-labelledby="gc-person-title" onClick={() => setPersonAsk(null)}>
          <article className="gc-modal-card gc-person-card" onClick={(event) => event.stopPropagation()}>
            <h2 id="gc-person-title">{personAsk.name}</h2>
            <p>Follow this person to see their posts in Following. A follow is not a friend request.</p>
            <div className="gc-row">
              <button type="button" data-tone="safe" onClick={() => { setFollowedPeople(toggleFollowPerson(personAsk.name)); setPersonAsk(null); }}>{followsPerson(personAsk.name, followedPeople) ? "Unfollow" : "Follow"}</button>
              <button type="button" onClick={() => { onFriendRequest?.(personAsk); setPersonAsk(null); }}>Send friend request</button>
              {groups.map((group) => (
                <button key={group.id} type="button" onClick={() => { onInviteGroup?.(personAsk, group.id); setPersonAsk(null); }}>Invite to {group.title}</button>
              ))}
              <button type="button" data-tone="quiet" onClick={() => setPersonAsk(null)}>Close</button>
            </div>
            {groups.length === 0 ? <p>Create a group in Inbox before inviting someone.</p> : null}
          </article>
        </div>
      ) : null}
    </section>
  );
}
