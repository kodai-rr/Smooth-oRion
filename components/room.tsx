"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Ban, Bell, BellOff, Camera, Check, CheckSquare, ChevronRight, Copy, Eye, EyeOff, Forward, Languages, Link2, LogOut, MapPin, Mic, MicOff, MonitorUp, PanelRight, Paperclip, Phone, PhoneOff, Pin, Plus, Reply, RotateCcw, Search, Send, Shield, Smile, Sparkles, Square, Star, Trash2, Unlink, UserMinus, UserPlus, Users, Video, VideoOff, X } from "lucide-react";
import { isStationRef, stationById } from "@/lib/broadcast";
import GrokSend from "./grok-send";
import { stationPostText, stationPostTitle } from "@/lib/station-post";
import type { Headline } from "@/lib/news";
import { translateRoomText } from "@/lib/live-translation/engines";
import { isTranslateLang, nllbCode, TRANSLATE_LANGS, translateLabel } from "@/lib/live-translation/languages";
import { LANG_EVENT, loadMainLang, preferredLang } from "@/lib/app-lang";
import { loadTranslatePrefs, saveTranslatePrefs, TRANSLATE_EVENT } from "@/lib/dm-translate";
import { sourceForTranslate } from "@/lib/guess-lang";
import { loadPinned, loadStarred, savePinned, toggleStarred } from "@/lib/dm-marks";
import { deviceOffline, imageFile, OFFLINE_IMAGE_WARN } from "@/lib/offline-image";
import { announceDmUnread, loadPostNotify, markAllPostsSeen, syncDiscussionsFromLines } from "@/lib/post-counts";
import { attachName, encodeWav, fileCaption, filePlays, inspectRoomFile, readFileToken, roomBlobType, type RoomFileKind } from "@/lib/room-media";
import { copyBytes, dropCopy, listCopies, readCopy, saveCopy } from "@/lib/copy-session";
import { stripMediaMetadata } from "@/lib/media-clean";
import { stripTrackingInText } from "@/lib/safe-link";
import { allowedReact, GIF_BYTES, gifEdge, isReaction, MORE_REACTS, QUICK_REACTS, reactionGif, reactionText } from "@/lib/reaction";
import { browserAddressKey, loadAddressKey, sealAddresses } from "@/lib/pqc-address";
import { loadDeviceIdentity } from "@/lib/pqc-identity";
import { announceRelayIdentity, signedClientWho } from "@/lib/relay-who";
import { openChannel, openFriendChannel, openFriendDirect, openNote, sealNote, type RoomChannel, type RoomNote, type SealedMessage } from "@/lib/room-seal";
import { cleanDisplay, dropChat, keepChat, loadFriends, loadGroups, loadPortraits, loadPrefs, myFriendPublic, playChatSound, portraitPhoto, readChat, saveFriends, saveGroups, type ChatPrefs, type KeptFriend, type KeptGroup, type KeptLine } from "@/lib/chat-keep";
import { friendChannelBits, myKemHex, ourOffer, rememberPeerKem, rememberTheirCt } from "@/lib/friend-hybrid";
import TrustPanel from "@/components/trust-panel";
import { fingerprintOf, loadTrust, putBond, saveTrust, type Bond, type TrustBook } from "@/lib/trust";
import { acceptBlock, activeHolder, classifyBlock, connectedPeerHas, isKeptName, keptHandle, loadChain, relinquishLostName, setLiveNames, type NameBlock } from "@/lib/name-chain";
import { judgePeer } from "@/lib/peer-guard";
import { adultContent, chosenTopic, goneToken, loadBlocks, loadBoard, loadGone, loadPrivacy, markGone, mergeBoard, packBoard, quoteParts, readNsfw, rejectPublicBurst, rememberTopic, topicOf, unpackBoard, type BoardPost, type Topic } from "@/lib/global-chat";
import { followsPerson } from "@/lib/follow-people";
import { allowFriendInvite } from "@/lib/invite-gate";
import { linkEndReason } from "@/lib/link-end";
import GlobalChat, { RelayGuide } from "@/components/global-chat";
import { VisibleVideo, useNeedWhenVisible } from "@/components/on-screen";
import PeerDial from "@/components/peer-dial";
import { holdUntilPeerState, type PeerListen } from "@/lib/listen-hold";
import { noPeerLinkCopy, peerLinkCopy, readPeerLink, rttCopy } from "@/lib/net-measure";
import { customRelayDraft, setCustomRelay, setSignalMode, signalLabel, signalMode, signalingUrls, type SignalMode } from "@/lib/peer-signal";
import { localJoinUrl, setLocalJoinUrl } from "@/lib/local-peers";
import type { JoinResult } from "@/lib/relay-join";
import { noteActivity } from "@/lib/activity-log";
import { watchRelaySockets } from "@/lib/relay-watch";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";
import type { Posture } from "@/lib/posture";
import { assignLinkGuest, burnGuest, clearLinkGuest, ensureSmon, linkGuestName, replaceLinkGuest, smonHandle } from "@/lib/smon";
import { deviceId } from "@/lib/device-id";
import { DISPLAY_EVENT, publicDisplay } from "@/lib/display-name";

function ignorePeerDrop(task: Promise<unknown> | void) {
  return Promise.resolve(task).catch(() => undefined);
}

type Quote = { id: string; name: string; text: string };
type Line = { id: string; peerId: string; name: string; text: string; self: boolean; at: number; quote?: Quote; sent?: boolean; who?: string; topic?: Topic };
type CallVia = "room" | "direct" | "link";
type CallMedia = {
  addStream: (stream: MediaStream, options?: { target?: string }) => void;
  removeStream: (stream: MediaStream, options?: { target?: string }) => void;
  replaceTrack?: (oldTrack: MediaStreamTrack, newTrack: MediaStreamTrack, options?: { target?: string }) => Promise<void>[] | void;
  getPeers?: () => Record<string, RTCPeerConnection>;
  ping?: (id: string) => Promise<number>;
};
type FriendPipe = {
  key: CryptoKey;
  send: (payload: import("@/lib/room-seal").SealedMessage, peerId?: string) => Promise<void>;
  leave: () => Promise<void>;
  peers: () => number;
  peerId: () => string;
  media: CallMedia;
};
const REACTS = [...QUICK_REACTS];

function clockLabel(at: number) {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function callClock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function clippedBox(el: HTMLElement) {
  let top = 0;
  let left = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  let node: HTMLElement | null = el;
  while (node) {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    const clipY = /(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowY}`);
    const clipX = /(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowX}`);
    if (clipY) {
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
    if (clipX) {
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }
    node = node.parentElement;
  }
  return { top, left, right, bottom };
}

function formatBytes(size: number) {
  if (!Number.isFinite(size) || size < 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

type HeldShot = { url: string; bytes: Uint8Array; kind: RoomFileKind; name: string };
type Lens = { stream: MediaStream; facing: "user" | "environment"; mode: "photo" | "clip" };

function initials(name: string) {
  return (name || "?").slice(0, 2).toUpperCase();
}

function faceColor(name: string) {
  const palette = ["#c45c26", "#2f6f4e", "#3d4f8a", "#8a3d55", "#6a4a2f", "#1f6f78", "#5a3d8a", "#8a6230"];
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % palette.length;
  return palette[hash];
}

function readPortraits() {
  return loadPortraits();
}

function Portrait({ name, photo, online }: { name: string; photo?: string; online?: boolean }) {
  return (
    <span className="chat-avatar" data-online={online ? "on" : "off"} style={photo ? undefined : { background: faceColor(name), color: "#fff" }} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials(name)}
    </span>
  );
}
type Person = { id: string; name: string };
type Invite = { peerId: string; from: string; show: string; room: string; pass: string; title?: string; via?: "room" | "public" };
type RoomRole = "creator" | "member";
type Privilege = "invite" | "kick" | "roles";
const PRIVILEGES: Privilege[] = ["invite", "kick", "roles"];
const PRIVILEGE_LABEL: Record<Privilege, string> = { invite: "Can invite", kick: "Can remove", roles: "Can assign roles" };

const APP_ID = "smooth-orion";
const PUBLIC_ROOM = "lobby";
const PUBLIC_PASS = "smooth-orion-public";
const STREAM_PASS = "smooth-orion-stream";
const STAND_IN_KEY = "smooth-orion-standin";
const ROOM_NOTIFY = "smooth-orion-room-notify";
const LINK_CHOICE = "smooth-orion-link-choice";
const PUBLIC_LINK = "public";

function linkChoice(link: string) {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(LINK_CHOICE) || "{}") as Record<string, unknown>;
    return parsed[link] === "kept" || parsed[link] === "guest" ? parsed[link] : "";
  } catch {
    return "";
  }
}

function rememberLink(link: string, choice: "kept" | "guest") {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(window.sessionStorage.getItem(LINK_CHOICE) || "{}") as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  parsed[link] = choice;
  window.sessionStorage.setItem(LINK_CHOICE, JSON.stringify(parsed));
}

function showText(text: string) {
  return text.replace(/orionpqc1\.[A-Za-z0-9_-]+/g, "Sealed address");
}

function newsPost(text: string) {
  try {
    const parsed = JSON.parse(text) as { id?: unknown; title?: unknown; url?: unknown; source?: unknown };
    if (typeof parsed.title !== "string" || typeof parsed.url !== "string" || !parsed.url.startsWith("https://")) return null;
    return {
      id: typeof parsed.id === "string" ? parsed.id : parsed.url,
      title: parsed.title,
      url: parsed.url,
      source: typeof parsed.source === "string" ? parsed.source : "News",
    };
  } catch {
    return null;
  }
}

function excerpt(text: string) {
  if (newsPost(text)) return "Breaking news";
  const file = filePost(text);
  if (file?.kind === "voice") return "Voice";
  if (file?.kind === "photo") return "Photo";
  if (file?.kind === "file") return "File";
  return showText(text).slice(0, 80);
}

function quotePreview(text: string) {
  const short = excerpt(text);
  if (short === "Breaking news" || short === "Voice" || short === "Photo" || short === "File") return short;
  return showText(text).slice(0, 240);
}

function friendPipeCount(room: string, directs: Map<string, { peers: () => number }>, links: Map<string, { peers: () => number }>) {
  if (!room.startsWith("friends-")) return 0;
  return Math.max(directs.get(room)?.peers() || 0, links.get(room)?.peers() || 0);
}

function filePost(text: string) {
  return readFileToken(text);
}

function PendingCopy({ id, kind, caption, onNeed }: { id: string; kind: "photo" | "voice" | "file"; caption: string; onNeed: (id: string) => void }) {
  const wait = kind === "file";
  const ref = useNeedWhenVisible(id, wait, onNeed);
  return (
    <div ref={ref}>
      {caption ? <p>{caption}</p> : null}
      <p>{wait ? "Video preview waits until this message is on screen." : "Opening file"}</p>
    </div>
  );
}

const ACCESS_KEY = "orionaccess1.";
const LEGACY_ROOM_KEY = "orionroom1.";
const ENDED_GROUPS = "smooth-orion-ended-groups";

function packKey(room: string, pass: string, title = "") {
  const bytes = new TextEncoder().encode(JSON.stringify(title ? [room, pass, title] : [room, pass]));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function accessKey(room: string, pass: string, title = "") {
  return ACCESS_KEY + packKey(room, pass, title);
}

function accessBody(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith(ACCESS_KEY)) return trimmed.slice(ACCESS_KEY.length);
  if (trimmed.startsWith(LEGACY_ROOM_KEY)) return trimmed.slice(LEGACY_ROOM_KEY.length);
  return "";
}

function unpackKey(value: string) {
  try {
    const body = accessBody(value);
    if (!body) return null;
    const padded = body.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (body.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") return null;
    const room = parsed[0].trim();
    const pass = parsed[1];
    if (room.length < 2 || pass.length < 8) return null;
    const title = typeof parsed[2] === "string" ? parsed[2] : "";
    return { room, pass, title };
  } catch {
    return null;
  }
}

function endedGroups() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ENDED_GROUPS) || "[]") as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function markEnded(id: string) {
  if (!id) return;
  const next = endedGroups();
  next.add(id);
  window.localStorage.setItem(ENDED_GROUPS, JSON.stringify([...next].slice(-200)));
}

function groupEnded(id: string) {
  return endedGroups().has(id);
}

function sameName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function dedupeFriends(rows: KeptFriend[]) {
  const byName = new Map<string, KeptFriend>();
  for (const row of rows) {
    const key = row.name.trim().toLowerCase();
    if (!key) continue;
    const prior = byName.get(key);
    if (!prior || (!prior.peer && row.peer)) byName.set(key, row);
  }
  return [...byName.values()];
}

function freshSecret() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function RoomLive({
  onLink,
  onName,
  onAir,
  onRooms,
  onStation,
  onLiveChat,
  syncNames = false,
  activity = "",
  invite = null,
  modelReady = false,
  autoPeer = false,
  quietPeer = false,
  friendRoom = "",
  friendToken = 0,
  surface = "direct",
  onOpenDirect,
}: {
  onLink?: (linked: boolean) => void;
  onName?: (name: string) => void;
  onAir?: (ready: boolean) => void;
  onRooms?: (rooms: { public: boolean; private: boolean }) => void;
  onStation?: (id: string, from: string) => void;
  onLiveChat?: (chat: {
    lines: Line[];
    ready: boolean;
    held: boolean;
    gifs: Record<string, string>;
  }) => void;
  syncNames?: boolean;
  activity?: string;
  invite?: { name: string; key: string } | null;
  modelReady?: boolean;
  /** Join the public room as this device's own peer as soon as it opens. */
  autoPeer?: boolean;
  /** Connect without opening the public thread. */
  quietPeer?: boolean;
  friendRoom?: string;
  friendToken?: number;
  surface?: "direct" | "global";
  onOpenDirect?: () => void;
}) {
  const [smon, setSmon] = useState("");
  const [tab, setTab] = useState<"public" | "private">(surface === "global" ? "public" : "private");
  const [publicLines, setPublicLines] = useState<Line[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [publicPeers, setPublicPeers] = useState(0);
  const [publicReady, setPublicReady] = useState(false);
  const [publicOn, setPublicOn] = useState(false);
  const [publicFault, setPublicFault] = useState("");
  const [publicSignal] = useState<SignalMode>("nostr");
  const [narrow, setNarrow] = useState(false);
  const [threadOpen, setThreadOpen] = useState(false);
  const [listFilter, setListFilter] = useState<"all" | "private" | "unread">("all");
  const [lane, setLane] = useState<"all" | "direct" | "groups">("all");
  const [desk, setDesk] = useState<"chats" | "calls" | "peers" | "files" | "transfers">("chats");
  const [threadFind, setThreadFind] = useState("");
  const [gloss, setGloss] = useState<Record<string, { text: string; target: string }>>({});
  const [glossBusy, setGlossBusy] = useState("");
  const [translateFrom, setTranslateFrom] = useState("en");
  const [translateTo, setTranslateTo] = useState("en");
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [transfer, setTransfer] = useState<{ name: string; sent: number; total: number } | null>(null);
  const [storeUse, setStoreUse] = useState<{ usage: number; quota: number } | null>(null);
  const [peerTab, setPeerTab] = useState<"details" | "relay" | "media" | "files">("details");
  const [copiedPrint, setCopiedPrint] = useState(false);
  const copyPrintTimer = useRef<number | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [listWidth, setListWidth] = useState(300);
  const [peerWidth, setPeerWidth] = useState(280);
  const [peerOpen, setPeerOpen] = useState(true);
  const [peopleWidth, setPeopleWidth] = useState(240);
  const [searchOpen, setSearchOpen] = useState(false);
  const peerBoot = useRef(false);
  const [streamOn, setStreamOn] = useState(false);
  const [streamStation, setStreamStation] = useState("");
  const [streamLines, setStreamLines] = useState<Line[]>([]);
  const [streamReady, setStreamReady] = useState(false);
  const [streamGifs, setStreamGifs] = useState<Record<string, string>>({});
  const [posture, setPosture] = useState<Posture>("safe");
  const [signal, setSignal] = useState<SignalMode>("local");
  const [relayDraft, setRelayDraft] = useState("");
  const [relayStatus, setRelayStatus] = useState("");
  const [relayAddresses, setRelayAddresses] = useState<{ label: string; url: string }[]>([]);
  const [localAddresses, setLocalAddresses] = useState<{ label: string; url: string }[]>([]);
  const [localJoin, setLocalJoin] = useState("");
  const [roomName, setRoomName] = useState(invite?.name ?? "");
  const [passphrase, setPassphrase] = useState("");
  const [privateLines, setPrivateLines] = useState<Line[]>([]);
  const [activities, setActivities] = useState<{ id: string; name: string; text: string }[]>([]);
  const [privatePeers, setPrivatePeers] = useState(0);
  const [privateReady, setPrivateReady] = useState(false);
  const [privateOn, setPrivateOn] = useState(Boolean(invite?.name && invite.key));
  const [privateRole, setPrivateRole] = useState<RoomRole | null>(invite?.name && invite.key ? "member" : null);
  const [privatePeople, setPrivatePeople] = useState<Person[]>([]);
  const [grants, setGrants] = useState<Record<string, Privilege[]>>({});
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePick, setInvitePick] = useState("");
  const [shareActivity, setShareActivity] = useState(false);
  const [draft, setDraft] = useState("");
  const [quoting, setQuoting] = useState<Quote | null>(null);
  const [pinnedId, setPinnedId] = useState("");
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [forwardLine, setForwardLine] = useState<Line | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const pendingForward = useRef<{ line: Line; room: string } | null>(null);
  const autoTranslateSeen = useRef(new Set<string>());
  const autoTranslateQueue = useRef(Promise.resolve());
  const [reactions, setReactions] = useState<Record<string, Record<string, string[]>>>({});
  const [typers, setTypers] = useState<{ public: string[]; private: string[] }>({ public: [], private: [] });
  const [seenIds, setSeenIds] = useState<Record<string, true>>({});
  const [friends, setFriends] = useState<KeptFriend[]>([]);
  const [groups, setGroups] = useState<KeptGroup[]>([]);
  const [namingGroup, setNamingGroup] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [groupDraft, setGroupDraft] = useState("");
  const [groupTools, setGroupTools] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [privateNet, setPrivateNet] = useState(false);
  const [friendHere, setFriendHere] = useState<string[]>([]);
  const [previews, setPreviews] = useState<Record<string, { text: string; at: number }>>({});
  const [unreadRooms, setUnreadRooms] = useState<Record<string, number>>({});
  const [prefs, setPrefs] = useState<ChatPrefs>({ display: "", sound: "soft", receipts: true, online: true, requests: true, photo: "" });
  const [portraits, setPortraits] = useState<Record<string, string>>({});
  const [localCall, setLocalCall] = useState<MediaStream | null>(null);
  const [remoteCall, setRemoteCall] = useState<MediaStream | null>(null);
  const [callAsk, setCallAsk] = useState<{ name: string; kind: "audio" | "video"; peerId?: string; via?: CallVia } | null>(null);
  const [callPhase, setCallPhase] = useState<"outgoing" | "incoming" | "live" | null>(null);
  useEffect(() => {
    document.documentElement.dataset.orionCall = callPhase ? "on" : "off";
    return () => { delete document.documentElement.dataset.orionCall; };
  }, [callPhase]);
  const [callName, setCallName] = useState("");
  const [callKind, setCallKind] = useState<"audio" | "video" | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const [callBlind, setCallBlind] = useState(false);
  const [callSecs, setCallSecs] = useState(0);
  const [callNotice, setCallNotice] = useState("");
  const [sharing, setSharing] = useState(false);
  const [linkHealth, setLinkHealth] = useState<Record<string, { state: string; ms: number | null }>>({});
  const [unread, setUnread] = useState({ public: 0, private: 0 });
  const [reactOpen, setReactOpen] = useState<string | null>(null);
  const [moreReacts, setMoreReacts] = useState(false);
  const [menuPlace, setMenuPlace] = useState<"up" | "down" | "side">("up");
  const [menuBox, setMenuBox] = useState<{ top: number; left: number; width: number } | null>(null);
  const pressTimer = useRef(0);
  const [roomFiles, setRoomFiles] = useState<Record<string, { url: string; mime: string; name: string; size?: number }>>({});
  const [heldFile, setHeldFile] = useState<{ file: File; url: string; mime: string; name: string } | null>(null);
  const [offlineFlash, setOfflineFlash] = useState(false);
  const offlineTimer = useRef(0);
  const [rejectedFiles, setRejectedFiles] = useState<Record<string, true>>({});
  const [hearing, setHearing] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [lens, setLens] = useState<Lens | null>(null);
  const [shot, setShot] = useState<HeldShot | null>(null);
  const [clipOn, setClipOn] = useState(false);
  const [clipSecs, setClipSecs] = useState(0);
  const [voiceLab, setVoiceLab] = useState(false);
  const [voiceSecs, setVoiceSecs] = useState(0);
  const [voiceBars, setVoiceBars] = useState<number[]>(() => Array(16).fill(4));
  const [voiceTake, setVoiceTake] = useState<HeldShot | null>(null);
  const [fault, setFault] = useState("");
  const [roomNotify, setRoomNotify] = useState(false);
  const [standInNote, setStandInNote] = useState(true);
  const roomNotifyRef = useRef(false);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const pingRoomRef = useRef<(which: "public" | "private" | "invite", body: string) => void>(() => {});
  const [keyNote, setKeyNote] = useState("");
  const [roomRecovery, setRoomRecovery] = useState("");
  const [joinKey, setJoinKey] = useState("");
  const [owned, setOwned] = useState(false);
  const [incoming, setIncoming] = useState<Invite | null>(null);
  const [menu, setMenu] = useState<Person | null>(null);
  const [find, setFind] = useState("");
  const [peopleOpen, setPeopleOpen] = useState(true);
  const [friendTools, setFriendTools] = useState(false);
  const [network, setNetwork] = useState(false);
  const [trustBook, setTrustBook] = useState<TrustBook>({ bonds: [], events: [], privacy: { discover: "room", silentDecline: false } });
  const [peerEpoch, setPeerEpoch] = useState(0);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [nameCheck, setNameCheck] = useState("");
  const [blocked, setBlocked] = useState<Record<string, string>>({});
  const [standIn, setStandIn] = useState(false);
  const blockedRef = useRef<Record<string, string>>({});
  const standInRef = useRef(false);
  const standInBusy = useRef(false);
  const standInQueued = useRef<{ which: "public" | "private"; line: Line } | null>(null);
  const standInHold = useRef(false);
  const standInStreak = useRef(0);
  const publicLinesRef = useRef<Line[]>([]);
  const privateLinesRef = useRef<Line[]>([]);
  const standInReplyRef = useRef<(which: "public" | "private", line: Line) => void>(() => {});
  blockedRef.current = blocked;
  const publicSend = useRef<((payload: SealedMessage, peerId?: string) => Promise<void>) | null>(null);
  const publicMediaSend = useRef<((part: { id: string; i: number; n: number; b64: string; kind: RoomFileKind; mime: string; name: string }, peerId?: string) => Promise<void>) | null>(null);
  const publicAsk = useRef<((id: string) => Promise<void>) | null>(null);
  const askedFiles = useRef(new Set<string>());
  const privateMediaSend = useRef<((part: { id: string; i: number; n: number; b64: string; kind: RoomFileKind; mime: string; name: string }) => Promise<void>) | null>(null);
  const roomFileUrls = useRef<Record<string, { url: string; mime: string; name: string; size?: number }>>({});
  const mediaParts = useRef<Record<string, { bits: string[]; n: number; kind: RoomFileKind; mime: string; name: string }>>({});
  const seenNews = useRef(new Set<string>());
  const attachPicker = useRef<HTMLInputElement>(null);
  const voiceStop = useRef<(() => void) | null>(null);
  const voiceReview = useRef<(() => void) | null>(null);
  const lensRef = useRef<Lens | null>(null);
  const lensVideo = useRef<HTMLVideoElement>(null);
  const shotRef = useRef<HeldShot | null>(null);
  const clipStop = useRef<(() => void) | null>(null);
  const voiceTakeRef = useRef<HeldShot | null>(null);
  const takeMediaRef = useRef<(part: { id: string; i: number; n: number; b64: string; kind: string; mime: string; name?: string }) => void>(() => {});
  const serveCopyRef = useRef<(id: string, peerId: string) => Promise<void>>(async () => {});
  const takeGoneRef = useRef<(id: string, peerId: string, name: string) => void>(() => {});
  const signalRef = useRef<(which: "public" | "private", name: string, text: string) => void>(() => {});
  const signalSendRef = useRef<(which: "public" | "private", text: string) => void>(() => {});
  const lastType = useRef(0);
  const typeTimers = useRef<Record<string, number>>({});
  const seenSent = useRef(new Set<string>());
  const callRoomRef = useRef<CallMedia | null>(null);
  const publicRoomRef = useRef<CallMedia | null>(null);
  const signalNow = useRef(signal);
  const publicSignalNow = useRef(publicSignal);
  const privateOnNow = useRef(privateOn);
  const publicOnNow = useRef(publicOn);
  signalNow.current = signal;
  publicSignalNow.current = publicSignal;
  privateOnNow.current = privateOn;
  publicOnNow.current = publicOn;
  const publicHandoff = useRef<PeerListen | null>(null);
  const privateHandoff = useRef<PeerListen | null>(null);
  const presenceHandoff = useRef<PeerListen | null>(null);
  const signalBoot = useRef(true);
  const screenTrack = useRef<MediaStreamTrack | null>(null);
  const callNoticeTimer = useRef(0);
  const noteCallRef = useRef<(text: string) => void>(() => {});
  const callMediaRef = useRef<CallMedia | null>(null);
  const pendingRemote = useRef<MediaStream | null>(null);
  const signalPeerRef = useRef("");
  const callViaRef = useRef<CallVia>("room");
  const localCallRef = useRef<MediaStream | null>(null);
  const streamSend = useRef<((payload: SealedMessage) => Promise<void>) | null>(null);
  const streamGifSend = useRef<((payload: { id: string; i: number; n: number; b64: string }) => Promise<void>) | null>(null);
  const streamKey = useRef<RoomChannel | null>(null);
  const streamLinesRef = useRef<Line[]>([]);
  const streamGifUrls = useRef<Record<string, string>>({});
  const namesSend = useRef<((block: NameBlock) => void) | null>(null);
  const privateSend = useRef<((payload: SealedMessage, peerId?: string) => Promise<void>) | null>(null);
  const grantsRef = useRef<Record<string, Privilege[]>>({});
  const dropGroupRef = useRef<(id: string) => void>(() => {});
  const publicKey = useRef<RoomChannel | null>(null);
  const privateKey = useRef<RoomChannel | null>(null);
  const secretRef = useRef(invite?.key ?? "");
  const roomNameRef = useRef(roomName);
  const threadOpenRef = useRef(false);
  const prefsRef = useRef(prefs);
  const friendsRef = useRef<KeptFriend[]>([]);
  const groupsRef = useRef<KeptGroup[]>([]);
  const privateOnRef = useRef(false);
  const privateNetRef = useRef(false);
  const refreshHereRef = useRef(() => {});
  const connectFriendsRef = useRef<() => void>(() => {});
  const ensureFriendRef = useRef<(friend: KeptFriend) => void>(() => {});
  const presenceNames = useRef(new Set<string>());
  const heardPeer = useRef({ public: 0, private: 0 });
  const removeFriendRef = useRef<(friend: KeptFriend, block: boolean, silent?: boolean) => void>(() => {});
  const rememberPhotoRef = useRef<(name: string, photo: string) => void>(() => {});
  const flushFriendRef = useRef<(room: string, key: CryptoKey, send: (payload: SealedMessage) => Promise<void>, peers: () => number) => Promise<void>>(async () => {});
  const friendLinks = useRef(new Map<string, FriendPipe>());
  const friendDirects = useRef(new Map<string, FriendPipe>());
  const friendLinkStarting = useRef(new Set<string>());
  const friendDirectStarting = useRef(new Set<string>());
  const privatePeerCount = useRef(0);
  const privatePeerIds = useRef<string[]>([]);
  const trustRef = useRef<TrustBook>({ bonds: [], events: [], privacy: { discover: "room", silentDecline: false } });
  const blockedFriendsRef = useRef<KeptFriend[]>([]);
  const nameRef = useRef("");
  const nameCheckRef = useRef("");
  const announceRef = useRef<(() => void) | null>(null);
  const peopleRef = useRef<Person[]>([]);
  const roleRef = useRef<RoomRole | null>(invite?.name && invite.key ? "member" : null);
  const hostRef = useRef("");
  const selfIdRef = useRef("");
  const endLocalRef = useRef<() => void>(() => {});
  const postNoticeRef = useRef<(text: string) => void>(() => {});
  const shareRef = useRef(false);
  const activityRef = useRef(activity);
  const onLinkRef = useRef(onLink);
  const onNameRef = useRef(onName);
  const onAirRef = useRef(onAir);
  const onRoomsRef = useRef(onRooms);
  const onLiveChatRef = useRef(onLiveChat);
  const onStationRef = useRef(onStation);
  const shareStationRef = useRef<(id: string, where: "public" | "private", caption?: string, topic?: string) => void>(() => {});
  const streamSayRef = useRef<(text: string) => void>(() => {});
  const streamConnectRef = useRef<() => void>(() => {});
  const streamWatchRef = useRef<(id: string) => void>(() => {});
  const streamGifRef = useRef<(bytes: Uint8Array) => void>(() => {});
  const threadRef = useRef<HTMLDivElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  onLinkRef.current = onLink;
  onNameRef.current = onName;
  onAirRef.current = onAir;
  onRoomsRef.current = onRooms;
  onLiveChatRef.current = onLiveChat;
  onStationRef.current = onStation;
  roleRef.current = privateRole;
  grantsRef.current = grants;
  shareRef.current = shareActivity;
  activityRef.current = activity;

  useEffect(() => {
    if (surface === "global") setTab("public");
    else setTab((current) => (current === "public" ? "private" : current));
  }, [surface]);

  useEffect(() => {
    const social = /Friend request|Invite sent|Unblock |Connect to global chat|Create a group|not in global chat|has no|could not be sent|invite people to a group|Stay in this chat/.test(publicFault);
    if (publicFault !== "That message was just sent." && !publicFault.startsWith("Slow down.") && !social) return;
    const timer = window.setTimeout(() => setPublicFault(""), social ? 4200 : 2400);
    return () => window.clearTimeout(timer);
  }, [publicFault]);

  useEffect(() => {
    const kept = keptHandle();
    setOwned(Boolean(kept));
    if (!kept) return;
    nameRef.current = kept;
    setSmon(kept);
  }, []);

  useEffect(() => {
    const on = window.localStorage.getItem(STAND_IN_KEY) === "1" && modelReady;
    standInRef.current = on;
    setStandIn(on);
  }, [modelReady]);

  useEffect(() => {
    if (syncNames) openPublicLink();
  }, [syncNames]);

  useEffect(() => {
    const onRename = (event: Event) => {
      const name = (event as CustomEvent<string>).detail;
      if (typeof name !== "string" || !name) return;
      if (nameCheckRef.current && name === nameCheckRef.current) return;
      nameRef.current = name;
      setSmon(name);
      setOwned(Boolean(keptHandle()));
    };
    const onBlock = (event: Event) => {
      const block = (event as CustomEvent<NameBlock>).detail;
      if (block) namesSend.current?.(block);
    };
    window.addEventListener("orion-name", onRename);
    window.addEventListener("orion-name-block", onBlock);
    return () => {
      window.removeEventListener("orion-name", onRename);
      window.removeEventListener("orion-name-block", onBlock);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("orion-public", {
      detail: {
        on: publicOn,
        peers: publicOn ? publicPeers : 0,
        privateNet,
        people: publicOn ? people.map((person) => ({ id: person.id, name: person.name })) : [],
      },
    }));
  }, [publicOn, publicPeers, privateNet, people]);

  useEffect(() => {
    onLinkRef.current?.(publicReady);
  }, [publicReady]);

  useEffect(() => {
    onAirRef.current?.(publicReady || privateReady);
    onRoomsRef.current?.({ public: publicReady, private: privateReady });
  }, [publicReady, privateReady]);

  useEffect(() => {
    const saved = window.localStorage.getItem(ROOM_NOTIFY) === "on";
    const on = saved && typeof Notification !== "undefined" && Notification.permission === "granted";
    roomNotifyRef.current = on;
    setRoomNotify(on);
  }, []);

  useEffect(() => {
    onLiveChatRef.current?.({
      lines: streamLinesRef.current,
      ready: streamReady,
      held: Boolean(nameCheckRef.current),
      gifs: streamGifUrls.current,
    });
  }, [streamReady, streamLines, streamGifs, nameCheck]);

  useEffect(() => {
    const onShare = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; where?: string; caption?: string; topic?: string }>).detail;
      if (detail?.where === "public" || detail?.where === "private") shareStationRef.current(detail.id ?? "", detail.where, detail.caption, detail.topic);
    };
    const onJoin = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; resolve?: (ok: boolean) => void }>).detail;
      if (!detail || typeof detail.resolve !== "function") return;
      const ref = detail.id ?? "";
      const station = stationById(ref);
      const allowed = isStationRef(ref) && (Boolean(station?.stream?.startsWith("https://")) || station?.kind === "camera" || ref.includes(":"));
      if (!allowed) {
        detail.resolve(false);
        return;
      }
      detail.resolve(true);
    };
    const onSay = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      streamSayRef.current(detail?.text ?? "");
    };
    const onConnect = () => streamConnectRef.current();
    const onWatch = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      streamWatchRef.current(detail?.id ?? "");
    };
    const onGif = (event: Event) => {
      const detail = (event as CustomEvent<{ bytes?: Uint8Array }>).detail;
      if (detail?.bytes) streamGifRef.current(detail.bytes);
    };
    window.addEventListener("orion-share-station", onShare);
    window.addEventListener("orion-join-station", onJoin);
    window.addEventListener("orion-stream-say", onSay);
    window.addEventListener("orion-stream-connect", onConnect);
    window.addEventListener("orion-stream-watch", onWatch);
    window.addEventListener("orion-stream-gif", onGif);
    return () => {
      window.removeEventListener("orion-share-station", onShare);
      window.removeEventListener("orion-join-station", onJoin);
      window.removeEventListener("orion-stream-say", onSay);
      window.removeEventListener("orion-stream-connect", onConnect);
      window.removeEventListener("orion-stream-watch", onWatch);
      window.removeEventListener("orion-stream-gif", onGif);
    };
  }, []);

  useEffect(() => {
    onNameRef.current?.(smon);
  }, [smon]);

  useEffect(() => () => onLinkRef.current?.(false), []);

  useEffect(() => {
    setSignal(signalMode());
    setRelayDraft(customRelayDraft());
    setLocalJoin(localJoinUrl());
    void fetch("/api/local-relay").then(async (response) => {
      const body = await response.json() as { local?: string; network?: string[]; running?: boolean };
      if (!response.ok || !body.running || !body.local) return;
      setLocalAddresses([{ label: "This computer", url: body.local }, ...(body.network || []).map((url) => ({ label: "This network", url }))]);
      const current = localJoinUrl();
      if (!current || current.startsWith("ws://127.0.0.1:47831")) {
        setLocalJoin(body.local);
        setLocalJoinUrl(body.local);
      }
    }).catch(() => undefined);
    void fetch("/api/personal-relay").then(async (response) => {
      const body = await response.json() as { local?: string; network?: string[]; running?: boolean };
      if (!response.ok || !body.running || !body.local) return;
      setRelayAddresses([{ label: "This computer", url: body.local }, ...(body.network || []).map((url) => ({ label: "This network", url }))]);
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [publicLines, privateLines, tab]);

  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (!reactOpen) {
      if (thread) {
        thread.style.paddingTop = "";
        thread.style.paddingBottom = "";
      }
      setMenuBox(null);
      setMoreReacts(false);
      return;
    }
    const place = () => {
      const scroller = threadRef.current;
      const msg = document.getElementById(`msg-${reactOpen}`);
      const bubble = msg?.querySelector(".msg-bubble");
      const bar = document.querySelector(".msg-react-bar");
      if (!scroller || !msg || !bubble) return;
      const compose = document.querySelector(".chat-main .chat-compose");
      const main = document.querySelector(".chat-main")?.getBoundingClientRect();
      const threadBox = scroller.getBoundingClientRect();
      const visibleTop = Math.max(main?.top ?? 8, 8);
      const visibleBottom = Math.min(compose?.getBoundingClientRect().top ?? window.innerHeight - 8, window.innerHeight - 8);
      const bubbleTop = Math.max(threadBox.top, visibleTop);
      const bubbleBottom = Math.min(threadBox.bottom, visibleBottom);
      const visibleLeft = Math.max(main?.left ?? 8, 8);
      const visibleRight = Math.min(main?.right ?? window.innerWidth - 8, window.innerWidth - 8);
      const width = Math.min(292, Math.max(220, visibleRight - visibleLeft - 12));
      const height = Math.max(bar?.scrollHeight || 0, bar?.getBoundingClientRect().height || 0, 1);
      const gap = 6;
      const self = msg.classList.contains("self");
      const need = height + gap;
      const keepBubbleVisible = (box: DOMRect) => {
        if (box.top < bubbleTop + 2) scroller.scrollTop -= bubbleTop + 2 - box.top;
        if (box.bottom > bubbleBottom - 2) scroller.scrollTop += box.bottom - (bubbleBottom - 2);
      };
      const makeRoom = (preferUp: boolean, box: DOMRect) => {
        if (preferUp) {
          const missing = need - (box.top - visibleTop);
          if (missing <= 1) return false;
          const roomBelow = bubbleBottom - box.bottom;
          if (roomBelow > 8) {
            scroller.scrollTop = Math.max(0, scroller.scrollTop - Math.min(missing, roomBelow - 4));
            return true;
          }
          const pad = Number.parseFloat(scroller.style.paddingTop || "") || Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0;
          scroller.style.paddingTop = `${pad + missing}px`;
          return true;
        }
        const missing = need - (visibleBottom - box.bottom);
        if (missing <= 1) return false;
        const roomAbove = box.top - bubbleTop;
        if (roomAbove > 8) {
          scroller.scrollTop += Math.min(missing, roomAbove - 4);
          return true;
        }
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (scroller.scrollTop < maxScroll - 1) {
          scroller.scrollTop = Math.min(maxScroll, scroller.scrollTop + missing);
          return true;
        }
        const pad = Number.parseFloat(scroller.style.paddingBottom || "") || Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
        scroller.style.paddingBottom = `${pad + missing}px`;
        scroller.scrollTop = scroller.scrollHeight;
        return true;
      };
      let box = bubble.getBoundingClientRect();
      keepBubbleVisible(box);
      box = bubble.getBoundingClientRect();
      const fitsAbove = box.top - need >= visibleTop;
      const fitsBelow = box.bottom + need <= visibleBottom;
      const preferUp = fitsAbove || (!fitsBelow && box.top - visibleTop >= visibleBottom - box.bottom);
      if (!fitsAbove && !fitsBelow) makeRoom(preferUp, box);
      box = bubble.getBoundingClientRect();
      keepBubbleVisible(box);
      box = bubble.getBoundingClientRect();
      const aboveOk = box.top - need >= visibleTop;
      const belowOk = box.bottom + need <= visibleBottom;
      let nextPlace: "up" | "down" | "side" = aboveOk ? "up" : belowOk ? "down" : preferUp ? "up" : "down";
      let top = nextPlace === "up" ? box.top - gap - height : box.bottom + gap;
      let left = self ? box.right - width : box.left;
      const sideLeft = box.left - gap - width;
      const sideRight = box.right + gap;
      const canSideLeft = sideLeft >= visibleLeft + gap;
      const canSideRight = sideRight + width <= visibleRight - gap;
      if (!aboveOk && !belowOk && (canSideLeft || canSideRight) && visibleBottom - visibleTop >= need) {
        nextPlace = "side";
        left = self && canSideLeft ? sideLeft : canSideRight ? sideRight : sideLeft;
        top = Math.min(Math.max(box.top, visibleTop), Math.max(visibleTop, visibleBottom - height));
      }
      left = Math.min(Math.max(left, visibleLeft + gap), Math.max(visibleLeft + gap, visibleRight - width - gap));
      if (nextPlace === "up") top = Math.min(top, box.top - gap - height);
      if (nextPlace === "down") top = Math.max(top, box.bottom + gap);
      if (top < visibleTop) top = visibleTop;
      if (top + height > visibleBottom) top = Math.max(visibleTop, visibleBottom - height);
      if (nextPlace !== "side" && top < box.bottom && top + height > box.top) {
        if (box.top - visibleTop >= visibleBottom - box.bottom) {
          nextPlace = "up";
          top = Math.max(visibleTop, box.top - gap - height);
        } else {
          nextPlace = "down";
          top = Math.min(visibleBottom - height, box.bottom + gap);
        }
      }
      setMenuPlace(nextPlace);
      setMenuBox({ top, left, width });
    };
    place();
    const frameId = window.requestAnimationFrame(place);
    const scroller = threadRef.current;
    scroller?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      window.cancelAnimationFrame(frameId);
      scroller?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [reactOpen, moreReacts]);

  useEffect(() => {
    if (!reactOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(".msg-react-bar")) return;
      const openMsg = document.getElementById(`msg-${reactOpen}`);
      if (openMsg?.contains(target) && target.closest(".msg-bubble, .msg-react-open, .msg-badge")) return;
      setReactOpen(null);
    };
    const timer = window.setTimeout(() => document.addEventListener("pointerdown", close), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", close);
    };
  }, [reactOpen]);

  useEffect(() => {
    syncDiscussionsFromLines(publicLines);
    if (surface === "global") markAllPostsSeen();
  }, [publicLines, surface]);

  useEffect(() => {
    if (!publicOn) return;
    let cancelled = false;
    void listCopies().then((copies) => {
      if (cancelled) return;
      for (const copy of copies) {
        if (roomFileUrls.current[copy.id] || !postedFile(copy.id)) continue;
        showCopy(copy.id, copy.mime, copy.name, copyBytes(copy));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [publicOn]);

  useEffect(() => {
    if (!publicOn) return;
    for (const line of publicLines) {
      const token = readFileToken(line.text) || filePost(line.text);
      if (token && token.kind !== "file" && !roomFiles[token.id]) void needCopy(token.id);
    }
  }, [publicOn, publicLines, roomFiles]);

  useEffect(() => {
    if (!publicOn) return;
    if (publicLinesRef.current.length === 0) {
      const kept = loadBoard().map((post) => ({
        id: post.id,
        peerId: post.self ? "self" : "kept",
        name: post.name,
        text: post.text,
        self: post.self === true,
        at: post.at,
        topic: post.topic,
        quote: post.reply ? { id: post.reply, name: post.replyName || "Discussion", text: post.replyText || "" } : undefined,
      }));
      if (kept.length) {
        publicLinesRef.current = kept;
        setPublicLines(kept);
      }
    }
    let cancelled = false;
    let leave: (() => Promise<void>) | null = null;
    let stopWatch: (() => void) | null = null;
    const resend: number[] = [];
    const dropped = new Set<string>();
    let link: { getPeers: () => Record<string, RTCPeerConnection> } | null = null;
    const noteProbe = (peerId: string, weight: number, reason: string) => {
      if (!peerId || dropped.has(peerId)) return;
      const next = judgePeer(peerId, weight);
      if (!next.quarantine) {
        setPublicFault(`Invalid traffic from one global chat peer is being dropped because ${reason}.`);
        return;
      }
      dropped.add(peerId);
      link?.getPeers()[peerId]?.close();
      const notice = `One global chat peer was disconnected because ${reason}. Private chats stay up.`;
      setPublicFault(notice);
      noteActivity({ kind: "connection", dir: "local", text: "Global Chat peer dropped", detail: reason });
    };
    void (async () => {
      const channel = await openChannel(PUBLIC_ROOM, PUBLIC_PASS);
      if (cancelled) return;
      publicKey.current = channel;
      const { joinPeerRoom, selfId } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      if (cancelled) return;
      selfIdRef.current = selfId;
      const room = joinPeerRoom({ appId: APP_ID, password: channel.password, rtcPolyfill: sealedPeerConnection() }, channel.roomId, "public");
      link = room;
      publicRoomRef.current = room;
      leave = () => room.leave();
      if (cancelled) {
        void room.leave();
        return;
      }
      const prior = publicHandoff.current;
      publicHandoff.current = null;
      if (prior) holdUntilPeerState(prior, () => room.getPeers?.() || {});
      const chat = room.makeAction<SealedMessage>("chat");
      publicSend.current = (payload, peerId) => ignorePeerDrop(chat.send(payload, peerId ? { target: peerId } : undefined)).then(() => undefined);
      const media = room.makeAction<{ id: string; i: number; n: number; b64: string; kind: RoomFileKind; mime: string; name: string }>("media");
      publicMediaSend.current = (part, peerId) => ignorePeerDrop(media.send(part, peerId ? { target: peerId } : undefined)).then(() => undefined);
      media.onMessage = (part) => {
        if (part) takeMediaRef.current(part);
      };
      const ask = room.makeAction<{ id: string }>("ask");
      publicAsk.current = (id) => ignorePeerDrop(ask.send({ id })).then(() => undefined);
      ask.onMessage = (part, context) => {
        if (part?.id) void serveCopyRef.current(part.id, context.peerId);
      };
      const names = room.makeAction<NameBlock>("names");
      const acks = room.makeAction<{ id: string }>("nameack");
      const takenNote = room.makeAction<{ name: string }>("nametaken");
      const shareChain = () => {
        for (const block of loadChain()) ignorePeerDrop(names.send(block));
      };
      const publishPeople = (next: Person[]) => {
        peopleRef.current = next;
        setPeople(next);
        setLiveNames(next.map((person) => person.name));
        window.localStorage.setItem("smooth-orion-public-names", JSON.stringify(next.map((person) => person.name).slice(0, 80)));
        window.dispatchEvent(new Event("orion-chain"));
      };
      const announce = () => {
        const key = publicKey.current?.key;
        const send = publicSend.current;
        if (!key || !send || !nameRef.current) return;
        const face = { device: deviceId(), ...(publicDisplay() ? { show: publicDisplay() } : {}), ...(prefsRef.current.photo ? { photo: prefsRef.current.photo } : {}) };
        ignorePeerDrop(sealNote({ name: nameRef.current, text: "", at: Date.now(), kind: "hello", ...face }, key).then((note) => send(note)));
      };
      announceRef.current = announce;
      const yieldName = async (blocked?: string) => {
        await relinquishLostName();
        if (blocked) setLiveNames([...peopleRef.current.map((person) => person.name), blocked]);
        const handle = linkGuestName() ? replaceLinkGuest() : (burnGuest(), ensureSmon());
        nameRef.current = handle;
        setSmon(handle);
        setOwned(Boolean(keptHandle()));
        window.dispatchEvent(new CustomEvent("orion-name", { detail: handle }));
        window.dispatchEvent(new Event("orion-chain"));
        announce();
      };
      const claimClash = (peerId: string, handle: string) => {
        if (!handle) return;
        const mine = nameRef.current;
        if (keptHandle() === handle) {
          if (mine === handle) ignorePeerDrop(takenNote.send({ name: handle }, { target: peerId }));
          return;
        }
        const prior = peopleRef.current.some((person) => person.id !== peerId && person.name === handle);
        if (mine !== handle && !prior) return;
        if (activeHolder(handle) || (mine === handle && selfIdRef.current > peerId)) {
          yieldName(handle);
          return;
        }
        ignorePeerDrop(takenNote.send({ name: handle }, { target: peerId }));
      };
      acks.onMessage = (data, context) => {
        if (!data || typeof data.id !== "string" || !context?.peerId) return;
        window.dispatchEvent(new CustomEvent("orion-name-ack", { detail: { id: data.id, peerId: context.peerId } }));
      };
      takenNote.onMessage = (data) => {
        const name = typeof data?.name === "string" ? smonHandle(data.name) : "";
        if (!name || name !== nameRef.current || keptHandle() === name) return;
        yieldName(name);
      };
      const applyNames = async (payload: NameBlock, context: { peerId: string }) => {
        if (classifyBlock(payload) === "invalid") {
          noteProbe(context?.peerId || "", 2, "it sent an invalid name record");
          return;
        }
        const added = acceptBlock(payload);
        const ids = added.map((block) => block.id);
        if (!ids.length && payload?.id && classifyBlock(payload) === "duplicate") ids.push(payload.id);
        if (context?.peerId) {
          for (const id of ids) ignorePeerDrop(acks.send({ id }, { target: context.peerId }));
        }
        if (!added.length) return;
        const lost = await relinquishLostName();
        const current = nameRef.current;
        const held = current ? activeHolder(current) : null;
        if (lost || (held && keptHandle() !== current)) yieldName(held?.name || lost?.name || current);
        else {
          const handle = ensureSmon();
          nameRef.current = handle;
          setSmon(handle);
          setOwned(Boolean(keptHandle()));
          window.dispatchEvent(new CustomEvent("orion-name", { detail: handle }));
          window.dispatchEvent(new Event("orion-chain"));
        }
        for (const block of added) ignorePeerDrop(names.send(block));
      };
      names.onMessage = applyNames;
      namesSend.current = (block) => {
        ignorePeerDrop(names.send(block));
      };
      shareChain();
      const hello = await sealNote({ name: nameRef.current || ensureSmon(), text: prefsRef.current.online && loadPrivacy().presence ? "" : "quiet", at: Date.now(), kind: "hello", device: deviceId(), ...(publicDisplay() ? { show: publicDisplay() } : {}), ...(prefsRef.current.photo ? { photo: prefsRef.current.photo } : {}) }, channel.key);
      if (!cancelled) await ignorePeerDrop(chat.send(hello));
      chat.onMessage = (data, context) => {
        const key = publicKey.current?.key;
        if (!key) return;
        if (dropped.has(context.peerId)) return;
        void openNote(data, key).then(async (message) => {
          if (!message) {
            noteProbe(context.peerId, 2, "a sealed message from it could not be opened");
            return;
          }
          const handle = smonHandle(message.name);
          if (message.photo) rememberPhotoRef.current(handle, message.photo);
          if (message.kind === "hello" || message.kind === "chat") {
            claimClash(context.peerId, handle);
            const next = peopleRef.current.filter((person) => person.id !== context.peerId);
            publishPeople([...next, { id: context.peerId, name: message.show || handle }]);
          }
          if (message.kind === "invite" && message.room && message.pass) {
            if (blockedRef.current[context.peerId]) {
              noteProbe(context.peerId, 1, "it sent an invite after this device blocked it");
              return;
            }
            if (message.room.startsWith("friends-")) {
              if (!message.pass.startsWith("p:") || message.pass.length < 40) return;
              if (message.text === "accept") {
                takeFriendKey(message.room, message.pass.slice(2));
                return;
              }
              if (message.text === "decline") {
                const prior = trustRef.current.bonds.find((item) => item.room === message.room);
                if (prior) {
                  const nextBook = putBond(trustRef.current, { ...prior, state: "declined", at: Date.now(), delivery: "sent" }, `${handle} declined the friend request`);
                  trustRef.current = nextBook;
                  setTrustBook(nextBook);
                  void saveTrust(nextBook);
                }
                return;
              }
              if (!allowFriendInvite({
                strangers: loadPrivacy().strangers,
                requests: prefsRef.current.requests,
                discover: trustRef.current.privacy.discover,
                isFriend: friendsRef.current.some((item) => item.name === handle || item.display === handle),
                isFollowed: followsPerson(handle) || followsPerson(message.show || ""),
                blocked: Boolean(blockedRef.current[context.peerId]) || blockedFriendsRef.current.some((item) => item.name === handle) || trustRef.current.bonds.some((item) => item.state === "blocked" && item.name === handle),
              })) return;
              setIncoming({ peerId: context.peerId, from: handle, show: message.show || "", room: message.room, pass: message.pass, via: "public" });
              const mark = await fingerprintOf(message.pass.slice(2));
              const nextBook = putBond(trustRef.current, { name: handle, display: message.show || handle, room: message.room, peer: message.pass.slice(2), fingerprint: mark.fingerprint, state: "incoming", at: Date.now(), delivery: "sent", messages: true, presence: true, via: context.peerId }, `Friend request from ${message.show || handle}`);
              trustRef.current = nextBook;
              setTrustBook(nextBook);
              void saveTrust(nextBook);
              pingRoomRef.current("invite", `${message.show || handle} sent a friend request`);
              return;
            }
            setIncoming({ peerId: context.peerId, from: handle, show: message.show || "", room: message.room, pass: message.pass, title: message.text });
            pingRoomRef.current("invite", `${handle} invited you to a private lobby`);
            return;
          }
          if (message.kind === "station") {
            if (handle !== smonHandle(nameRef.current) && isStationRef(message.text)) {
              const title = stationPostTitle("", message.text);
              rememberLine("public", {
                id: message.id || crypto.randomUUID(),
                peerId: context.peerId,
                name: handle,
                text: stationPostText(title, message.text),
                self: false,
                at: message.at,
                quote: { id: crypto.randomUUID(), name: "Discussion", text: title },
              });
            }
            return;
          }
          if (message.kind === "news") {
            const post = newsPost(message.text);
            if (!post) return;
            seenNews.current.add(post.id);
            rememberLine("public", { id: post.id, peerId: context.peerId, name: "newswire", text: message.text, self: false, at: message.at });
            pingRoomRef.current("public", `Breaking: ${post.title}`);
            return;
          }
          if (message.kind === "signal") {
            const gone = goneToken(message.text);
            if (gone) {
              takeGoneRef.current(gone, context.peerId, handle);
              return;
            }
            signalRef.current("public", handle, message.text);
            return;
          }
          if (message.kind === "board") {
            const posts = unpackBoard(message.text);
            const fresh = posts.filter((post) => !publicLinesRef.current.some((item) => item.id === post.id));
            if (!fresh.length) return;
            for (const post of fresh) {
              rememberTopic(post.id, post.topic);
              if (post.reply) rememberTopic(post.reply, post.topic);
            }
            const next = [...publicLinesRef.current, ...fresh.map((post) => ({
              id: post.id,
              peerId: context.peerId,
              name: post.name,
              text: showText(post.text),
              self: false,
              at: post.at,
              topic: post.topic,
              quote: post.reply ? { id: post.reply, name: post.replyName || "Discussion", text: post.replyText || "" } : undefined,
            }))].slice(-200);
            publicLinesRef.current = next;
            setPublicLines(next);
            mergeBoard(publicBoard(next));
            return;
          }
          if (message.kind !== "chat") return;
          if (blockedRef.current[context.peerId] || loadBlocks().includes(context.peerId)) return;
          if (message.id && publicLinesRef.current.some((item) => item.id === message.id)) return;
          if (rejectPublicBurst(context.peerId, message.text)) return;
          const heard = chosenTopic(message.topic || "");
          const line: Line = {
            id: message.id || crypto.randomUUID(),
            peerId: context.peerId,
            name: message.show || handle,
            who: handle,
            text: showText(message.text),
            self: false,
            at: Date.now(),
            topic: heard || undefined,
            quote: message.reply && message.replyText ? { id: message.reply, ...(() => { const parts = quoteParts(message.replyText); return { name: parts.name || handle, text: parts.text }; })() } : undefined,
          };
          if (heard) {
            rememberTopic(line.id, heard);
            if (line.quote?.id) rememberTopic(line.quote.id, heard);
          }
          const next = [...publicLinesRef.current.slice(-200), line];
          publicLinesRef.current = next;
          setPublicLines(next);
          notePublicTraffic(line);
          heardPeer.current.public = Date.now();
          setPublicPeers(Math.max(1, Object.keys(room.getPeers()).length));
          mergeBoard(publicBoard(next));
          if (tabRef.current !== "public") setUnread((current) => ({ ...current, public: current.public + 1 }));
          const packed = readNsfw(line.text);
          const adult = packed.marked || adultContent(packed.text);
          pingRoomRef.current("public", `${line.name}: ${filePost(line.text) ? "Sent a file" : loadPrivacy().filter && adult ? "NSFW post" : packed.text}`);
          standInReplyRef.current("public", line);
        });
      };
      const recount = () => setPublicPeers(Object.keys(room.getPeers()).length);
      const sharePosts = (peerId: string) => {
        const posts = loadBoard();
        if (!posts.length) return;
        void sealNote({ name: smonHandle(nameRef.current), text: packBoard(posts), at: Date.now(), kind: "board" }, channel.key).then((sealed) => {
          ignorePeerDrop(chat.send(sealed, { target: peerId }));
        });
      };
      room.onPeerJoin = (peerId?: string) => {
        recount();
        resend.push(window.setTimeout(recount, 400));
        if (peerId) {
          setLinkHealth((current) => current[peerId]?.state === "connected" ? current : { ...current, [peerId]: { state: "connecting", ms: null } });
          sharePosts(peerId);
        }
        shareChain();
        announce();
        resend.push(window.setTimeout(() => {
          shareChain();
          announce();
        }, 500));
      };
      room.onPeerLeave = (peerId) => {
        heardPeer.current.public = 0;
        recount();
        noteActivity({ kind: "connection", dir: "local", text: "Peer disconnected", detail: "Global Chat stayed open" });
        publishPeople(peopleRef.current.filter((person) => person.id !== peerId));
        setBlocked((current) => {
          if (!current[peerId]) return current;
          const next = { ...current };
          delete next[peerId];
          return next;
        });
        setMenu((current) => (current?.id === peerId ? null : current));
        setIncoming((current) => (current?.peerId === peerId ? null : current));
      };
      setPublicReady(true);
      noteActivity({ kind: "connection", dir: "out", text: "Global Chat connected", detail: "Public room ready on this device" });
      setPublicFault("");
      if (publicSignal !== "local") {
        const urls = signalingUrls("public");
        stopWatch = watchRelaySockets(urls, (open) => {
          if (cancelled) return;
          if (open) {
            setPublicReady(true);
            setPublicFault("");
            return;
          }
          setPublicReady(false);
          const ended = linkEndReason({ online: navigator.onLine, mode: publicSignal, relayOpen: false });
          setPublicFault(`${ended.happened} ${ended.recommend}`);
          noteActivity({ kind: "connection", dir: "local", text: "Relay did not connect", detail: "This room stayed open" });
        });
      }
    })().catch((error: unknown) => {
      if (!cancelled) {
        setPublicReady(false);
        setPublicFault(error instanceof Error && error.message === "Relay unavailable." ? "That relay did not connect. This room stayed open." : "Global chat could not open its own peer room.");
      }
    });
    return () => {
      cancelled = true;
      stopWatch?.();
      for (const timer of resend) window.clearTimeout(timer);
      if (publicOnNow.current && publicSignalNow.current !== publicSignal && leave) {
        const drop = leave;
        const peers = link;
        publicHandoff.current = { leave: () => drop(), peers: () => peers?.getPeers?.() || {} };
        return;
      }
      publicRoomRef.current = null;
      publicSend.current = null;
      publicMediaSend.current = null;
      publicAsk.current = null;
      namesSend.current = null;
      publicKey.current = null;
      peopleRef.current = [];
      setLiveNames([]);
      setPublicReady(false);
      setPublicPeers(0);
      void leave?.();
    };
  }, [publicOn, publicSignal, relayDraft, localJoin]);

  useEffect(() => {
    if (!streamOn || !isStationRef(streamStation)) return;
    let cancelled = false;
    let leave: (() => Promise<void>) | null = null;
    streamLinesRef.current = [];
    setStreamLines([]);
    for (const url of Object.values(streamGifUrls.current)) URL.revokeObjectURL(url);
    streamGifUrls.current = {};
    setStreamGifs({});
    const dropped = new Set<string>();
    let link: { getPeers: () => Record<string, RTCPeerConnection> } | null = null;
    const noteProbe = (peerId: string, weight: number) => {
      if (!peerId || dropped.has(peerId)) return;
      const next = judgePeer(peerId, weight);
      setPosture(next.quarantine ? "compromised" : next.posture === "probing" ? "probing" : "safe");
      if (!next.quarantine) {
        setFault("Invalid traffic from one peer is being dropped.");
        return;
      }
      dropped.add(peerId);
      link?.getPeers()[peerId]?.close();
      setFault("One peer was disconnected. The rest of the room stays up.");
    };
    void (async () => {
      const channel = await openChannel(`stream:${streamStation}`, STREAM_PASS);
      if (cancelled) return;
      streamKey.current = channel;
      const { joinPeerRoom } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      if (cancelled) return;
      const room = joinPeerRoom({ appId: APP_ID, password: channel.password, rtcPolyfill: sealedPeerConnection() }, channel.roomId);
      link = room;
      leave = () => room.leave();
      if (cancelled) {
        void room.leave();
        return;
      }
      const chat = room.makeAction<SealedMessage>("react");
      streamSend.current = (payload) => ignorePeerDrop(chat.send(payload)).then(() => undefined);
      const gif = room.makeAction<{ id: string; i: number; n: number; b64: string }>("gif");
      streamGifSend.current = (payload) => ignorePeerDrop(gif.send(payload)).then(() => undefined);
      const parts = new Map<string, { n: number; got: Map<number, string> }>();
      gif.onMessage = (data, context) => {
        if (context?.peerId && dropped.has(context.peerId)) return;
        const id = data?.id;
        const index = data?.i;
        const count = data?.n;
        const b64 = data?.b64;
        const blob = typeof id === "string" ? reactionGif(`gif:${id}`) : null;
        if (!blob || blob.kind !== "blob" || !Number.isInteger(index) || !Number.isInteger(count) || count < 1 || count > 40 || index < 0 || index >= count) {
          noteProbe(context?.peerId || "", 1);
          return;
        }
        if (typeof b64 !== "string" || b64.length > 16000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
          noteProbe(context?.peerId || "", 1);
          return;
        }
        let bucket = parts.get(blob.src);
        if (!bucket) {
          if (parts.size > 8) return;
          bucket = { n: count, got: new Map() };
          parts.set(blob.src, bucket);
        }
        if (bucket.n !== count) return;
        bucket.got.set(index, b64);
        if (bucket.got.size < count) return;
        parts.delete(blob.src);
        let binary = "";
        for (let piece = 0; piece < count; piece += 1) binary += atob(bucket.got.get(piece) || "");
        if (binary.length < 6 || binary.length > GIF_BYTES) return;
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        const head = String.fromCharCode(...bytes.subarray(0, 6));
        if (head !== "GIF87a" && head !== "GIF89a" || !gifEdge(bytes)) {
          noteProbe(context?.peerId || "", 2);
          return;
        }
        const url = URL.createObjectURL(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)], { type: "image/gif" }));
        const next = { ...streamGifUrls.current, [blob.src]: url };
        const keys = Object.keys(next);
        while (Object.keys(next).length > 12) {
          const drop = keys.shift();
          if (!drop || drop === blob.src || !next[drop]) break;
          URL.revokeObjectURL(next[drop]);
          delete next[drop];
        }
        if (streamGifUrls.current[blob.src]) URL.revokeObjectURL(streamGifUrls.current[blob.src]);
        streamGifUrls.current = next;
        setStreamGifs({ ...next });
      };
      chat.onMessage = (data, context) => {
        if (context?.peerId && dropped.has(context.peerId)) return;
        const key = streamKey.current?.key;
        if (!key) return;
        void openNote(data, key).then((message) => {
          if (!message) {
            noteProbe(context?.peerId || "", 2);
            return;
          }
          if (message.kind !== "chat") return;
          const line: Line = {
            id: crypto.randomUUID(),
            peerId: "stream",
            name: message.show || smonHandle(message.name),
            text: showText(message.text),
            self: false,
            at: typeof message.at === "number" && Number.isFinite(message.at) ? message.at : Date.now(),
          };
          const next = [...streamLinesRef.current.slice(-80), line];
          streamLinesRef.current = next;
          setStreamLines(next);
        });
      };
      setStreamReady(true);
    })().catch(() => {
      if (!cancelled) setStreamReady(false);
    });
    return () => {
      cancelled = true;
      streamSend.current = null;
      streamGifSend.current = null;
      streamKey.current = null;
      for (const url of Object.values(streamGifUrls.current)) URL.revokeObjectURL(url);
      streamGifUrls.current = {};
      setStreamGifs({});
      setStreamReady(false);
      void leave?.();
    };
  }, [streamOn, streamStation]);

  useEffect(() => {
    if (!streamOn) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 60_000;
      const current = streamLinesRef.current;
      const kept = current.filter((line) => !isReaction(line.text) || line.at > cutoff);
      if (kept.length === current.length) return;
      const still = new Set(kept.flatMap((line) => {
        const visual = reactionGif(line.text);
        return visual?.kind === "blob" ? [visual.src] : [];
      }));
      const urls = { ...streamGifUrls.current };
      for (const line of current) {
        if (!isReaction(line.text) || line.at > cutoff) continue;
        const visual = reactionGif(line.text);
        if (visual?.kind !== "blob" || still.has(visual.src) || !urls[visual.src]) continue;
        URL.revokeObjectURL(urls[visual.src]);
        delete urls[visual.src];
      }
      streamLinesRef.current = kept;
      streamGifUrls.current = urls;
      setStreamLines(kept);
      setStreamGifs(urls);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [streamOn]);

  useEffect(() => {
    if (!privateOn || !privateNet) return;
    const roomLabel = roomName.trim();
    const friendRoom = roomLabel.startsWith("friends-");
    const secret = secretRef.current;
    if (friendRoom ? roomLabel.length < 2 : roomLabel.length < 2 || secret.length < 8) return;
    let cancelled = false;
    const faceTimers: number[] = [];
    if (friendRoom) {
      const held = friendLinks.current.get(roomLabel);
      if (held) {
        friendLinks.current.delete(roomLabel);
        void held.leave();
      }
    }
    if (roomLabel.startsWith("friends-") || roomLabel.startsWith("room")) {
      void readChat(roomLabel).then((kept) => {
        if (cancelled) return;
        const live = privateLinesRef.current;
        const ids = new Set(live.map((line) => line.id));
        const merged = [...kept.filter((line) => !ids.has(line.id)).map((line) => ({ ...line, peerId: "kept" })), ...live].slice(-200);
        privateLinesRef.current = merged;
        setPrivateLines(merged);
      });
    }
    let leave: (() => Promise<void>) | null = null;
    let joined: CallMedia | null = null;
    void (async () => {
      const channel = friendRoom
        ? await (async () => {
            const friend = friendsRef.current.find((item) => item.room === roomLabel);
            if (!friend?.peer) {
              setPrivateReady(false);
              setFault("Waiting for your friend.");
              return null;
            }
            setPrivateReady(false);
            setFault("Waiting for your friend.");
            let bits = await friendChannelBits(friend.peer);
            while (!bits && !cancelled && roomNameRef.current === roomLabel) {
              await new Promise((resolve) => window.setTimeout(resolve, 700));
              bits = await friendChannelBits(friend.peer);
            }
            if (!bits || cancelled) return null;
            return openFriendChannel(roomLabel, bits);
          })()
        : await openChannel(roomLabel, secret);
      if (!channel) return;
      if (cancelled) return;
      privateKey.current = channel;
      const { joinPeerRoom, selfId } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      if (cancelled) return;
      selfIdRef.current = selfId;
      const room = joinPeerRoom({ appId: APP_ID, password: channel.password, rtcPolyfill: sealedPeerConnection() }, channel.roomId);
      joined = room;
      callRoomRef.current = room;
      const prior = privateHandoff.current;
      privateHandoff.current = null;
      if (prior) holdUntilPeerState(prior, () => room.getPeers?.() || {});
      room.onPeerStream = (stream: MediaStream) => {
        pendingRemote.current = stream;
        noteCallRef.current("The other person connected to the call.");
        setCallPhase((phase) => {
          if (phase === "outgoing" || phase === "live") {
            setRemoteCall(stream);
            return "live";
          }
          return phase;
        });
      };
      leave = () => room.leave();
      if (cancelled) {
        void room.leave();
        return;
      }
      const chat = room.makeAction<SealedMessage>("chat");
      privateSend.current = (payload, peerId) => ignorePeerDrop(chat.send(payload, peerId ? { target: peerId } : undefined)).then(() => undefined);
      const media = room.makeAction<{ id: string; i: number; n: number; b64: string; kind: RoomFileKind; mime: string; name: string }>("media");
      privateMediaSend.current = (part) => ignorePeerDrop(media.send(part)).then(() => undefined);
      media.onMessage = (part) => {
        if (part) takeMediaRef.current(part);
      };
      const hello = await sealNote({ name: smonHandle(nameRef.current), text: prefsRef.current.online ? "" : "quiet", at: Date.now(), kind: "hello", show: publicDisplay(), device: deviceId(), ...(prefsRef.current.photo ? { photo: prefsRef.current.photo } : {}) }, channel.key);
      if (!cancelled) await ignorePeerDrop(chat.send(hello));
      chat.onMessage = (data, context) => {
        const key = privateKey.current?.key;
        if (!key) return;
        void openNote(data, key).then((message) => {
          if (!message) return;
          const invitedRoom = message.room;
          const invitedPass = message.pass;
          if (message.kind === "invite" && invitedRoom?.startsWith("friends-") && invitedPass?.startsWith("p:") && invitedPass.length >= 40) {
            const handle = smonHandle(message.name);
            if (message.text === "accept") {
              takeFriendKey(invitedRoom, invitedPass.slice(2));
              return;
            }
            if (message.text === "decline") {
              const prior = trustRef.current.bonds.find((item) => item.room === invitedRoom);
              if (prior) {
                const nextBook = putBond(trustRef.current, { ...prior, state: "declined", at: Date.now(), delivery: "sent" }, `${handle} declined the friend request`);
                trustRef.current = nextBook;
                setTrustBook(nextBook);
                void saveTrust(nextBook);
              }
              return;
            }
            if (!allowFriendInvite({
              strangers: loadPrivacy().strangers,
              requests: prefsRef.current.requests,
              discover: trustRef.current.privacy.discover,
              isFriend: friendsRef.current.some((item) => item.name === handle || item.display === handle),
              isFollowed: followsPerson(handle) || followsPerson(message.show || ""),
              blocked: blockedFriendsRef.current.some((item) => item.name === handle) || trustRef.current.bonds.some((item) => item.state === "blocked" && item.name === handle),
            })) return;
            setIncoming({ peerId: context.peerId, from: handle, show: message.show || "", room: invitedRoom, pass: invitedPass, via: "room" });
            void fingerprintOf(invitedPass.slice(2)).then((mark) => {
              const nextBook = putBond(trustRef.current, { name: handle, display: message.show || handle, room: invitedRoom, peer: invitedPass.slice(2), fingerprint: mark.fingerprint, state: "incoming", at: Date.now(), delivery: "sent", messages: true, presence: true, via: context.peerId }, `Friend request from ${message.show || handle}`);
              trustRef.current = nextBook;
              setTrustBook(nextBook);
              void saveTrust(nextBook);
            });
            pingRoomRef.current("invite", `${message.show || handle} sent a friend request`);
            return;
          }
          if (message.kind === "invite" && message.room && message.pass && roomLabel.startsWith("friends-") && !message.room.startsWith("friends-")) {
            setIncoming({ peerId: context.peerId, from: smonHandle(message.name), show: message.show || "", room: message.room, pass: message.pass, title: message.text });
            setThreadOpen(true);
            return;
          }
          if (message.kind === "invite") return;
          if (message.kind === "signal" && message.text === "block" && !roomLabel.startsWith("friends-")) {
            const sender = smonHandle(message.name);
            setFault(`${message.show || sender} blocked you. You are no longer in this group.`);
            dropGroupRef.current(roomLabel);
            return;
          }
          if (message.kind === "signal" && (message.text === "unfriend" || message.text === "block") && roomLabel.startsWith("friends-")) {
            const current = friendsRef.current.find((item) => item.room === roomLabel);
            const sender = message.show || smonHandle(message.name);
            setFault(message.text === "block" ? `${sender} blocked you. You are no longer friends.` : `${sender} removed you. You are no longer friends.`);
            if (current) removeFriendRef.current(current, message.text === "block", true);
            return;
          }
          const handle = smonHandle(message.name);
          if (message.photo) rememberPhotoRef.current(handle, message.photo);
          if (message.show) noteDisplay(handle, message.show);
          if (message.kind === "hello" || message.kind === "chat") {
            setPrivatePeople((current) => {
              const next = current.filter((person) => person.id !== context.peerId);
              return [...next, { id: context.peerId, name: handle }];
            });
          }
          if (message.kind === "hello") return;
          if (message.kind === "close") {
            if (message.text === "delete") {
              const id = roomNameRef.current;
              markEnded(id);
              dropGroupRef.current(id);
              setFault("That group was deleted. An access key cannot bring it back.");
              return;
            }
            if (roleRef.current !== "creator" && message.name === hostRef.current) endLocalRef.current();
            return;
          }
          if (message.kind === "roster") {
            try {
              const body = JSON.parse(message.text) as { host?: unknown; roles?: Record<string, unknown> };
              if (typeof body.host !== "string" || !isKeptName(body.host)) return;
              const host = smonHandle(body.host);
              if (hostRef.current && smonHandle(hostRef.current) !== host) return;
              const sender = smonHandle(message.name);
              const trusted = sender === host || (grantsRef.current[sender] || []).includes("roles") || sender === smonHandle(nameRef.current);
              if (!trusted) return;
              hostRef.current = host;
              const next: Record<string, Privilege[]> = {};
              for (const [name, value] of Object.entries(body.roles || {})) {
                const handle = smonHandle(name);
                if (!handle || handle === host) continue;
                const list = value === "steward" ? ["invite" as Privilege] : Array.isArray(value) ? PRIVILEGES.filter((item) => value.includes(item)) : [];
                if (list.length) next[handle] = list;
              }
              setGrants(next);
            } catch {
              return;
            }
            return;
          }
          if (message.kind === "activity") {
            setActivities((current) => {
              const next = current.filter((item) => item.id !== context.peerId);
              if (!message.on || !message.text) return next;
              return [...next, { id: context.peerId, name: handle, text: showText(message.text) }];
            });
            return;
          }
          if (message.kind === "station") {
            if (handle !== smonHandle(nameRef.current)) onStationRef.current?.(message.text, handle);
            return;
          }
          if (message.kind === "signal") {
            if (message.text === "leave") {
              const sender = message.show || smonHandle(message.name);
              postNoticeRef.current(`${sender} left the group.`);
              setPrivatePeople((current) => current.filter((person) => smonHandle(person.name) !== smonHandle(message.name)));
              return;
            }
            if (message.text === "kick" || message.text.startsWith("kick:")) {
              const sender = message.show || smonHandle(message.name);
              const senderHandle = smonHandle(message.name);
              const allowed = senderHandle === smonHandle(hostRef.current) || (grantsRef.current[senderHandle] || []).includes("kick");
              const named = message.text.startsWith("kick:") ? smonHandle(message.text.slice(5)) : "";
              const me = smonHandle(nameRef.current);
              const mine = Boolean(named ? named === me : roleRef.current !== "creator");
              if (!allowed) return;
              if (mine && roleRef.current !== "creator") {
                const id = roomNameRef.current;
                setFault(`${sender} removed you from this group.`);
                if (id.startsWith("room")) dropGroupRef.current(id);
                return;
              }
              const who = named || "Someone";
              postNoticeRef.current(`${who} was removed by ${sender}.`);
              if (named) setPrivatePeople((current) => current.filter((person) => smonHandle(person.name) !== named));
              return;
            }
            signalPeerRef.current = context.peerId;
            callViaRef.current = "room";
            signalRef.current("private", handle, message.text);
            return;
          }
          if (message.kind !== "chat") return;
          const line: Line = {
            id: message.id || crypto.randomUUID(),
            peerId: context.peerId,
            name: message.show || handle,
            who: handle,
            text: showText(message.text),
            self: false,
            at: message.at || Date.now(),
            quote: message.reply && message.replyText ? { id: message.reply, ...(() => { const parts = quoteParts(message.replyText); return { name: parts.name || handle, text: parts.text }; })() } : undefined,
          };
          if (!rememberLine("private", line)) return;
          heardPeer.current.private = Date.now();
          setPrivatePeers((current) => Math.max(current, Object.keys(room.getPeers()).length, 1));
          if (tabRef.current !== "private" || !threadOpenRef.current) {
            setUnread((current) => ({ ...current, private: current.private + 1 }));
            const room = roomNameRef.current;
            if (room) setUnreadRooms((current) => ({ ...current, [room]: (current[room] || 0) + 1 }));
          }
          pingRoomRef.current("private", `${line.name}: ${line.text}`);
          standInReplyRef.current("private", line);
        });
      };
      const shareFace = () => {
        const photo = prefsRef.current.photo;
        if (!photo) return;
        ignorePeerDrop(sealNote({ name: smonHandle(nameRef.current), text: prefsRef.current.online ? "" : "quiet", at: Date.now(), kind: "hello", show: publicDisplay(), device: deviceId(), photo }, channel.key).then((sealed) => chat.send(sealed)));
      };
      room.onPeerJoin = (peerId?: string) => {
        if (peerId) setLinkHealth((current) => current[peerId]?.state === "connected" ? current : { ...current, [peerId]: { state: "connecting", ms: null } });
        const ids = Object.keys(room.getPeers());
        if (peerId && !ids.includes(peerId)) ids.push(peerId);
        privatePeerIds.current = ids;
        privatePeerCount.current = ids.length;
        setPrivatePeers(ids.length);
        faceTimers.push(window.setTimeout(() => {
          const later = Object.keys(room.getPeers());
          if (peerId && !later.includes(peerId)) later.push(peerId);
          privatePeerIds.current = later;
          privatePeerCount.current = later.length;
          setPrivatePeers(later.length);
        }, 400));
        shareFace();
        faceTimers.push(window.setTimeout(shareFace, 600));
        if (roomLabel.startsWith("friends-")) void flushFriendRef.current(roomLabel, channel.key, (payload) => ignorePeerDrop(chat.send(payload)).then(() => undefined), () => Object.keys(room.getPeers()).length);
      };
      room.onPeerLeave = (peerId) => {
        heardPeer.current.private = 0;
        privatePeerIds.current = Object.keys(room.getPeers()).filter((id) => id !== peerId);
        privatePeerCount.current = privatePeerIds.current.length;
        setPrivatePeers(privatePeerIds.current.length);
        setPrivatePeople((current) => current.filter((person) => person.id !== peerId));
        setMenu((current) => (current?.id === peerId ? null : current));
      };
      if (roomLabel.startsWith("friends-")) await flushFriendRef.current(roomLabel, channel.key, (payload) => ignorePeerDrop(chat.send(payload)).then(() => undefined), () => Object.keys(room.getPeers()).length);
      setPrivateReady(true);
      setFault("");
      pendingForwardFlush.current();
    })().catch((error: unknown) => {
      if (cancelled) return;
      secretRef.current = "";
      setPrivateReady(false);
      setPrivateOn(false);
      setPrivateRole(null);
      setFault(error instanceof Error && error.message === "Relay unavailable." ? "That relay did not connect. This room stayed open." : "Could not open that room.");
    });
    return () => {
      cancelled = true;
      for (const timer of faceTimers) window.clearTimeout(timer);
      if (privateOnNow.current && signalNow.current !== signal && leave && joined) {
        const drop = leave;
        const peers = joined;
        privateHandoff.current = { leave: () => drop(), peers: () => peers.getPeers?.() || {} };
        return;
      }
      callRoomRef.current = null;
      localCallRef.current?.getTracks().forEach((track) => track.stop());
      localCallRef.current = null;
      setLocalCall(null);
      setRemoteCall(null);
      privateSend.current = null;
      privateMediaSend.current = null;
      privateKey.current = null;
      setPrivateReady(false);
      heardPeer.current.private = 0;
      privatePeerCount.current = 0;
      privatePeerIds.current = [];
      setPrivatePeers(0);
      setCallKind(null);
      setCallAsk(null);
      setCallPhase(null);
      pendingRemote.current = null;
      callMediaRef.current = null;
      privateLinesRef.current = [];
      setPrivateLines([]);
      setActivities([]);
      void leave?.();
      queueMicrotask(() => connectFriendsRef.current());
    };
  }, [privateOn, privateNet, roomName, peerEpoch, signal, relayDraft, localJoin]);

  useEffect(() => {
    if (!privateReady) return;
    let stopped = false;
    const sendActivity = async () => {
      const channel = privateKey.current;
      const send = privateSend.current;
      if (!channel || !send || stopped) return;
      const on = shareRef.current;
      const text = on ? (activityRef.current || "In the studio").slice(0, 140) : "";
      const sealed = await sealNote({ name: smonHandle(nameRef.current), text, at: Date.now(), kind: "activity", on }, channel.key);
      if (!stopped) await send(sealed);
    };
    void sendActivity();
    if (!shareActivity) return;
    const timer = window.setInterval(() => void sendActivity(), 20000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [privateReady, shareActivity, activity]);

  useEffect(() => {
    if (!privateReady || privateRole !== "creator" || roomName.startsWith("friends-")) return;
    const channel = privateKey.current;
    const send = privateSend.current;
    if (!channel || !send) return;
    let stopped = false;
    const host = smonHandle(nameRef.current);
    hostRef.current = host;
    void sealNote({ name: host, text: JSON.stringify({ host, roles: grants }), at: Date.now(), kind: "roster" }, channel.key).then((sealed) => {
      if (!stopped) return send(sealed);
    });
    return () => {
      stopped = true;
    };
  }, [privateReady, privateRole, grants, roomName]);

  function publicBoard(lines: Line[]): BoardPost[] {
    return lines.slice(-40).map((line) => ({
      id: line.id,
      name: line.name,
      text: line.text,
      at: line.at,
      topic: line.topic || "general",
      self: line.self,
      reply: line.quote?.id || "",
      replyName: line.quote?.name || "",
      replyText: line.quote?.text || "",
    }));
  }

  function notePublicTraffic(line: Line) {
    const file = readFileToken(line.text);
    const dir = line.self ? "out" as const : "in" as const;
    if (file) {
      noteActivity({ kind: "upload", dir, text: `${dir === "out" ? "Sent" : "Received"} a ${file.kind}`, detail: `${line.name} · Global Chat` });
      return;
    }
    const post = Boolean(line.quote && (line.quote.name === "Discussion" || line.quote.name === "NSFW"));
    const excerpt = line.text.replace(/\s+/g, " ").trim().slice(0, 90);
    noteActivity({
      kind: post ? "post" : "message",
      dir,
      text: `${dir === "out" ? "Sent" : "Received"} ${post ? "post" : "message"}${line.name ? ` · ${line.name}` : ""}`,
      detail: excerpt || "Global Chat",
    });
  }

  function rememberLine(which: "public" | "private", line: Line) {
    const current = which === "public" ? publicLinesRef.current : privateLinesRef.current;
    if (current.some((item) => item.id === line.id)) return false;
    const next = [...current.slice(-200), line];
    if (which === "public") {
      publicLinesRef.current = next;
      setPublicLines(next);
      mergeBoard(publicBoard(next));
      notePublicTraffic(line);
      return true;
    }
    noteActivity({
      kind: readFileToken(line.text) ? "upload" : "message",
      dir: line.self ? "out" : "in",
      text: `${line.self ? "Sent" : "Received"} ${readFileToken(line.text) ? "file" : "message"}${line.name ? ` · ${line.name}` : ""}`,
      detail: line.text.replace(/\s+/g, " ").trim().slice(0, 90) || "Private chat",
    });
    privateLinesRef.current = next;
    setPrivateLines(next);
    const room = roomNameRef.current;
    if (room) setPreviews((current) => ({ ...current, [room]: { text: excerpt(line.text), at: line.at } }));
    if (!room.startsWith("friends-") && !room.startsWith("room")) return true;
    const kept: KeptLine[] = next.map((item) => ({ id: item.id, name: item.name, text: item.text, self: item.self, at: item.at, quote: item.quote, sent: item.self ? item.sent === true : undefined }));
    void keepChat(room, kept);
    return true;
  }

  function postNotice(text: string) {
    rememberLine("private", { id: crypto.randomUUID(), peerId: "room", name: "Group", text, self: false, at: Date.now() });
    setFault(text);
  }
  postNoticeRef.current = postNotice;

  async function deliver(which: "public" | "private", text: string, quote?: Quote | null, topic?: Topic) {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!clean) return false;
    if (which === "private" && !privateNetRef.current) {
      connectPrivate();
      setFault("Private chats are connecting. Send again in a moment.");
      return false;
    }
    if (which === "public" && !publicOn) {
      setPublicFault("Global chat is off.");
      return false;
    }
    if (which === "public") {
      const burst = rejectPublicBurst("self", clean);
      if (burst) {
        setPublicFault(burst === "duplicate" ? "That message was just sent." : "Slow down. Global Chat accepts 8 messages from you in 30 seconds.");
        return false;
      }
    }
    const channel = which === "public" ? publicKey.current : privateKey.current;
    const send = which === "public" ? publicSend.current : privateSend.current;
    const room = roomNameRef.current;
    const friendRoom = which === "private" && room.startsWith("friends-");
    const id = crypto.randomUUID();
    const handle = smonHandle(nameRef.current);
    const show = publicDisplay();
    const picked = chosenTopic(topic || "");
    const line: Line = { id, peerId: "self", name: show || handle, text: clean, self: true, at: Date.now(), quote: quote || undefined, sent: false, ...(picked ? { topic: picked } : {}) };
    const hidden = sealAddresses(clean, browserAddressKey().publicKey);
    const note = {
      name: handle,
      show,
      device: deviceId(),
      text: hidden,
      at: Date.now(),
      kind: "chat" as const,
      id,
      reply: quote?.id,
      replyText: quote ? `${quote.name}: ${quote.text}`.slice(0, 140) : "",
      ...(picked ? { topic: picked } : {}),
    };
    const friend = friendRoom ? friendsRef.current.find((item) => item.room === room) : undefined;
    const allowed = Boolean(friend && registeredFriend(friend));
    if ((!channel || !send) && !allowed) {
      if (!friendRoom) return false;
      rememberLine(which, line);
      connectFriendsRef.current();
      return true;
    }
    rememberLine(which, line);
    let reached = false;
    if (channel && send) {
      await send(await sealNote(note, channel.key));
      if (!friendRoom || privatePeerCount.current > 0) reached = true;
    }
    if (allowed && friend) {
      await ensureFriendDirect(friend);
      const direct = friendDirects.current.get(room);
      if (direct && registeredFriend(friend)) {
        await direct.send(await sealNote(note, direct.key));
        if (direct.peers() > 0) reached = true;
      }
    }
    if (!friendRoom || !reached) {
      if (friendRoom) connectFriendsRef.current();
      return friendRoom || reached;
    }
    const marked = privateLinesRef.current.map((item) => item.id === id ? { ...item, sent: true } : item);
    privateLinesRef.current = marked;
    setPrivateLines(marked);
    const history = await readChat(room);
    await keepChat(room, history.map((item) => item.id === id ? { ...item, sent: true } : item));
    if (channel && send) await flushFriendRef.current(room, channel.key, send, () => privatePeerCount.current);
    return true;
  }

  async function sendSignal(which: "public" | "private", text: string) {
    const channel = which === "public" ? publicKey.current : privateKey.current;
    const send = which === "public" ? publicSend.current : privateSend.current;
    if (!channel || !send) return;
    const sealed = await sealNote({ name: smonHandle(nameRef.current) || ensureSmon(), text, at: Date.now(), kind: "signal" }, channel.key);
    await send(sealed);
  }

  signalSendRef.current = sendSignal;
  signalRef.current = (which, name, text) => {
    if (text === "typing") {
      setTypers((current) => ({ ...current, [which]: current[which].includes(name) ? current[which] : [...current[which], name] }));
      const timerKey = `${which}:${name}`;
      window.clearTimeout(typeTimers.current[timerKey]);
      typeTimers.current[timerKey] = window.setTimeout(() => {
        setTypers((current) => ({ ...current, [which]: current[which].filter((person) => person !== name) }));
      }, 2800);
      return;
    }
    if (which === "private" && (text === "call:ask" || text === "call:ask:video" || text === "call:ask:audio")) {
      if (smonHandle(name) === smonHandle(nameRef.current)) return;
      const kind = text === "call:ask:audio" ? "audio" as const : "video" as const;
      const via = callViaRef.current;
      const peerId = signalPeerRef.current;
      setCallName(name);
      setCallAsk((current) => {
        const next = { name, kind, peerId, via };
        if (!current || current.name !== name) return next;
        const rank = { room: 3, direct: 2, link: 1 };
        return rank[via] > rank[current.via || "link"] ? next : current;
      });
      setCallPhase((phase) => (phase === "outgoing" || phase === "live" ? phase : "incoming"));
      return;
    }
    if (text === "call:accept" && which === "private") {
      setCallPhase("live");
      noteCallRef.current(`${name} connected to the call.`);
      if (pendingRemote.current) setRemoteCall(pendingRemote.current);
      return;
    }
    if (text === "call:end" && which === "private") {
      const stream = localCallRef.current;
      if (stream && callRoomRef.current) callRoomRef.current.removeStream(stream);
      stream?.getTracks().forEach((track) => track.stop());
      screenTrack.current?.stop();
      screenTrack.current = null;
      setSharing(false);
      localCallRef.current = null;
      setLocalCall(null);
      setRemoteCall(null);
      setCallKind(null);
      setCallAsk(null);
      setCallPhase(null);
      pendingRemote.current = null;
      callMediaRef.current = null;
      noteCallRef.current(`${name} disconnected from the call.`);
      return;
    }
    const mediaSignal = text.match(/^call:(mic|cam|screen):(on|off)$/);
    if (mediaSignal && which === "private") {
      const part = mediaSignal[1] === "mic" ? "microphone" : mediaSignal[1] === "cam" ? "camera" : "screen share";
      noteCallRef.current(mediaSignal[2] === "off" ? `${name} turned the ${part} off.` : `${name} turned the ${part} on.`);
      return;
    }
    if (text === "call:accept") return;
    const seen = text.match(/^seen:([0-9a-f-]{8,80})$/i);
    if (seen) {
      setSeenIds((current) => ({ ...current, [seen[1]]: true }));
      return;
    }
    const react = text.match(/^react:([0-9a-f-]{8,80}):(.+)$/);
    if (!react || !allowedReact(react[2])) return;
    const lineId = react[1];
    const emoji = react[2];
    setReactions((current) => {
      const bucket = { ...(current[lineId] || {}) };
      const already = (bucket[emoji] || []).includes(name);
      for (const key of Object.keys(bucket)) bucket[key] = (bucket[key] || []).filter((person) => person !== name);
      if (!already) bucket[emoji] = [...(bucket[emoji] || []), name];
      return { ...current, [lineId]: bucket };
    });
  };

  function noteCall(text: string) {
    setCallNotice(text);
    window.clearTimeout(callNoticeTimer.current);
    callNoticeTimer.current = window.setTimeout(() => setCallNotice(""), 7000);
  }
  noteCallRef.current = noteCall;

  useEffect(() => {
    let stopped = false;
    const roomsForChat = () => {
      const found: CallMedia[] = [];
      const add = (room: CallMedia | null | undefined) => {
        if (room?.getPeers && !found.includes(room)) found.push(room);
      };
      if (surface === "global" || tab === "public") add(publicRoomRef.current);
      else {
        add(callRoomRef.current);
        add(friendDirects.current.get(roomName)?.media);
        add(friendLinks.current.get(roomName)?.media);
      }
      return found;
    };
    const tick = async () => {
      const next: Record<string, { state: string; ms: number | null }> = {};
      for (const room of roomsForChat()) {
        const peers = room.getPeers?.() || {};
        for (const [id, pc] of Object.entries(peers)) {
          const state = pc.connectionState && pc.connectionState !== "new" ? pc.connectionState : pc.iceConnectionState;
          let ms = next[id]?.ms ?? null;
          try {
            const link = await readPeerLink(pc);
            if (link.rttMs != null) ms = link.rttMs;
          } catch {
            /* a closing peer can drop stats while the rest still measure */
          }
          if (ms == null && room.ping) {
            try {
              const ping = room.ping(id);
              ignorePeerDrop(ping);
              const sample = await Promise.race([
                ping,
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
              ]);
              if (typeof sample === "number" && Number.isFinite(sample)) ms = sample;
            } catch {
              /* ping is optional once stats or a later sample can fill RTT */
            }
          }
          if (stopped) return;
          next[id] = { state, ms };
        }
      }
      if (!stopped) setLinkHealth(next);
    };
    void tick();
    const timer = window.setInterval(() => void tick(), document.hidden ? 6000 : 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [surface, tab, publicReady, privateReady, publicPeers, privatePeers, roomName, privateOn]);

  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = localCall;
  }, [localCall]);

  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = callKind === "video" ? remoteCall : null;
    if (remoteAudio.current) remoteAudio.current.srcObject = callKind === "audio" ? remoteCall : null;
  }, [remoteCall, callKind]);

  useEffect(() => {
    const host = window as Window & { __orionPeerRoom?: () => CallMedia | null };
    host.__orionPeerRoom = () => publicRoomRef.current;
    return () => {
      delete host.__orionPeerRoom;
    };
  }, []);

  useEffect(() => {
    const applyPrefs = () => {
      const prefs = loadTranslatePrefs();
      setAutoTranslate(prefs.auto);
      setTranslateFrom(prefs.from);
      setTranslateTo(prefs.to);
    };
    const applyMainLang = () => {
      const prefs = loadTranslatePrefs();
      const lang = loadMainLang();
      if (lang && prefs.to !== lang) saveTranslatePrefs({ ...prefs, to: lang });
      else applyPrefs();
    };
    applyPrefs();
    window.addEventListener(LANG_EVENT, applyMainLang);
    window.addEventListener(TRANSLATE_EVENT, applyPrefs);
    return () => {
      window.removeEventListener(LANG_EVENT, applyMainLang);
      window.removeEventListener(TRANSLATE_EVENT, applyPrefs);
    };
  }, []);

  useEffect(() => {
    const recount = () => {
      const pub = publicRoomRef.current;
      if (pub?.getPeers) {
        let pubN = Object.keys(pub.getPeers()).length;
        if (peopleRef.current.length) pubN = Math.max(pubN, peopleRef.current.length);
        if (Date.now() - heardPeer.current.public < 4000) pubN = Math.max(pubN, 1);
        setPublicPeers(pubN);
      }
      const priv = callRoomRef.current;
      let n = priv?.getPeers ? Object.keys(priv.getPeers()).length : 0;
      const room = roomNameRef.current;
      if (room.startsWith("friends-")) {
        n = Math.max(n, friendDirects.current.get(room)?.peers() || 0, friendLinks.current.get(room)?.peers() || 0);
      }
      if (Date.now() - heardPeer.current.private < 4000) n = Math.max(n, 1);
      privatePeerCount.current = n;
      privatePeerIds.current = priv?.getPeers ? Object.keys(priv.getPeers()) : privatePeerIds.current;
      setPrivatePeers(n);
    };
    recount();
    const timer = window.setInterval(recount, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    roomNameRef.current = roomName;
    threadOpenRef.current = threadOpen;
    privateOnRef.current = privateOn;
  }, [roomName, threadOpen, privateOn]);

  useEffect(() => {
    setPinnedId(roomName ? loadPinned(roomName) : "");
    setStarredIds(roomName ? loadStarred(roomName) : []);
    setSelecting(false);
    setPickedIds([]);
    setReactOpen(null);
  }, [roomName]);

  const pendingForwardFlush = useRef(() => {});
  pendingForwardFlush.current = () => {
    const pending = pendingForward.current;
    if (!pending || roomNameRef.current !== pending.room) return;
    if (!privateSend.current || !privateKey.current) return;
    pendingForward.current = null;
    void deliver("private", pending.line.text).then((ok) => {
      if (!ok) setFault("The forwarded message could not reach that chat.");
    });
  };

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    const photo = prefs.photo;
    if (!photo) return;
    const note = { name: smonHandle(nameRef.current), text: prefs.online ? "" : "quiet", at: Date.now(), kind: "hello" as const, show: publicDisplay(), device: deviceId(), photo };
    for (const friend of friendsRef.current) {
      const link = friendLinks.current.get(friend.room);
      if (!link) continue;
      void sealNote(note, link.key).then((sealed) => link.send(sealed)).catch(() => undefined);
      const direct = friendDirects.current.get(friend.room);
      if (direct) void sealNote(note, direct.key).then((sealed) => direct.send(sealed)).catch(() => undefined);
    }
    if (publicKey.current && publicSend.current) {
      void sealNote(note, publicKey.current.key).then((sealed) => publicSend.current?.(sealed)).catch(() => undefined);
    }
    if (privateOnRef.current && privateKey.current && privateSend.current) {
      void sealNote(note, privateKey.current.key).then((sealed) => privateSend.current?.(sealed)).catch(() => undefined);
    }
  }, [prefs.photo, prefs.online, prefs.display]);

  useEffect(() => {
    const sync = () => setPrefs((current) => ({ ...current, display: publicDisplay() }));
    window.addEventListener(DISPLAY_EVENT, sync);
    return () => window.removeEventListener(DISPLAY_EVENT, sync);
  }, []);

  useEffect(() => {
    const onPrefs = (event: Event) => {
      const next = (event as CustomEvent<ChatPrefs>).detail;
      if (!next) return;
      prefsRef.current = next;
      setPrefs(next);
    };
    window.addEventListener("orion-chat-prefs", onPrefs);
    return () => window.removeEventListener("orion-chat-prefs", onPrefs);
  }, []);

  useEffect(() => {
    void (async () => {
      const stored = await loadFriends();
      await saveFriends(stored);
      const visible = dedupeFriends(stored.filter((item) => !item.blocked));
      blockedFriendsRef.current = dedupeFriends(stored.filter((item) => item.blocked));
      friendsRef.current = visible;
      setFriends(visible);
      if (visible.length + blockedFriendsRef.current.length !== stored.length) void saveFriends([...visible, ...blockedFriendsRef.current]);
      const storedGroups = await loadGroups();
      groupsRef.current = storedGroups;
      setGroups(storedGroups);
      setPrefs(loadPrefs());
      setPortraits(readPortraits());
      const trust = await loadTrust();
      trustRef.current = trust;
      setTrustBook(trust);
      connectFriendsRef.current();
      const next: Record<string, { text: string; at: number }> = {};
      for (const friend of visible) {
        const lines = await readChat(friend.room);
        const last = lines.at(-1);
        if (last) next[friend.room] = { text: excerpt(last.text), at: last.at };
      }
      for (const group of storedGroups) {
        const lines = await readChat(group.id);
        const last = lines.at(-1);
        if (last) next[group.id] = { text: excerpt(last.text), at: last.at };
      }
      setPreviews(next);
    })();
  }, []);

  useEffect(() => {
    if (!draft.trim()) return;
    const which = tabRef.current;
    const ready = which === "public" ? publicReady : privateReady;
    if (!ready || Date.now() - lastType.current < 2000) return;
    lastType.current = Date.now();
    signalSendRef.current(which, "typing");
  }, [draft, publicReady, privateReady]);

  useEffect(() => {
    const slot = document.querySelector(".room-slot");
    if (slot instanceof HTMLElement && slot.hidden) return;
    setUnread((current) => current[tab] === 0 ? current : { ...current, [tab]: 0 });
    const list = tab === "public" ? publicLines : privateLines;
    const channel = tab === "public" ? publicKey.current : privateKey.current;
    if (!channel || !prefsRef.current.receipts) return;
    for (const line of list) {
      if (line.self) continue;
      const key = `${tab}:${line.id}`;
      if (seenSent.current.has(key)) continue;
      seenSent.current.add(key);
      signalSendRef.current(tab, `seen:${line.id}`);
    }
  }, [tab, publicLines, privateLines]);

  useEffect(() => {
    if (!autoTranslate || tab !== "private") return;
    const target = preferredLang();
    if (translateTo !== target) setTranslateTo(target);
    for (const line of privateLines) {
      if (gloss[line.id]?.target === target) continue;
      if (newsPost(line.text)) continue;
      const plain = fileCaption(line.text);
      if (!plain) continue;
      const source = sourceForTranslate(plain, isTranslateLang(translateFrom) ? translateFrom : "en", target);
      if (!source || source === target) continue;
      const key = `${line.id}:${source}:${target}`;
      if (autoTranslateSeen.current.has(key)) continue;
      autoTranslateSeen.current.add(key);
      autoTranslateQueue.current = autoTranslateQueue.current.then(async () => {
        const ok = await translateLine(line.id, plain, source, target, true);
        if (!ok) autoTranslateSeen.current.delete(key);
      }).catch(() => { autoTranslateSeen.current.delete(key); });
    }
  }, [autoTranslate, tab, privateLines, gloss, translateTo, translateFrom]);

  function clearHeldFile() {
    setHeldFile((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  function flashOfflineImage() {
    setOfflineFlash(true);
    window.clearTimeout(offlineTimer.current);
    offlineTimer.current = window.setTimeout(() => setOfflineFlash(false), 1800);
  }

  async function sendHeldFile(which: "public" | "private") {
    if (!heldFile) return false;
    if (heldFile.mime.startsWith("image/") && deviceOffline()) {
      flashOfflineImage();
      return false;
    }
    const bytes = new Uint8Array(await heldFile.file.arrayBuffer());
    const caption = draft.replace(/\s+/g, " ").trim().slice(0, 470);
    const kind = heldFile.mime.startsWith("image/") ? "photo" : "file";
    const sent = await sendRoomFile(which, kind, bytes, heldFile.name, caption);
    if (!sent) return false;
    clearHeldFile();
    setDraft("");
    setQuoting(null);
    setFault("");
    return true;
  }

  async function sendPublic() {
    if (heldFile) {
      standInStreak.current = 0;
      standInHold.current = false;
      await sendHeldFile("public");
      return;
    }
    const text = draft.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) return;
    standInStreak.current = 0;
    standInHold.current = false;
    const sent = await deliver("public", text, quoting);
    if (sent) {
      setDraft("");
      setQuoting(null);
    }
  }

  async function sendPrivate() {
    if (heldFile) {
      standInStreak.current = 0;
      standInHold.current = false;
      await sendHeldFile("private");
      return;
    }
    const text = draft.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) return;
    standInStreak.current = 0;
    standInHold.current = false;
    const sent = await deliver("private", text, quoting);
    if (sent) {
      setDraft("");
      setQuoting(null);
    }
  }

  takeMediaRef.current = (part) => {
    if (!part || !/^[a-f0-9]{16}$/.test(part.id) || !Number.isInteger(part.i) || !Number.isInteger(part.n)) return;
    if (part.n < 1 || part.n > 200_000 || part.i < 0 || part.i >= part.n || typeof part.b64 !== "string" || part.b64.length > 12000) return;
    if (part.kind !== "photo" && part.kind !== "voice" && part.kind !== "file") return;
    const kind = part.kind as RoomFileKind;
    const name = attachName(typeof part.name === "string" ? part.name : kind);
    const bucket = mediaParts.current[part.id] || { bits: Array.from({ length: part.n }, () => ""), n: part.n, kind, mime: part.mime, name };
    if (bucket.n !== part.n || bucket.kind !== part.kind) return;
    bucket.bits[part.i] = part.b64;
    mediaParts.current[part.id] = bucket;
    if (bucket.bits.some((bit) => !bit)) return;
    delete mediaParts.current[part.id];
    let binary = "";
    try {
      binary = bucket.bits.map((bit) => atob(bit)).join("");
    } catch {
      setRejectedFiles((current) => ({ ...current, [part.id]: true }));
      setFault("Corrupt file rejected.");
      return;
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const check = inspectRoomFile(bytes, bucket.kind);
    if (!check.ok) {
      setRejectedFiles((current) => ({ ...current, [part.id]: true }));
      setFault(check.reason === "Corrupt file rejected." ? check.reason : "Corrupt file rejected.");
      return;
    }
    const cleaned = stripMediaMetadata(bytes, check.mime);
    const again = inspectRoomFile(cleaned, bucket.kind);
    if (!again.ok) {
      setRejectedFiles((current) => ({ ...current, [part.id]: true }));
      setFault("Corrupt file rejected.");
      return;
    }
    void filePlays(cleaned, again.mime).then((ok) => {
      if (!ok) {
        setRejectedFiles((current) => ({ ...current, [part.id]: true }));
        setFault("Corrupt file rejected.");
        return;
      }
      const body = cleaned.buffer.slice(cleaned.byteOffset, cleaned.byteOffset + cleaned.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([body], { type: roomBlobType(bucket.name, again.mime) }));
      const next = { ...roomFileUrls.current, [part.id]: { url, mime: again.mime, name: bucket.name, size: cleaned.length } };
      roomFileUrls.current = next;
      setRoomFiles(next);
      void saveCopy({ id: part.id, kind: bucket.kind, mime: again.mime, name: bucket.name, bytes: body, at: Date.now() });
      noteActivity({ kind: "upload", dir: "in", text: `Received ${bucket.kind} ${bucket.name}`, detail: `${cleaned.length} bytes` });
    });
  };

  async function sendRoomFile(which: "public" | "private", kind: RoomFileKind, bytes: Uint8Array, label: string, caption = "") {
    const incoming = inspectRoomFile(bytes, kind);
    if (!incoming.ok) {
      setFault(incoming.reason);
      return false;
    }
    bytes = stripMediaMetadata(bytes, incoming.mime);
    const check = inspectRoomFile(bytes, kind);
    if (!check.ok) {
      setFault(check.reason);
      return false;
    }
    if (!(await filePlays(bytes, check.mime))) {
      setFault("Corrupt file rejected.");
      return false;
    }
    const send = which === "public" ? publicMediaSend.current : privateMediaSend.current;
    if (!send && which !== "public") return false;
    if (which === "public" && !publicOn) return false;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const name = attachName(label);
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([body], { type: roomBlobType(name, check.mime) }));
    const next = { ...roomFileUrls.current, [id]: { url, mime: check.mime, name, size: bytes.length } };
    roomFileUrls.current = next;
    setRoomFiles(next);
    const slice = 9000;
    const count = Math.ceil(bytes.length / slice);
    if (send) {
      setTransfer({ name, sent: 0, total: bytes.length });
      try {
        for (let index = 0; index < count; index += 1) {
          const part = bytes.subarray(index * slice, Math.min(bytes.length, (index + 1) * slice));
          let binary = "";
          for (const byte of part) binary += String.fromCharCode(byte);
          await send({ id, i: index, n: count, b64: btoa(binary), kind, mime: check.mime, name });
          setTransfer({ name, sent: Math.min(bytes.length, (index + 1) * slice), total: bytes.length });
        }
      } finally {
        setTransfer(null);
      }
    }
    const token = `file:${id}:${kind}`;
    const note = caption.replace(/\s+/g, " ").trim().slice(0, Math.max(0, 499 - token.length));
    return deliver(which, note ? `${note} ${token}` : token, quoting);
  }

  function postedFile(id: string) {
    return publicLinesRef.current.some((line) => {
      const token = readFileToken(line.text) || filePost(line.text);
      if (!token || token.id !== id) return false;
      const gone = loadGone();
      return !gone.includes(line.id) && !(line.quote?.id && gone.includes(line.quote.id));
    });
  }

  function showCopy(id: string, mime: string, name: string, bytes: Uint8Array) {
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([body], { type: roomBlobType(name, mime) }));
    const prior = roomFileUrls.current[id];
    if (prior) URL.revokeObjectURL(prior.url);
    const next = { ...roomFileUrls.current, [id]: { url, mime, name, size: bytes.length } };
    roomFileUrls.current = next;
    setRoomFiles(next);
  }

  async function postCopySession(kind: RoomFileKind, bytes: Uint8Array, label: string, caption = "", topic?: Topic, quote?: Quote | null) {
    const incoming = inspectRoomFile(bytes, kind);
    if (!incoming.ok) {
      setPublicFault(incoming.reason);
      return false;
    }
    bytes = stripMediaMetadata(bytes, incoming.mime);
    const check = inspectRoomFile(bytes, kind);
    if (!check.ok) {
      setPublicFault(check.reason);
      return false;
    }
    if (!(await filePlays(bytes, check.mime))) {
      setPublicFault("Corrupt file rejected.");
      return false;
    }
    if (!publicOn) return false;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const name = attachName(label);
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const saved = await saveCopy({ id, kind, mime: check.mime, name, bytes: body, at: Date.now() });
    if (!saved) {
      setPublicFault("The copy session did not start. The original file was not shared.");
      return false;
    }
    showCopy(id, check.mime, name, bytes);
    const token = `file:${id}:${kind}`;
    const note = stripTrackingInText(caption).replace(/\s+/g, " ").trim().slice(0, Math.max(0, 499 - token.length));
    const sent = await deliver("public", note ? `${note} ${token}` : token, quote || null, topic);
    if (!sent) return false;
    noteActivity({ kind: "upload", dir: "out", text: `Sent ${kind} ${name}`, detail: `${bytes.byteLength} bytes` });
    const line = [...publicLinesRef.current].reverse().find((item) => item.self && item.text.endsWith(token));
    if (line && topic) {
      rememberTopic(line.id, topicOf(topic));
      if (line.quote?.id) rememberTopic(line.quote.id, topicOf(topic));
    }
    return true;
  }

  async function needCopy(id: string) {
    if (!/^[a-f0-9]{16}$/.test(id) || roomFileUrls.current[id]) return;
    const copy = await readCopy(id);
    if (copy) {
      showCopy(id, copy.mime, copy.name, copyBytes(copy));
      return;
    }
    if (askedFiles.current.has(id)) return;
    askedFiles.current.add(id);
    await publicAsk.current?.(id);
    window.setTimeout(() => askedFiles.current.delete(id), 4000);
  }

  async function retireOwnPost(id: string, fileId?: string) {
    markGone(id);
    if (fileId) {
      await dropCopy(fileId);
      const prior = roomFileUrls.current[fileId];
      if (prior) URL.revokeObjectURL(prior.url);
      const next = { ...roomFileUrls.current };
      delete next[fileId];
      roomFileUrls.current = next;
      setRoomFiles(next);
    }
    signalSendRef.current("public", `gone:${id}`);
  }

  serveCopyRef.current = async (id, peerId) => {
    if (!/^[a-f0-9]{16}$/.test(id) || !peerId || !postedFile(id)) return;
    const copy = await readCopy(id);
    const send = publicMediaSend.current;
    if (!copy || !send) return;
    const bytes = copyBytes(copy);
    const slice = 9000;
    const count = Math.ceil(bytes.length / slice);
    for (let index = 0; index < count; index += 1) {
      const part = bytes.subarray(index * slice, Math.min(bytes.length, (index + 1) * slice));
      let binary = "";
      for (const byte of part) binary += String.fromCharCode(byte);
      await send({ id, i: index, n: count, b64: btoa(binary), kind: copy.kind, mime: copy.mime, name: copy.name }, peerId);
    }
  };

  takeGoneRef.current = (id, peerId, name) => {
    const owner = publicLinesRef.current.find((line) => line.id === id || line.quote?.id === id);
    if (owner && !owner.self && owner.peerId !== "kept" && owner.peerId !== peerId) return;
    if (owner && owner.peerId === "kept" && owner.name && owner.name !== name) return;
    markGone(id);
    const token = owner ? (readFileToken(owner.text) || filePost(owner.text)) : null;
    if (token) {
      void dropCopy(token.id);
      const prior = roomFileUrls.current[token.id];
      if (prior) URL.revokeObjectURL(prior.url);
      const next = { ...roomFileUrls.current };
      delete next[token.id];
      roomFileUrls.current = next;
      setRoomFiles(next);
    }
    setPublicLines([...publicLinesRef.current]);
  };

  function rememberTranslate(next: { auto?: boolean; from?: string; to?: string }) {
    const saved = saveTranslatePrefs({
      auto: next.auto ?? autoTranslate,
      from: next.from || translateFrom,
      to: next.to || translateTo,
    });
    setAutoTranslate(saved.auto);
    setTranslateFrom(saved.from);
    setTranslateTo(saved.to);
    autoTranslateSeen.current.clear();
  }

  async function translateLine(id: string, text: string, source: string, target: string, quiet = false) {
    const plain = fileCaption(text) || text;
    const from = nllbCode(source);
    const to = nllbCode(target);
    if (!plain.trim() || !from || !to || from === to) return false;
    setGlossBusy(id);
    try {
      const translated = await translateRoomText(plain, from, to, () => {});
      if (!translated.trim()) return false;
      setGloss((current) => ({ ...current, [id]: { text: translated, target } }));
      return true;
    } catch (error) {
      if (!quiet) setFault(error instanceof Error && error.message ? error.message : "Translation failed.");
      return false;
    } finally {
      setGlossBusy("");
    }
  }

  function sendLocation() {
    const which = shareRoom();
    if (!which || !navigator.geolocation) {
      setFault("Location is not available.");
      return;
    }
    navigator.geolocation.getCurrentPosition((position) => {
      const text = `Location ${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`;
      void deliver(which, text);
    }, () => setFault("Location is not available."), { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 });
  }

  function shareRoom() {
    if (tab === "public") return publicReady && !nameCheck ? "public" as const : null;
    if (privateReady || (tab === "private" && privateOn && roomName.startsWith("friends-"))) return "private" as const;
    return null;
  }

  function dropHeld(held: HeldShot | null) {
    if (held) URL.revokeObjectURL(held.url);
  }

  function closeLens() {
    clipStop.current?.();
    clipStop.current = null;
    lensRef.current?.stream.getTracks().forEach((track) => track.stop());
    lensRef.current = null;
    dropHeld(shotRef.current);
    shotRef.current = null;
    setLens(null);
    setShot(null);
    setClipOn(false);
    setClipSecs(0);
    setShooting(false);
  }

  async function openCamera() {
    if (lensRef.current || voiceLab || voiceStop.current || callPhase) return;
    const which = shareRoom();
    if (!which || !navigator.mediaDevices?.getUserMedia) {
      setFault("The camera is not available.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment" } });
      const next: Lens = { stream, facing: "environment", mode: "photo" };
      lensRef.current = next;
      setLens(next);
      setShot(null);
      setShooting(true);
      setFault("");
    } catch {
      setFault("The camera is not available.");
    }
  }

  async function flipLens() {
    const current = lensRef.current;
    if (!current || clipOn) return;
    const facing = current.facing === "environment" ? "user" : "environment";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: current.mode === "clip",
        video: { facingMode: facing },
      });
      current.stream.getTracks().forEach((track) => track.stop());
      const next: Lens = { stream, facing, mode: current.mode };
      lensRef.current = next;
      setLens(next);
    } catch {
      setFault("The camera is not available.");
    }
  }

  async function chooseLensMode(mode: "photo" | "clip") {
    const current = lensRef.current;
    if (!current || clipOn || current.mode === mode) return;
    if (mode === "photo") {
      current.stream.getAudioTracks().forEach((track) => {
        current.stream.removeTrack(track);
        track.stop();
      });
      const next = { ...current, mode };
      lensRef.current = next;
      setLens(next);
      return;
    }
    try {
      const audio = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      audio.getAudioTracks().forEach((track) => current.stream.addTrack(track));
      const next = { ...current, mode: "clip" as const };
      lensRef.current = next;
      setLens(next);
    } catch {
      setFault("The microphone is not available for video.");
    }
  }

  async function snapPhoto() {
    const node = lensVideo.current;
    const which = shareRoom();
    if (!node || !which) return;
    if (deviceOffline()) {
      flashOfflineImage();
      return;
    }
    const width = node.videoWidth || 640;
    const height = node.videoHeight || 480;
    const scale = Math.min(1, 960 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      setFault("The camera is not available.");
      return;
    }
    context.drawImage(node, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/jpeg", 0.82));
    if (!blob) {
      setFault("The camera is not available.");
      return;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    dropHeld(shotRef.current);
    const held = { url: URL.createObjectURL(blob), bytes, kind: "photo" as const, name: "photo.jpg" };
    shotRef.current = held;
    setShot(held);
  }

  function recordClip() {
    const current = lensRef.current;
    if (!current || clipOn || current.mode !== "clip") return;
    const choices = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    const mime = typeof MediaRecorder !== "undefined" ? choices.find((item) => MediaRecorder.isTypeSupported(item)) || "" : "";
    if (!mime) {
      setFault("Video recording is not available on this device.");
      return;
    }
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(current.stream, { mimeType: mime, videoBitsPerSecond: 250_000, audioBitsPerSecond: 32_000 });
    } catch {
      setFault("Video recording is not available on this device.");
      return;
    }
    const parts: Blob[] = [];
    rec.ondataavailable = (event) => {
      if (event.data.size) parts.push(event.data);
    };
    rec.onstop = () => {
      if (!lensRef.current) return;
      const type = mime.split(";")[0];
      const blob = new Blob(parts, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      void blob.arrayBuffer().then((buffer) => {
        const bytes = new Uint8Array(buffer);
        if (bytes.length < 800) {
          setFault("Hold the record button a little longer.");
          return;
        }
        if (bytes.length > 2_000_000) {
          setFault("That video is too large for the room.");
          return;
        }
        dropHeld(shotRef.current);
        const held = { url: URL.createObjectURL(blob), bytes, kind: "file" as const, name: `clip.${ext}` };
        shotRef.current = held;
        setShot(held);
      });
    };
    rec.start(200);
    setClipOn(true);
    setClipSecs(0);
    const started = Date.now();
    const tick = window.setInterval(() => setClipSecs(Math.floor((Date.now() - started) / 1000)), 200);
    const cap = window.setTimeout(() => clipStop.current?.(), 12_000);
    clipStop.current = () => {
      window.clearInterval(tick);
      window.clearTimeout(cap);
      clipStop.current = null;
      setClipOn(false);
      if (rec.state !== "inactive") rec.stop();
    };
  }

  async function sendShot() {
    const held = shotRef.current;
    const which = shareRoom();
    if (!held || !which) return;
    if (held.kind === "photo" && deviceOffline()) {
      flashOfflineImage();
      return;
    }
    const sent = await sendRoomFile(which, held.kind, held.bytes, held.name);
    if (sent) {
      setFault("");
      closeLens();
    }
  }

  function closeVoice() {
    voiceReview.current = null;
    const stop = voiceStop.current;
    voiceStop.current = null;
    stop?.();
    dropHeld(voiceTakeRef.current);
    voiceTakeRef.current = null;
    setVoiceTake(null);
    setVoiceLab(false);
    setHearing(false);
    setVoiceSecs(0);
    setVoiceBars(Array(16).fill(4));
  }

  async function openVoice() {
    if (voiceLab || lensRef.current || callPhase) return;
    const which = shareRoom();
    if (!which || !navigator.mediaDevices?.getUserMedia) {
      setFault("The microphone is not available.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch {
      setFault("The microphone is not available.");
      return;
    }
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const mute = context.createGain();
    mute.gain.value = 0;
    const analyser = context.createAnalyser();
    analyser.fftSize = 64;
    const wave = new Uint8Array(analyser.frequencyBinCount);
    const chunks: Float32Array[] = [];
    let stopped = false;
    let frame = 0;
    processor.onaudioprocess = (event) => {
      if (!stopped) chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
    };
    source.connect(processor);
    source.connect(analyser);
    processor.connect(mute);
    mute.connect(context.destination);
    setVoiceLab(true);
    setHearing(true);
    setVoiceTake(null);
    setVoiceSecs(0);
    setFault("");
    const started = Date.now();
    const paint = () => {
      if (stopped) return;
      analyser.getByteFrequencyData(wave);
      const next = Array.from({ length: 16 }, (_, index) => 4 + Math.round((wave[index] || 0) / 255 * 28));
      setVoiceBars(next);
      setVoiceSecs(Math.min(20, (Date.now() - started) / 1000));
      frame = window.requestAnimationFrame(paint);
    };
    frame = window.requestAnimationFrame(paint);
    const timer = window.setTimeout(() => finish(false), 20_000);
    function finish(discard: boolean) {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      voiceStop.current = null;
      voiceReview.current = null;
      setHearing(false);
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      analyser.disconnect();
      mute.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      const rate = context.sampleRate || 48000;
      void context.close();
      if (discard) {
        setVoiceBars(Array(16).fill(4));
        return;
      }
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const samples = new Float32Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
      if (samples.length < rate * 0.2) {
        setFault("Hold the microphone a little longer.");
        setVoiceLab(false);
        return;
      }
      const bytes = encodeWav(samples, rate);
      const blob = new Blob([bytes], { type: "audio/wav" });
      dropHeld(voiceTakeRef.current);
      const held = { url: URL.createObjectURL(blob), bytes, kind: "voice" as const, name: "voice.wav" };
      voiceTakeRef.current = held;
      setVoiceTake(held);
      setVoiceBars(Array(16).fill(4));
    }
    voiceStop.current = () => finish(true);
    voiceReview.current = () => finish(false);
  }

  function keepVoice() {
    const review = voiceReview.current;
    voiceReview.current = null;
    review?.();
  }

  async function sendVoice() {
    const held = voiceTakeRef.current;
    const which = shareRoom();
    if (!held || !which) return;
    const sent = await sendRoomFile(which, "voice", held.bytes, held.name);
    if (sent) {
      setFault("");
      closeVoice();
    }
  }

  async function attachFile(file: File) {
    const which = shareRoom();
    if (!which) {
      setFault("Join the room before attaching a file.");
      return;
    }
    if (imageFile(file) && deviceOffline()) {
      flashOfflineImage();
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = inspectRoomFile(bytes, "file");
    if (!check.ok) {
      setFault(check.reason);
      return;
    }
    if (!(await filePlays(bytes, check.mime))) {
      setFault("Corrupt file rejected.");
      return;
    }
    const url = URL.createObjectURL(file);
    setHeldFile((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return { file, url, mime: check.mime, name: file.name || "file" };
    });
    setFault("");
  }

  useEffect(() => () => {
    voiceStop.current?.();
    clipStop.current?.();
    lensRef.current?.stream.getTracks().forEach((track) => track.stop());
    if (shotRef.current) URL.revokeObjectURL(shotRef.current.url);
    if (voiceTakeRef.current) URL.revokeObjectURL(voiceTakeRef.current.url);
    if (heldFile) URL.revokeObjectURL(heldFile.url);
  }, []);

  useEffect(() => {
    const node = lensVideo.current;
    const stream = lens?.stream;
    if (!node || !stream || shot) return;
    node.srcObject = stream;
    void node.play().catch(() => {});
    return () => {
      node.srcObject = null;
    };
  }, [lens, shot]);

  useEffect(() => {
    if (callPhase === "incoming" || (!remoteCall && callPhase !== "live")) {
      setCallSecs(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setCallSecs(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [callPhase, remoteCall]);

  useEffect(() => {
    let alive = true;
    void navigator.storage?.estimate?.().then((estimate) => {
      if (!alive) return;
      setStoreUse({ usage: estimate.usage || 0, quota: estimate.quota || 0 });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [transfer]);

  useEffect(() => {
    if (!publicReady) return;
    let stopped = false;
    const pull = async () => {
      let response: Response;
      try {
        response = await fetch("/api/news");
      } catch {
        return;
      }
      const body = response.ok ? await response.json().catch(() => null) : null;
      const headlines = Array.isArray(body?.headlines) ? body.headlines as Headline[] : [];
      const now = Date.now();
      for (const item of headlines) {
        if (!item || typeof item.id !== "string" || typeof item.title !== "string" || typeof item.url !== "string") continue;
        if (item.at < now - 3 * 60_000) {
          seenNews.current.add(item.id);
          continue;
        }
        if (item.at > now + 120_000 || seenNews.current.has(item.id)) continue;
        await new Promise((resolve) => window.setTimeout(resolve, Math.floor(Math.random() * 2000)));
        if (stopped || seenNews.current.has(item.id) || publicLinesRef.current.some((line) => line.id === item.id)) {
          seenNews.current.add(item.id);
          continue;
        }
        const channel = publicKey.current;
        const send = publicSend.current;
        if (!channel || !send) continue;
        seenNews.current.add(item.id);
        const text = JSON.stringify({ id: item.id, title: item.title, url: item.url, source: item.source || "BBC News" }).slice(0, 800);
        const sealed = await sealNote({ name: "newswire", text, at: item.at, kind: "news" }, channel.key);
        rememberLine("public", { id: item.id, peerId: "wire", name: "newswire", text, self: false, at: item.at });
        await send(sealed);
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 45000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [publicReady]);

  function toggleStandIn() {
    if (!standInRef.current && !modelReady) {
      setFault("Link a model in Account linking before auto reply.");
      window.dispatchEvent(new CustomEvent("orion-open", { detail: "linking" }));
      return;
    }
    const next = !standInRef.current;
    standInRef.current = next;
    standInHold.current = false;
    standInStreak.current = 0;
    setStandIn(next);
    if (next) setStandInNote(true);
    setFault("");
    window.localStorage.setItem(STAND_IN_KEY, next ? "1" : "0");
  }

  pingRoomRef.current = (which, body) => {
    if (which === "public" && !loadPostNotify()) return;
    if (which !== "public" && !roomNotifyRef.current && which !== "private") return;
    const slot = document.querySelector(".room-slot");
    const slotHidden = slot instanceof HTMLElement && slot.hidden;
    const otherRoom = which !== "invite" && (tabRef.current !== which || !threadOpenRef.current);
    if (!document.hidden && !slotHidden && !otherRoom) return;
    const friend = friendsRef.current.find((item) => item.room === roomNameRef.current);
    const title = which === "private" ? (friend?.display || friend?.name || "Chat") : which === "public" ? "Global chat" : "Chat";
    playChatSound(prefsRef.current.sound);
    const shell = (window as unknown as { SmoothOrion?: { notify?: (title: string, body: string) => void } }).SmoothOrion;
    if (shell?.notify) {
      shell.notify(title, body.slice(0, 180));
      return;
    }
    const allowed = which === "public" ? loadPostNotify() : roomNotifyRef.current;
    if (!allowed || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const note = new Notification(title, { body: body.slice(0, 180), tag: which === "public" ? "smooth-orion-post" : "smooth-orion-room" });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  };

  function toggleRoomNotify() {
    if (roomNotifyRef.current) {
      roomNotifyRef.current = false;
      setRoomNotify(false);
      window.localStorage.setItem(ROOM_NOTIFY, "off");
      return;
    }
    if (typeof Notification === "undefined") {
      setFault("This browser does not support room notifications.");
      return;
    }
    void Notification.requestPermission().then((result) => {
      const on = result === "granted";
      roomNotifyRef.current = on;
      setRoomNotify(on);
      window.localStorage.setItem(ROOM_NOTIFY, on ? "on" : "off");
      setFault(on ? "" : "Room notifications stay off until the browser allows them.");
    });
  }

  async function replyForUser(which: "public" | "private", line: Line) {
    if (!standInRef.current || standInHold.current || line.self) return;
    if (reactionGif(line.text) || filePost(line.text) || newsPost(line.text)) return;
    const me = smonHandle(nameRef.current);
    if (!me || line.name === me || !line.text.trim()) return;
    if (standInBusy.current) {
      standInQueued.current = { which, line };
      return;
    }
    if (standInStreak.current >= 20) {
      standInHold.current = true;
      setFault("Reply for me is paused. Send a message yourself, or turn it off and on.");
      return;
    }
    standInBusy.current = true;
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      if (!standInRef.current) return;
      const history = (which === "public" ? publicLinesRef : privateLinesRef).current.slice(-16);
      const messages = history.map((item) => ({
        role: item.self || item.name === me ? "assistant" : "user",
        content: item.self || item.name === me ? item.text : `${item.name}: ${item.text}`,
      }));
      if (messages.at(-1)?.role !== "user") return;
      const response = await fetch("/api/grok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "standin", name: me, messages }),
      });
      const payload = (await response.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!standInRef.current) return;
      if (!response.ok || !payload?.text) {
        standInHold.current = true;
        setFault(payload?.error || "The model could not reply for you.");
        return;
      }
      const sent = await deliver(which, payload.text);
      if (sent) {
        standInStreak.current += 1;
        setFault("");
      }
    } catch {
      standInHold.current = true;
      setFault("The model could not reply for you.");
    } finally {
      standInBusy.current = false;
      const queued = standInQueued.current;
      standInQueued.current = null;
      if (queued && standInRef.current && !standInHold.current) void replyForUser(queued.which, queued.line);
    }
  }

  standInReplyRef.current = (which, line) => {
    void replyForUser(which, line);
  };

  streamSayRef.current = (text) => {
    void sendReaction(text);
  };
  streamGifRef.current = (bytes) => {
    void shareGif(bytes);
  };
  streamConnectRef.current = () => connectStream();
  streamWatchRef.current = (id) => {
    if (!isStationRef(id) || id === streamStation) return;
    setStreamStation(id);
  };

  shareStationRef.current = (id: string, where: "public" | "private", caption = "", topic = "") => {
    if (!isStationRef(id)) return;
    if (where === "public") {
      const title = stationPostTitle(caption, id);
      const picked = chosenTopic(topic || "broadcast") || "broadcast";
      const text = stationPostText(title, id);
      void deliver("public", text, { id: crypto.randomUUID(), name: "Discussion", text: title }, picked).then((sent) => {
        if (!sent) return;
        const line = [...publicLinesRef.current].reverse().find((item) => item.self && item.text === text);
        if (!line) return;
        rememberTopic(line.id, picked);
        if (line.quote?.id) rememberTopic(line.quote.id, picked);
      });
      return;
    }
    const note = { name: smonHandle(nameRef.current) || ensureSmon(), text: id, at: Date.now(), kind: "station" as const };
    if (!privateReady || !privateSend.current || !privateKey.current) return;
    const send = privateSend.current;
    const key = privateKey.current.key;
    void sealNote(note, key).then((sealed) => send(sealed));
  };

  function openPrivate(name = roomName, pass = passphrase, created = true, title = "") {
    const label = name.trim();
    const secret = pass.trim();
    if (label.length < 2 || secret.length < 8) {
      setFault("Use a room name and a passphrase of 8 or more characters.");
      setTab("private");
      return;
    }
    if (!created && groupEnded(label)) {
      setFault("That group was deleted. An access key cannot bring it back.");
      setTab("private");
      return;
    }
    if (!label.startsWith("friends-")) {
      const known = groupsRef.current.find((item) => item.id === label);
      const shown = cleanDisplay(title) || known?.title || (label.startsWith("room") ? "Group" : cleanDisplay(label) || "Group");
      const creator = created || known?.creator === true;
      saveGroup({ id: label, title: shown, pass: secret, creator });
      setRoomRecovery(creator ? accessKey(label, secret, shown) : "");
    }
    setFault("");
    setRoomName(label);
    secretRef.current = secret;
    setPassphrase("");
    setPrivateRole(created ? "creator" : "member");
    hostRef.current = created ? smonHandle(nameRef.current) : "";
    setGrants({});
    setPrivatePeople([]);
    setPrivateOn(true);
    setTab("private");
  }

  function startGroup() {
    setNamingGroup(true);
    setJoinOpen(false);
    setGroupDraft("");
    setFault("");
    setThreadOpen(false);
  }

  function createGroup(event: FormEvent) {
    event.preventDefault();
    const title = cleanDisplay(groupDraft);
    if (!title) {
      setFault("Name the group with letters or numbers.");
      return;
    }
    const id = `room${freshSecret().slice(0, 8)}`;
    const secret = freshSecret();
    setNamingGroup(false);
    setGroupDraft("");
    setFault("");
    setJoinKey("");
    setPassphrase("");
    setDraft("");
    setShareActivity(false);
    setActivities([]);
    setPrivatePeople([]);
    setGrants({});
    setMenu(null);
    setKeyNote("");
    openPrivate(id, secret, true, title);
    setThreadOpen(true);
    const key = accessKey(id, secret, title);
    void navigator.clipboard.writeText(key).catch(() => undefined);
  }

  useEffect(() => {
    const onDash = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; id?: string }>).detail;
      if (detail?.action === "dm") {
        setNetwork(true);
        setTab("private");
        setThreadOpen(false);
      }
      if (detail?.action === "group") startGroup();
      if (detail?.action === "open-group" && detail.id) {
        void loadGroups().then((groups) => {
          const group = groups.find((item) => item.id === detail.id);
          if (!group) return;
          openPrivate(group.id, group.pass, group.creator === true, group.title);
          setThreadOpen(true);
        });
      }
    };
    window.addEventListener("orion-dash", onDash);
    return () => window.removeEventListener("orion-dash", onDash);
  });

  function closePrivate() {
    setShareActivity(false);
    secretRef.current = "";
    setPassphrase("");
    setDraft("");
    privateLinesRef.current = [];
    setPrivateLines([]);
    setActivities([]);
    setPrivatePeople([]);
    setGrants({});
    setPrivateRole(null);
    hostRef.current = "";
    setPrivateOn(false);
    setKeyNote("");
    setRoomRecovery("");
  }

  async function blockPerson(person: Person) {
    setBlocked((current) => ({ ...current, [person.id]: person.name }));
    setIncoming((current) => (current?.peerId === person.id ? null : current));
    setMenu(null);
    const friend = friendsRef.current.find((item) => sameName(item.name, person.name) && item.room.startsWith("friends-"));
    if (friend) {
      await removeFriend(friend, true);
      return;
    }
    const channel = privateKey.current;
    const send = privateSend.current;
    if (!channel || !send || !privateOnRef.current || roomNameRef.current.startsWith("friends-")) return;
    try {
      const sealed = await sealNote({ name: smonHandle(nameRef.current), show: publicDisplay(), text: "block", at: Date.now(), kind: "signal" }, channel.key);
      await send(sealed, person.id);
      setFault(`${person.name} is blocked and removed from this group.`);
    } catch {
      setFault(`${person.name} is blocked on this device.`);
    }
  }

  function unblockPerson(id: string) {
    setFault("");
    setBlocked((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    setMenu(null);
  }

  async function shareGif(bytes: Uint8Array) {
    const send = streamGifSend.current;
    if (!send || bytes.length < 6 || bytes.length > GIF_BYTES || nameCheckRef.current) return;
    const head = String.fromCharCode(...bytes.subarray(0, 6));
    if (head !== "GIF87a" && head !== "GIF89a" || !gifEdge(bytes)) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([body], { type: "image/gif" }));
    streamGifUrls.current = { ...streamGifUrls.current, [id]: url };
    setStreamGifs({ ...streamGifUrls.current });
    const slice = 9000;
    const count = Math.ceil(bytes.length / slice);
    for (let index = 0; index < count; index += 1) {
      const part = bytes.subarray(index * slice, Math.min(bytes.length, (index + 1) * slice));
      let binary = "";
      for (const byte of part) binary += String.fromCharCode(byte);
      await send({ id, i: index, n: count, b64: btoa(binary) });
    }
    await sendReaction(`gif:${id}`);
  }

  async function sendReaction(text: string) {
    const clean = reactionText(text);
    const visual = reactionGif(clean);
    const channel = streamKey.current;
    const send = streamSend.current;
    if (!clean || !channel || !send || nameCheckRef.current) return;
    const hidden = visual ? clean : sealAddresses(clean, browserAddressKey().publicKey);
    const sealed = await sealNote({ name: smonHandle(nameRef.current), show: publicDisplay(), device: deviceId(), text: hidden, at: Date.now(), kind: "chat" }, channel.key);
    const line: Line = { id: crypto.randomUUID(), peerId: "self", name: publicDisplay() || smonHandle(nameRef.current), text: clean, self: true, at: Date.now() };
    const next = [...streamLinesRef.current.slice(-80), line];
    streamLinesRef.current = next;
    setStreamLines(next);
    await send(sealed);
  }

  function connectStream() {
    if (!nameRef.current) {
      const kept = keptHandle();
      const choice = kept ? linkChoice(PUBLIC_LINK) : "";
      let handle = "";
      if (kept && choice === "kept") {
        clearLinkGuest();
        handle = kept;
        setNameCheck("");
        nameCheckRef.current = "";
      } else if (kept && choice === "guest") {
        handle = assignLinkGuest();
        setNameCheck("");
        nameCheckRef.current = "";
      } else if (kept) {
        handle = assignLinkGuest();
        setNameCheck(kept);
        nameCheckRef.current = kept;
      } else {
        handle = ensureSmon();
        setNameCheck("");
        nameCheckRef.current = "";
      }
      nameRef.current = handle;
      setSmon(handle);
      setOwned(Boolean(kept) && choice === "kept");
    }
    setStreamOn(true);
  }

  useEffect(() => {
    setListWidth(readPane("smooth-orion-chat-width", 220, 520, 300));
    setPeerWidth(readPane("smooth-orion-chat-peer", 220, 420, 280));
    setPeopleWidth(readPane("smooth-orion-chat-people", 180, 360, 240));
    if (window.matchMedia("(max-width: 1100px)").matches) setPeopleOpen(false);
    if (window.matchMedia("(max-width: 1180px)").matches) setPeerOpen(false);
    const closePeople = () => {
      if (window.matchMedia("(max-width: 1100px)").matches) setPeopleOpen(false);
    };
    window.addEventListener("resize", closePeople);
    return () => window.removeEventListener("resize", closePeople);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 720px) and (orientation: portrait)");
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    return () => {
      query.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
    };
  }, []);

  useEffect(() => {
    if (!autoPeer || surface !== "direct" || peerBoot.current) return;
    peerBoot.current = true;
    connectPrivate();
  }, [autoPeer, surface]);

  useEffect(() => {
    if (!privateNet) return;
    let cancelled = false;
    let leave: (() => Promise<void>) | null = null;
    let timer = 0;
    const seen = new Map<string, string>();
    const offered = new Set<string>();
    void (async () => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("smooth-orion-presence-v1"));
      const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (cancelled) return;
      const { joinPeerRoom } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      const room = joinPeerRoom({ appId: APP_ID, password: hex.slice(32), rtcPolyfill: sealedPeerConnection() }, hex.slice(0, 32));
      leave = () => room.leave();
      if (cancelled) {
        void room.leave();
        return;
      }
      const prior = presenceHandoff.current;
      presenceHandoff.current = null;
      if (prior) holdUntilPeerState(prior, () => room.getPeers?.() || {});
      const beacon = room.makeAction<{ peer: string; kem?: string; ct?: string; for?: string }>("friend-key");
      const announce = async () => {
        const key = await myFriendPublic();
        if (cancelled || !key) return;
        let kem = "";
        try { kem = myKemHex(); } catch { kem = ""; }
        await beacon.send({ peer: key, kem });
        for (const friend of friendsRef.current) {
          if (!friend.peer || friend.blocked) continue;
          const ct = await ourOffer(friend.peer);
          if (ct) await beacon.send({ peer: key, kem, ct, for: friend.peer });
        }
        connectFriendsRef.current();
      };
      beacon.onMessage = (data, context) => {
        const peer = typeof data?.peer === "string" ? data.peer : "";
        const id = context?.peerId;
        if (!peer || !id) return;
        if (typeof data?.kem === "string") rememberPeerKem(peer, data.kem);
        void myFriendPublic().then(async (mine) => {
          if (mine && data?.for === mine && typeof data.ct === "string") rememberTheirCt(peer, data.ct);
          const friend = friendsRef.current.find((item) => item.peer === peer && !item.blocked);
          if (!friend) return;
          seen.set(id, friend.name);
          const ct = await ourOffer(peer);
          if (ct && mine && !offered.has(peer)) {
            offered.add(peer);
            let kem = "";
            try { kem = myKemHex(); } catch { kem = ""; }
            ignorePeerDrop(beacon.send({ peer: mine, kem, ct, for: peer }));
          }
          ensureFriendRef.current(friend);
        });
      };
      room.onPeerJoin = () => { void announce(); };
      room.onPeerLeave = (peerId) => {
        const name = seen.get(peerId);
        seen.delete(peerId);
        if (name && ![...seen.values()].includes(name)) presenceNames.current.delete(name);
        refreshHereRef.current();
      };
      await announce();
      timer = window.setInterval(() => { void announce(); }, 15000);
    })();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (signalNow.current !== signal && leave) {
        const drop = leave;
        presenceHandoff.current = { leave: () => drop(), peers: () => ({}) };
        return;
      }
      presenceNames.current.clear();
      void leave?.();
      refreshHereRef.current();
    };
  }, [privateNet, signal]);

  useEffect(() => {
    const host = (window as Window & { SmoothOrion?: { setThreadOpen?: (open: boolean) => void } }).SmoothOrion;
    if (host && typeof host.setThreadOpen === "function") host.setThreadOpen(narrow && threadOpen);
    (window as Window & { smoothOrionBack?: () => boolean }).smoothOrionBack = () => {
      if (!(narrow && threadOpen)) return false;
      setThreadOpen(false);
      setPeopleOpen(false);
      return true;
    };
  }, [narrow, threadOpen]);

  function refreshFriendHere() {
    const names = new Set<string>();
    for (const friend of friendsRef.current) {
      if ((friendLinks.current.get(friend.room)?.peers() || 0) > 0 || (friendDirects.current.get(friend.room)?.peers() || 0) > 0) names.add(friend.name);
    }
    setFriendHere([...names]);
  }

  function connectPrivate() {
    if (!nameRef.current) {
      const kept = keptHandle();
      const handle = kept || ensureSmon();
      nameRef.current = handle;
      setSmon(handle);
      setOwned(Boolean(kept));
    }
    privateNetRef.current = true;
    setPrivateNet(true);
    connectFriendsRef.current();
  }

  function disconnectPrivate() {
    privateNetRef.current = false;
    presenceNames.current.clear();
    setPrivateNet(false);
    for (const [room, link] of friendLinks.current) {
      friendLinks.current.delete(room);
      void link.leave();
    }
    for (const [room, link] of friendDirects.current) {
      friendDirects.current.delete(room);
      void link.leave();
    }
    setFriendHere([]);
    setPrivateReady(false);
    privateSend.current = null;
    privateMediaSend.current = null;
    callRoomRef.current = null;
  }

  async function createMyRelay() {
    try {
      const response = await fetch("/api/relays", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ create: "personal" }) });
      const body = await response.json() as { created?: string; relays?: { id: string; name: string }[]; personal?: { local?: string; network?: string[]; running?: boolean } };
      const personal = body.personal;
      if (!response.ok || !personal?.running) {
        setRelayStatus("The relay did not start. This room stayed open.");
        return;
      }
      const address = personal.local || "ws://127.0.0.1:47832";
      const places = [{ label: "This computer", url: address }, ...(personal.network || []).map((url) => ({ label: "This network", url }))];
      const createdName = body.relays?.find((item) => item.id === body.created)?.name || "";
      setRelayAddresses(places);
      setRelayDraft(address);
      setCustomRelay(address);
      setRelayStatus(createdName ? `Relay created: ${createdName}.` : "Relay created.");
      setSignalMode("custom");
      setSignal("custom");
      setPeerEpoch((value) => value + 1);
    } catch {
      setRelayStatus("The relay did not start. This room stayed open.");
    }
  }

  function applyPersonal(body: { local?: string; network?: string[] }, status: string) {
    const address = body.local || "";
    if (!address) return;
    setRelayAddresses([{ label: "This computer", url: address }, ...(body.network || []).map((url) => ({ label: "This network", url }))]);
    setRelayDraft(address);
    setCustomRelay(address);
    setRelayStatus(status);
  }

  function applyJoin(result: JoinResult) {
    setRelayStatus(result.message);
    if (!result.ok || !result.url) return;
    if (result.kind === "local") {
      setSignalMode("local");
      setSignal("local");
      setLocalJoin(result.url);
      setLocalJoinUrl(result.url);
      setPeerEpoch((value) => value + 1);
      return;
    }
    setSignalMode("custom");
    setSignal("custom");
    setRelayDraft(result.url);
    setCustomRelay(result.url);
    setPeerEpoch((value) => value + 1);
  }

  async function refreshRelayAdmin(body: { local?: string; network?: string[] }) {
    if (!body.local) {
      if (signalNow.current === "custom") setRelayAddresses([]);
      else setLocalAddresses([]);
      return;
    }
    const places = [{ label: "This computer", url: body.local }, ...(body.network || []).map((url) => ({ label: "This network", url }))];
    if (signalNow.current === "custom") {
      setRelayAddresses(places);
      if (!relayDraft || relayDraft.startsWith("ws://127.0.0.1:47832")) {
        setRelayDraft(body.local);
        setCustomRelay(body.local);
      }
      return;
    }
    setLocalAddresses(places);
    if (!localJoin || localJoin.startsWith("ws://127.0.0.1:47831")) {
      setLocalJoin(body.local);
      setLocalJoinUrl(body.local);
    }
  }

  function connectPublic() {
    setPublicFault("");
    const kept = keptHandle();
    const choice = kept ? linkChoice(PUBLIC_LINK) : "";
    let handle = "";
    if (kept && choice === "kept") {
      clearLinkGuest();
      handle = kept;
      setNameCheck("");
      nameCheckRef.current = "";
    } else if (kept && choice === "guest") {
      handle = assignLinkGuest();
      setNameCheck("");
      nameCheckRef.current = "";
    } else if (kept) {
      handle = assignLinkGuest();
      setNameCheck(kept);
      nameCheckRef.current = kept;
    } else {
      handle = ensureSmon();
      setNameCheck("");
      nameCheckRef.current = "";
    }
    if (!privateNetRef.current) {
      nameRef.current = handle;
      setSmon(handle);
      setOwned(Boolean(kept) && choice === "kept");
    }
    setPublicOn(true);
    noteActivity({ kind: "connection", dir: "out", text: "Global Chat connect requested", detail: "This device asked to join" });
  }

  useEffect(() => {
    const onConnect = () => connectPublic();
    window.addEventListener("orion-public-connect", onConnect);
    return () => window.removeEventListener("orion-public-connect", onConnect);
  });

  function openPublicLink() {
    connectPublic();
  }

  function verifyKeptName() {
    const kept = nameCheckRef.current;
    if (!kept) return;
    const taken = connectedPeerHas(kept) || peopleRef.current.some((person) => person.name === smonHandle(kept));
    if (taken) {
      const guest = linkGuestName() || assignLinkGuest();
      nameRef.current = guest;
      setSmon(guest);
      setOwned(false);
      rememberLink(PUBLIC_LINK, "guest");
      setNameCheck("");
      nameCheckRef.current = "";
      setFault(`${kept} is already used on this link.`);
      announceRef.current?.();
      return;
    }
    clearLinkGuest();
    nameRef.current = kept;
    setSmon(kept);
    setOwned(true);
    rememberLink(PUBLIC_LINK, "kept");
    setNameCheck("");
    nameCheckRef.current = "";
    setFault("");
    announceRef.current?.();
  }

  function declineKeptName() {
    const guest = linkGuestName() || assignLinkGuest();
    nameRef.current = guest;
    setSmon(guest);
    setOwned(false);
    rememberLink(PUBLIC_LINK, "guest");
    setNameCheck("");
    nameCheckRef.current = "";
    setFault("");
    announceRef.current?.();
  }

  function disconnectPublic() {
    if (!privateNetRef.current && !keptHandle()) {
      burnGuest();
      nameRef.current = "";
      setSmon("");
    }
    setPeople([]);
    setBlocked({});
    setMenu(null);
    setIncoming(null);
    setPublicFault("");
    setNameCheck("");
    nameCheckRef.current = "";
    setPublicOn(false);
    noteActivity({ kind: "connection", dir: "local", text: "Global Chat disconnected", detail: "This device left the public room" });
  }

  async function endChannel() {
    if (roleRef.current !== "creator") return;
    const channel = privateKey.current;
    const send = privateSend.current;
    if (channel && send) {
      const sealed = await sealNote({ name: smonHandle(nameRef.current), text: "end", at: Date.now(), kind: "close" }, channel.key);
      await send(sealed);
    }
    closePrivate();
  }

  function heldPrivileges() {
    if (roleRef.current === "creator") return PRIVILEGES;
    return grantsRef.current[smonHandle(nameRef.current)] || [];
  }

  async function publishRoster(next: Record<string, Privilege[]>) {
    if (roleRef.current !== "creator" && !heldPrivileges().includes("roles")) return;
    const channel = privateKey.current;
    const send = privateSend.current;
    if (!channel || !send || !hostRef.current) return;
    const sealed = await sealNote({ name: smonHandle(nameRef.current), text: JSON.stringify({ host: hostRef.current, roles: next }), at: Date.now(), kind: "roster" }, channel.key);
    await send(sealed);
  }

  function togglePrivilege(person: Person, privilege: Privilege) {
    const mine = heldPrivileges();
    if (privilege === "roles" ? roleRef.current !== "creator" : !mine.includes("roles")) return;
    const handle = smonHandle(person.name);
    if (!handle || handle === smonHandle(hostRef.current)) return;
    setGrants((current) => {
      const list = new Set(current[handle] || []);
      if (list.has(privilege)) list.delete(privilege);
      else list.add(privilege);
      const next = { ...current, [handle]: [...list] };
      if (!next[handle].length) delete next[handle];
      void publishRoster(next);
      return next;
    });
  }

  function setAdmin(person: Person, on: boolean) {
    if (roleRef.current !== "creator") return;
    const handle = smonHandle(person.name);
    if (!handle || handle === smonHandle(hostRef.current)) return;
    setGrants((current) => {
      const next = { ...current };
      if (on) next[handle] = ["invite", "kick", "roles"];
      else delete next[handle];
      void publishRoster(next);
      return next;
    });
    setMenu(null);
  }

  function roleOf(personName: string) {
    const handle = smonHandle(personName);
    if (tab === "private" && !roomName.startsWith("friends-") && handle && handle === smonHandle(hostRef.current)) return "Creator";
    const held = grants[handle] || [];
    if (held.includes("roles")) return "Admin";
    if (held.length) return held.map((item) => PRIVILEGE_LABEL[item]).join(", ");
    return "Member";
  }

  function linkWord(id: string) {
    const row = linkHealth[id];
    if (!row) return "Active";
    if (row.state === "failed" || row.state === "disconnected" || row.state === "closed") return "Unstable";
    if (row.state === "connected" && row.ms != null) return row.ms < 400 ? `Stable · ${Math.round(row.ms)} ms` : `Slow · ${Math.round(row.ms)} ms`;
    if (row.state === "connected") return "Connected";
    if (row.state === "connecting" || row.state === "checking") return "Connecting";
    return row.state || "Active";
  }

  async function kickPerson(person: Person) {
    if (!heldPrivileges().includes("kick")) return;
    const handle = smonHandle(person.name);
    if (!handle || handle === smonHandle(hostRef.current)) {
      setFault("The creator stays in the group.");
      return;
    }
    const theirs = grantsRef.current[handle] || [];
    if (roleRef.current !== "creator" && (theirs.includes("kick") || theirs.includes("roles"))) {
      setFault("Only the creator can remove someone who has privileges.");
      return;
    }
    const channel = privateKey.current;
    const send = privateSend.current;
    if (!channel || !send) return;
    const sealed = await sealNote({ name: smonHandle(nameRef.current), show: publicDisplay(), text: `kick:${handle}`, at: Date.now(), kind: "signal" }, channel.key);
    await send(sealed);
    postNoticeRef.current(`${person.name} was removed by you.`);
    setPrivatePeople((current) => current.filter((item) => item.id !== person.id && smonHandle(item.name) !== handle));
    setMenu(null);
  }

  async function leaveGroup(group: KeptGroup) {
    if (roomNameRef.current === group.id && privateKey.current && privateSend.current) {
      try {
        const sealed = await sealNote({ name: smonHandle(nameRef.current), show: publicDisplay(), text: "leave", at: Date.now(), kind: "signal" }, privateKey.current.key);
        await privateSend.current(sealed);
      } catch {
        /* the local leave still happens */
      }
    }
    forgetGroup(group.id);
  }

  function noteSocial(text: string) {
    if (surface === "global") setPublicFault(text);
    else setFault(text);
  }

  async function invitePersonToGroup(person: Person, groupId: string) {
    const group = groupsRef.current.find((item) => item.id === groupId);
    if (!group || !group.pass.trim() || group.id.startsWith("friends-")) {
      noteSocial("That group has no access key on this device.");
      return;
    }
    if (group.creator !== true) {
      noteSocial("You can invite people to a group you created.");
      return;
    }
    const channel = publicKey.current;
    if (!channel || !publicSend.current) {
      noteSocial("Connect to global chat before inviting.");
      return;
    }
    const them = smonHandle(person.name);
    const listed = peopleRef.current.find((item) => smonHandle(item.name) === them);
    const target = listed?.id || person.id;
    if (!target || target === "self" || target === "kept") {
      noteSocial(`${person.name} is not in global chat, so the invite cannot be delivered.`);
      return;
    }
    if (blockedRef.current[target]) {
      noteSocial(`Unblock ${person.name} before inviting them.`);
      return;
    }
    try {
      const sealed = await sealNote(
        { name: smonHandle(nameRef.current), text: group.title, at: Date.now(), kind: "invite", room: group.id, pass: group.pass },
        channel.key,
      );
      await publicSend.current(sealed, target);
      noteSocial(`Invite sent to ${person.name} for ${group.title}.`);
    } catch {
      noteSocial("The group invite could not be sent.");
    }
  }

  async function invitePerson(person: Person) {
    if (!heldPrivileges().includes("invite")) {
      setFault("The creator has not given you invite access.");
      setMenu(null);
      return;
    }
    if (blockedRef.current[person.id]) {
      setFault(`Unblock ${person.name} before inviting them.`);
      setMenu(null);
      return;
    }
    const label = roomName.trim();
    const secret = secretRef.current;
    const group = groupsRef.current.find((item) => item.id === label);
    if (!privateOn || !group || !secret || label.startsWith("friends-")) {
      setFault("Open a group chat before inviting people. One group can include more than one person.");
      setMenu(null);
      setNamingGroup(true);
      return;
    }
    setFault("");
    const channel = publicKey.current;
    if (!channel || !publicSend.current) {
      setFault("Connect to global chat before inviting.");
      return;
    }
    const them = smonHandle(person.name);
    const listed = peopleRef.current.find((item) => smonHandle(item.name) === them);
    const target = listed?.id || (tabRef.current === "public" ? person.id : "");
    if (!target) {
      setFault(`${person.name} is not in global chat, so the invite cannot be delivered.`);
      setMenu(null);
      return;
    }
    const sealed = await sealNote(
      { name: smonHandle(nameRef.current), text: group.title, at: Date.now(), kind: "invite", room: label, pass: secret },
      channel.key,
    );
    await publicSend.current(sealed, target);
    const key = packKey(label, secret, group.title);
    setKeyNote(key);
    setMenu(null);
    setTab("private");
    try {
      await navigator.clipboard.writeText(key);
    } catch {
      setKeyNote(key);
    }
  }

  async function inviteFriend(friend: KeptFriend, intoId?: string) {
    const label = intoId || roomNameRef.current;
    const group = groupsRef.current.find((item) => item.id === label);
    const secret = (intoId ? group?.pass : secretRef.current) || "";
    const allowed = group?.creator === true || (label === roomNameRef.current && heldPrivileges().includes("invite"));
    if (!allowed) {
      setFault("You cannot invite people to that group.");
      return;
    }
    if (!group || !secret.trim() || label.startsWith("friends-")) {
      setFault("That group has no access key on this device.");
      return;
    }
    if (!friend.peer) {
      setFault(`${friend.display || friend.name} has no key on this device yet. A name is not enough to invite them.`);
      return;
    }
    await ensureFriendLink(friend);
    const link = friendLinks.current.get(friend.room);
    const peerId = link?.peerId() || "";
    if (!link || link.peers() < 1 || !peerId) {
      setFault(`${friend.display || friend.name} is not connected right now.`);
      return;
    }
    const sealed = await sealNote({
      name: smonHandle(nameRef.current),
      show: publicDisplay(),
      text: group.title,
      at: Date.now(),
      kind: "invite",
      room: group.id,
      pass: secret,
    }, link.key);
    await link.send(sealed, peerId);
    setFault("");
    setInvitePick("");
    setInviteOpen(false);
  }

  function commitFriends(visible: KeptFriend[]) {
    friendsRef.current = visible;
    setFriends(visible);
    void saveFriends([...visible, ...blockedFriendsRef.current]);
    window.dispatchEvent(new Event("orion-friends"));
  }

  function noteDisplay(username: string, show: string) {
    const label = show.trim();
    if (!label) return;
    const current = friendsRef.current;
    if (!current.some((item) => item.name === username && item.display !== label)) return;
    commitFriends(current.map((item) => (item.name === username ? { ...item, display: label } : item)));
  }

  function saveFriend(friend: KeptFriend) {
    const next = { ...friend, pass: friend.room.startsWith("friends-") ? "" : friend.pass };
    const key = next.name.trim().toLowerCase();
    commitFriends([next, ...friendsRef.current.filter((item) => item.room !== next.room && !sameName(item.name, key))].slice(0, 40));
  }

  function commitGroups(next: KeptGroup[]) {
    groupsRef.current = next;
    setGroups(next);
    void saveGroups(next);
  }

  function saveGroup(group: KeptGroup) {
    const next = { ...group, title: cleanDisplay(group.title) || "Group" };
    commitGroups([next, ...groupsRef.current.filter((item) => item.id !== next.id)].slice(0, 40));
  }

  function forgetGroup(id: string) {
    commitGroups(groupsRef.current.filter((item) => item.id !== id));
    dropChat(id);
    setPreviews((current) => {
      const copy = { ...current };
      delete copy[id];
      return copy;
    });
    setUnreadRooms((current) => {
      const copy = { ...current };
      delete copy[id];
      return copy;
    });
    setDeleteAsk(false);
    setGroupTools(false);
    setInviteOpen(false);
    if (roomNameRef.current === id) closePrivate();
  }
  dropGroupRef.current = forgetGroup;

  async function deleteGroup(group: KeptGroup) {
    if (!group.creator) {
      forgetGroup(group.id);
      return;
    }
    if (roomNameRef.current === group.id && privateKey.current && privateSend.current) {
      const sealed = await sealNote({ name: smonHandle(nameRef.current), text: "delete", at: Date.now(), kind: "close" }, privateKey.current.key);
      await privateSend.current(sealed);
    }
    markEnded(group.id);
    forgetGroup(group.id);
  }

  function takeFriendKey(room: string, peer: string) {
    if (!/^[A-Za-z0-9+/]{40,160}={0,2}$/.test(peer)) return;
    const current = friendsRef.current;
    if (!current.some((item) => item.room === room)) return;
    const prior = trustRef.current.bonds.find((item) => item.room === room && item.state === "accepted" && item.peer);
    if (prior && prior.peer !== peer) {
      const nextBook = putBond(trustRef.current, { ...prior, warn: peer }, `${prior.display} presented a different key. Trust was not moved.`);
      trustRef.current = nextBook;
      setTrustBook(nextBook);
      void saveTrust(nextBook);
      setFault("That friend presented a different key. The old trust still stands.");
      return;
    }
    commitFriends(current.map((item) => (item.room === room ? { ...item, peer, pass: "" } : item)));
    connectFriendsRef.current();
    if (roomNameRef.current === room) setPeerEpoch((value) => value + 1);
    void fingerprintOf(peer).then((mark) => {
      const friend = friendsRef.current.find((item) => item.room === room);
      const nextBook = putBond(trustRef.current, { name: friend?.name || prior?.name || "peer", display: friend?.display || prior?.display || "peer", room, peer, fingerprint: mark.fingerprint, state: "accepted", at: Date.now(), delivery: "sent", messages: true, presence: true }, `${friend?.display || prior?.display || "Your friend"} accepted the friend request.`);
      setFault(`${friend?.display || prior?.display || "Your friend"} accepted the friend request.`);
      trustRef.current = nextBook;
      setTrustBook(nextBook);
      void saveTrust(nextBook);
    });
  }

  useEffect(() => {
    if (!friendToken || !friendRoom) return;
    void loadFriends().then((rows) => {
      const friend = rows.find((item) => item.room === friendRoom && !item.blocked);
      if (!friend) return;
      openFriendRoom(friend);
      setThreadOpen(true);
    });
  }, [friendToken, friendRoom]);

  function openFriendRoom(friend: KeptFriend) {
    setFault(friend.peer ? "" : "Waiting for your friend.");
    setRoomName(friend.room);
    secretRef.current = "";
    setPassphrase("");
    setPrivateRole("creator");
    hostRef.current = smonHandle(nameRef.current);
    setGrants({});
    setPrivatePeople([]);
    setPrivateOn(true);
    setTab("private");
  }

  function rememberRemoved(friend: KeptFriend, block: boolean) {
    const prior = trustRef.current.bonds.find((item) => item.room === friend.room || item.name === friend.name);
    const nextBook = putBond(trustRef.current, {
      name: friend.name,
      display: friend.display || friend.name,
      room: friend.room,
      peer: prior?.peer || friend.peer || "",
      fingerprint: prior?.fingerprint || "",
      state: block ? "blocked" : "removed",
      at: Date.now(),
      delivery: "local",
      messages: false,
      presence: false,
    }, block ? `Blocked ${friend.display || friend.name}` : `Removed ${friend.display || friend.name}`);
    trustRef.current = nextBook;
    setTrustBook(nextBook);
    void saveTrust(nextBook);
  }

  async function removeFriend(friend: KeptFriend, block: boolean, silent = false) {
    if (!silent) {
      const note = { name: smonHandle(nameRef.current), text: block ? "block" : "unfriend", at: Date.now(), kind: "signal" as const };
      const link = friendLinks.current.get(friend.room);
      try {
        const direct = friendDirects.current.get(friend.room);
        if (link) {
          const sealed = await sealNote(note, link.key);
          await link.send(sealed);
        } else if (privateOnRef.current && roomNameRef.current === friend.room && privateKey.current && privateSend.current) {
          const sealed = await sealNote(note, privateKey.current.key);
          await privateSend.current(sealed);
        }
        if (direct) {
          const sealed = await sealNote(note, direct.key);
          await direct.send(sealed);
        }
      } catch {
        /* the local drop still happens if the other phone is already gone */
      }
    }
    presenceNames.current.delete(friend.name);
    const link = friendLinks.current.get(friend.room);
    if (link) {
      friendLinks.current.delete(friend.room);
      void link.leave();
    }
    const direct = friendDirects.current.get(friend.room);
    if (direct) {
      friendDirects.current.delete(friend.room);
      void direct.leave();
    }
    rememberRemoved(friend, block);
    if (!silent) setFault(block ? `${friend.display || friend.name} is blocked. You are no longer friends.` : `You are no longer friends with ${friend.display || friend.name}.`);
    if (block) blockedFriendsRef.current = [{ ...friend, blocked: true }, ...blockedFriendsRef.current.filter((item) => item.name !== friend.name)];
    commitFriends(friendsRef.current.filter((item) => item.room !== friend.room));
    dropChat(friend.room);
    setPreviews((current) => {
      const copy = { ...current };
      delete copy[friend.room];
      return copy;
    });
    if (roomNameRef.current === friend.room) closePrivate();
  }

  function deleteMessages(friend: KeptFriend) {
    dropChat(friend.room);
    setPreviews((current) => ({ ...current, [friend.room]: { text: "", at: 0 } }));
    if (roomNameRef.current !== friend.room) return;
    privateLinesRef.current = [];
    setPrivateLines([]);
  }

  function dropPrivateLines(ids: string[]) {
    const gone = new Set(ids);
    const next = privateLinesRef.current.filter((line) => !gone.has(line.id));
    privateLinesRef.current = next;
    setPrivateLines(next);
    const room = roomNameRef.current;
    if (room) {
      void keepChat(room, next.map((item) => ({ id: item.id, name: item.name, text: item.text, self: item.self, at: item.at, quote: item.quote, sent: item.self ? item.sent === true : undefined })));
      const last = next[next.length - 1];
      setPreviews((current) => ({ ...current, [room]: last ? { text: excerpt(last.text), at: last.at } : { text: "", at: 0 } }));
      if (pinnedId && gone.has(pinnedId)) {
        savePinned(room, "");
        setPinnedId("");
      }
    }
    setPickedIds([]);
    setSelecting(false);
    setDeleteIds([]);
    setReactOpen(null);
  }

  async function readyFriendPipe(friend: KeptFriend) {
    const start = Date.now();
    while (Date.now() - start < 2500) {
      const ready = friendDirects.current.get(friend.room) || friendLinks.current.get(friend.room);
      if (ready) return ready;
      const waiting = friendDirectStarting.current.has(friend.room) || friendLinkStarting.current.has(friend.room);
      if (!waiting) {
        await ensureFriendDirect(friend);
        await ensureFriendLink(friend);
        return friendDirects.current.get(friend.room) || friendLinks.current.get(friend.room) || null;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 80));
    }
    return friendDirects.current.get(friend.room) || friendLinks.current.get(friend.room) || null;
  }

  async function forwardToFriend(line: Line, friend: KeptFriend) {
    if (!registeredFriend(friend)) {
      setFault("That friend cannot receive a forwarded message.");
      return;
    }
    if (roomNameRef.current === friend.room && privateReady) {
      setForwardLine(null);
      setReactOpen(null);
      const sent = await deliver("private", line.text);
      if (!sent) setFault("The forwarded message could not reach that chat.");
      return;
    }
    const id = crypto.randomUUID();
    const handle = smonHandle(nameRef.current);
    const at = Date.now();
    const clean = line.text.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!clean) return;
    const history = await readChat(friend.room);
    await keepChat(friend.room, [...history, { id, name: publicDisplay() || handle, text: clean, self: true, at, sent: false }].slice(-200));
    setPreviews((current) => ({ ...current, [friend.room]: { text: excerpt(clean), at } }));
    setForwardLine(null);
    setReactOpen(null);
    const pipe = await readyFriendPipe(friend);
    if (!pipe) {
      connectFriendsRef.current();
      return;
    }
    try {
      const hidden = sealAddresses(clean, browserAddressKey().publicKey);
      await pipe.send(await sealNote({ name: handle, show: publicDisplay(), text: hidden, at, kind: "chat", id }, pipe.key));
      if (pipe.peers() > 0) {
        const kept = await readChat(friend.room);
        await keepChat(friend.room, kept.map((item) => item.id === id ? { ...item, sent: true } : item));
      }
    } catch {
      connectFriendsRef.current();
    }
  }

  function forwardToGroup(line: Line, group: KeptGroup) {
    setForwardLine(null);
    setReactOpen(null);
    if (roomNameRef.current === group.id && privateReady && privateSend.current) {
      void deliver("private", line.text);
      return;
    }
    pendingForward.current = { line, room: group.id };
    openPrivate(group.id, group.pass, group.creator === true, group.title);
  }

  function mediaFor(via: CallVia) {
    const room = roomNameRef.current;
    if (via === "direct") return friendDirects.current.get(room)?.media || null;
    if (via === "link") return friendLinks.current.get(room)?.media || null;
    return callRoomRef.current;
  }

  function connectedCall() {
    const friend = friendsRef.current.find((item) => item.room === roomNameRef.current);
    const name = friend?.display || friend?.name || privatePeople[0]?.name || "Friend";
    const ids = privatePeerIds.current;
    if (callRoomRef.current && (ids[0] || privatePeople[0])) {
      const listed = privatePeople.find((person) => ids.includes(person.id)) || privatePeople[0];
      const id = listed?.id || ids[0];
      if (id) return { id, name: listed?.name || name, via: "room" as const };
    }
    const direct = friend ? friendDirects.current.get(friend.room) : undefined;
    if (direct && direct.peers() > 0 && direct.peerId()) return { id: direct.peerId(), name, via: "direct" as const };
    const link = friend ? friendLinks.current.get(friend.room) : undefined;
    if (link && link.peers() > 0 && link.peerId()) return { id: link.peerId(), name, via: "link" as const };
    return null;
  }

  async function sendCallSignal(text: string) {
    void signalSendRef.current("private", text);
    const room = roomNameRef.current;
    if (!room.startsWith("friends-")) return;
    const friend = friendsRef.current.find((item) => item.room === room);
    if (!friend || !registeredFriend(friend)) return;
    const note = { name: smonHandle(nameRef.current) || ensureSmon(), text, at: Date.now(), kind: "signal" as const };
    for (const pipe of [friendDirects.current.get(room), friendLinks.current.get(room)]) {
      if (!pipe) continue;
      try {
        await pipe.send(await sealNote(note, pipe.key));
      } catch {
        continue;
      }
    }
  }

  function placeCall(kind: "audio" | "video") {
    if (tabRef.current !== "private" || !privateOnRef.current) return;
    const peer = connectedCall();
    if (!peer) {
      setFault("The other person is not connected yet.");
      return;
    }
    const media = mediaFor(peer.via);
    if (!media) {
      setFault("The other person is not connected yet.");
      return;
    }
    setFault("");
    setCallName(peer.name);
    setCallAsk(null);
    callViaRef.current = peer.via;
    callMediaRef.current = media;
    setCallPhase("outgoing");
    void sendCallSignal(kind === "audio" ? "call:ask:audio" : "call:ask:video");
    void beginCall(peer.id, kind);
  }

  async function requestFriend(person: Person) {
    const me = smonHandle(nameRef.current) || ensureSmon();
    const them = smonHandle(person.name);
    if (!them || them === me) {
      setMenu(null);
      return;
    }
    if (blockedRef.current[person.id]) {
      noteSocial(`Unblock ${person.name} before sending a friend request.`);
      setMenu(null);
      return;
    }
    const existing = friendsRef.current.find((item) => sameName(item.name, person.name) && item.room.startsWith("friends-"));
    if (existing?.peer) {
      setFault("");
      setMenu(null);
      openFriendRoom(existing);
      setThreadOpen(true);
      return;
    }
    const label = existing?.room || `friends-${freshSecret().slice(0, 6)}`;
    const mine = await myFriendPublic();
    const note = { name: me, show: publicDisplay(), text: "", at: Date.now(), kind: "invite" as const, room: label, pass: `p:${mine}` };
    const roomMate = tabRef.current === "private" && privateOnRef.current
      ? privatePeople.find((item) => item.id === person.id) || privatePeople.find((item) => sameName(item.name, person.name))
      : undefined;
    try {
      if (roomMate && privateKey.current && privateSend.current) {
        const sealed = await sealNote(note, privateKey.current.key);
        await privateSend.current(sealed, roomMate.id);
      } else {
        const channel = publicKey.current;
        if (!channel || !publicSend.current) {
          noteSocial("Connect to global chat before sending a friend request.");
          setMenu(null);
          return;
        }
        const listed = peopleRef.current.find((item) => smonHandle(item.name) === them);
        const target = listed?.id || (tabRef.current === "public" || surface === "global" ? person.id : "");
        if (!target) {
          noteSocial(`${person.name} is not in global chat, so the friend request cannot be delivered.`);
          setMenu(null);
          return;
        }
        if (blockedRef.current[target]) {
          noteSocial(`Unblock ${person.name} before sending a friend request.`);
          setMenu(null);
          return;
        }
        const sealed = await sealNote(note, channel.key);
        await publicSend.current(sealed, target);
      }
    } catch {
      noteSocial("The friend request could not be sent.");
      setMenu(null);
      return;
    }
    if (!existing) saveFriend({ name: person.name, display: person.name, room: label, pass: "", peer: "" });
    const outgoing = putBond(trustRef.current, { name: person.name, display: person.name, room: label, peer: "", fingerprint: "", state: "outgoing", at: Date.now(), delivery: "sent", messages: true, presence: true }, `Friend request sent to ${person.name}. Waiting for them to accept.`);
    trustRef.current = outgoing;
    setTrustBook(outgoing);
    void saveTrust(outgoing);
    setMenu(null);
    noteSocial(`Friend request sent to ${person.name}. Waiting for them to accept.`);
  }

  async function beginCall(peerId: string, kind: "audio" | "video") {
    const room = callMediaRef.current || callRoomRef.current;
    if (!room || tabRef.current !== "private" || !privateOnRef.current) {
      setFault("Open a private chat before starting a call.");
      setCallPhase(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" });
      localCallRef.current?.getTracks().forEach((track) => track.stop());
      screenTrack.current?.stop();
      screenTrack.current = null;
      setSharing(false);
      localCallRef.current = stream;
      setCallKind(kind);
      setCallMuted(false);
      setCallBlind(false);
      setLocalCall(stream);
      room.addStream(stream, { target: peerId });
    } catch {
      setCallPhase(null);
      setFault(kind === "video" ? "The camera or microphone is not available." : "The microphone is not available.");
    }
  }

  function toggleCallMic() {
    const next = !callMuted;
    localCallRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCallMuted(next);
    void sendCallSignal(next ? "call:mic:off" : "call:mic:on");
  }

  function toggleCallCam() {
    const next = !callBlind;
    localCallRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCallBlind(next);
    void sendCallSignal(next ? "call:cam:off" : "call:cam:on");
  }

  async function shareScreen() {
    const room = callMediaRef.current || callRoomRef.current;
    const local = localCallRef.current;
    const current = local?.getVideoTracks()[0];
    if (!room?.replaceTrack || !local || !current || callKind !== "video") {
      setFault("Start a video call before sharing the screen.");
      return;
    }
    if (screenTrack.current) {
      try {
        const camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        const next = camera.getVideoTracks()[0];
        if (!next) return;
        await Promise.all(room.replaceTrack(screenTrack.current, next) || []);
        local.removeTrack(screenTrack.current);
        screenTrack.current.stop();
        screenTrack.current = null;
        local.addTrack(next);
        setLocalCall(local);
        setSharing(false);
        void sendCallSignal("call:screen:off");
      } catch {
        setFault("The camera could not be restored.");
      }
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      await Promise.all(room.replaceTrack(current, track) || []);
      local.removeTrack(current);
      current.stop();
      local.addTrack(track);
      screenTrack.current = track;
      setLocalCall(local);
      setSharing(true);
      void sendCallSignal("call:screen:on");
      track.onended = () => {
        if (screenTrack.current === track) void shareScreen();
      };
    } catch {
      setFault("Screen sharing was not started.");
    }
  }

  function hangUp() {
    const stream = localCallRef.current;
    if (stream && callMediaRef.current) callMediaRef.current.removeStream(stream);
    if (stream && callRoomRef.current && callRoomRef.current !== callMediaRef.current) callRoomRef.current.removeStream(stream);
    stream?.getTracks().forEach((track) => track.stop());
    screenTrack.current?.stop();
    screenTrack.current = null;
    setSharing(false);
    localCallRef.current = null;
    setLocalCall(null);
    setRemoteCall(null);
    setCallMuted(false);
    setCallBlind(false);
    setCallSecs(0);
    setCallKind(null);
    setCallAsk(null);
    setCallPhase(null);
    pendingRemote.current = null;
    callMediaRef.current = null;
    void sendCallSignal("call:end");
  }

  async function flushFriend(room: string, key: CryptoKey, send: (payload: SealedMessage) => Promise<void>, peers: () => number) {
    if (peers() < 1) return;
    const history = await readChat(room);
    const pending = history.filter((item) => item.self && item.sent !== true).slice(-40);
    if (!pending.length) return;
    const done = new Set<string>();
    for (const line of pending) {
      const sealed = await sealNote({
        name: smonHandle(nameRef.current),
        show: publicDisplay(),
        text: line.text,
        at: line.at,
        kind: "chat",
        id: line.id,
      }, key);
      await send(sealed);
      done.add(line.id);
    }
    await keepChat(room, history.map((item) => done.has(item.id) ? { ...item, sent: true } : item));
    if (roomNameRef.current !== room) return;
    const marked = privateLinesRef.current.map((item) => done.has(item.id) ? { ...item, sent: true } : item);
    privateLinesRef.current = marked;
    setPrivateLines(marked);
  }

  function registeredFriend(friend: KeptFriend) {
    if (!friend.peer || friend.blocked || !friend.room.startsWith("friends-")) return false;
    const saved = friendsRef.current.find((item) => item.room === friend.room && item.peer === friend.peer && !item.blocked);
    if (!saved) return false;
    return !trustRef.current.bonds.some((item) => item.name === friend.name && (item.state === "blocked" || item.state === "removed"));
  }

  function takeFriendMessage(friend: KeptFriend, message: RoomNote) {
    if (!registeredFriend(friend)) return;
    if (message.photo) {
      rememberPhotoRef.current(message.name, message.photo);
      rememberPhotoRef.current(friend.name, message.photo);
    }
    if (message.kind === "signal" && (message.text === "unfriend" || message.text === "block")) {
      const current = friendsRef.current.find((item) => item.room === friend.room);
      const sender = message.show || friend.display || friend.name;
      setFault(message.text === "block" ? `${sender} blocked you. You are no longer friends.` : `${sender} removed you. You are no longer friends.`);
      if (current) removeFriendRef.current(current, message.text === "block", true);
      return;
    }
    if (message.kind === "signal") {
      signalRef.current("private", smonHandle(message.name) || friend.name, message.text);
      return;
    }
    if (message.kind !== "chat") return;
    const line: Line = {
      id: message.id || crypto.randomUUID(),
      peerId: "friend",
      name: message.show || smonHandle(message.name),
      who: smonHandle(message.name),
      text: showText(message.text),
      self: false,
      at: message.at || Date.now(),
      quote: message.reply && message.replyText ? { id: message.reply, ...(() => { const parts = quoteParts(message.replyText); return { name: parts.name || friend.name, text: parts.text }; })() } : undefined,
    };
    if (privateOnRef.current && roomNameRef.current === friend.room) {
      if (!rememberLine("private", line)) return;
      heardPeer.current.private = Date.now();
      setPrivatePeers((current) => Math.max(current, friendDirects.current.get(friend.room)?.peers() || 0, friendLinks.current.get(friend.room)?.peers() || 0, 1));
      pingRoomRef.current("private", `${line.name}: ${line.text}`);
      return;
    }
    void readChat(friend.room).then(async (history) => {
      if (history.some((item) => item.id === line.id)) return;
      await keepChat(friend.room, [...history, { id: line.id, name: line.name, text: line.text, self: false, at: line.at, quote: line.quote }].slice(-200));
      setPreviews((current) => ({ ...current, [friend.room]: { text: excerpt(line.text), at: line.at } }));
      setUnreadRooms((current) => ({ ...current, [friend.room]: (current[friend.room] || 0) + 1 }));
      pingRoomRef.current("private", `${line.name}: ${line.text}`);
    });
  }

  async function ensureFriendLink(friend: KeptFriend) {
    if (!privateNetRef.current) return;
    if (!friend.peer || !friend.room.startsWith("friends-")) return;
    const existing = friendLinks.current.get(friend.room);
    if (existing) {
      await flushFriend(friend.room, existing.key, existing.send, existing.peers);
      return;
    }
    if (friendLinkStarting.current.has(friend.room)) return;
    if (privateOnRef.current && roomNameRef.current === friend.room) return;
    friendLinkStarting.current.add(friend.room);
    try {
      const bits = await friendChannelBits(friend.peer);
      if (!bits || (privateOnRef.current && roomNameRef.current === friend.room)) return;
      const channel = await openFriendChannel(friend.room, bits);
      const { joinPeerRoom } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      const joined = joinPeerRoom({ appId: APP_ID, password: channel.password, rtcPolyfill: sealedPeerConnection() }, channel.roomId);
      const chat = joined.makeAction<SealedMessage>("chat");
      const peers = () => Object.keys(joined.getPeers()).length;
      const link = {
        key: channel.key,
        send: (payload: SealedMessage, peerId?: string) => ignorePeerDrop(chat.send(payload, peerId ? { target: peerId } : undefined)).then(() => undefined),
        leave: () => joined.leave(),
        peers,
        peerId: () => Object.keys(joined.getPeers())[0] || "",
        media: joined,
      };
      friendLinks.current.set(friend.room, link);
      refreshHereRef.current();
      joined.onPeerStream = (stream: MediaStream) => {
        if (roomNameRef.current !== friend.room) return;
        pendingRemote.current = stream;
        noteCallRef.current("The other person connected to the call.");
        setCallPhase((phase) => {
          if (phase === "outgoing" || phase === "live") {
            setRemoteCall(stream);
            return "live";
          }
          return phase;
        });
      };
      chat.onMessage = (data, context) => {
        signalPeerRef.current = context?.peerId || "";
        callViaRef.current = "link";
        void openNote(data, channel.key).then((message) => {
          if (!message) return;
          if (message.kind === "invite" && message.room && message.pass && !message.room.startsWith("friends-")) {
            setIncoming({ peerId: friend.room, from: smonHandle(message.name), show: message.show || friend.display || friend.name, room: message.room, pass: message.pass, title: message.text });
            setThreadOpen(true);
            return;
          }
          takeFriendMessage(friend, message);
        });
      };
      joined.onPeerJoin = () => {
        void flushFriend(friend.room, channel.key, link.send, peers);
        refreshHereRef.current();
      };
      joined.onPeerLeave = () => refreshHereRef.current();
      const hello = await sealNote({ name: smonHandle(nameRef.current), text: prefsRef.current.online ? "" : "quiet", at: Date.now(), kind: "hello", show: publicDisplay(), device: deviceId(), ...(prefsRef.current.photo ? { photo: prefsRef.current.photo } : {}) }, channel.key);
      await ignorePeerDrop(chat.send(hello));
      await flushFriend(friend.room, channel.key, link.send, peers);
    } finally {
      friendLinkStarting.current.delete(friend.room);
    }
  }

  async function ensureFriendDirect(friend: KeptFriend) {
    if (!privateNetRef.current) return;
    if (!registeredFriend(friend)) return;
    const existing = friendDirects.current.get(friend.room);
    if (existing) {
      await flushFriend(friend.room, existing.key, existing.send, existing.peers);
      return;
    }
    if (friendDirectStarting.current.has(friend.room)) return;
    friendDirectStarting.current.add(friend.room);
    try {
      const peer = friend.peer;
      if (!peer || !registeredFriend(friend)) return;
      const bits = await friendChannelBits(peer);
      if (!bits || !registeredFriend(friend)) return;
      const channel = await openFriendDirect(bits);
      const { joinPeerRoom } = await import("@/lib/peer-signal");
      const { sealedPeerConnection } = await import("@/lib/sealed-rtc");
      const joined = joinPeerRoom({ appId: APP_ID, password: channel.password, rtcPolyfill: sealedPeerConnection() }, channel.roomId);
      const chat = joined.makeAction<SealedMessage>("chat");
      const peers = () => Object.keys(joined.getPeers()).length;
      const link = {
        key: channel.key,
        send: (payload: SealedMessage, peerId?: string) => ignorePeerDrop(chat.send(payload, peerId ? { target: peerId } : undefined)).then(() => undefined),
        leave: () => joined.leave(),
        peers,
        peerId: () => Object.keys(joined.getPeers())[0] || "",
        media: joined,
      };
      if (!registeredFriend(friend)) {
        void joined.leave();
        return;
      }
      friendDirects.current.set(friend.room, link);
      refreshHereRef.current();
      joined.onPeerStream = (stream: MediaStream) => {
        if (roomNameRef.current !== friend.room) return;
        pendingRemote.current = stream;
        noteCallRef.current("The other person connected to the call.");
        setCallPhase((phase) => {
          if (phase === "outgoing" || phase === "live") {
            setRemoteCall(stream);
            return "live";
          }
          return phase;
        });
      };
      chat.onMessage = (data, context) => {
        signalPeerRef.current = context?.peerId || "";
        callViaRef.current = "direct";
        void openNote(data, channel.key).then((message) => {
          if (message) takeFriendMessage(friend, message);
        });
      };
      joined.onPeerJoin = () => {
        void flushFriend(friend.room, channel.key, link.send, peers);
        refreshHereRef.current();
      };
      joined.onPeerLeave = () => refreshHereRef.current();
      const hello = await sealNote({ name: smonHandle(nameRef.current), text: prefsRef.current.online ? "" : "quiet", at: Date.now(), kind: "hello", show: publicDisplay(), device: deviceId(), ...(prefsRef.current.photo ? { photo: prefsRef.current.photo } : {}) }, channel.key);
      await ignorePeerDrop(chat.send(hello));
      await flushFriend(friend.room, channel.key, link.send, peers);
    } finally {
      friendDirectStarting.current.delete(friend.room);
    }
  }

  function connectFriends() {
    if (!privateNetRef.current) return;
    for (const friend of friendsRef.current) {
      if (!friend.peer || !friend.room.startsWith("friends-")) continue;
      if (trustRef.current.bonds.some((item) => item.name === friend.name && (item.state === "blocked" || item.state === "removed"))) continue;
      void ensureFriendLink(friend);
      void ensureFriendDirect(friend);
    }
  }

  function rememberPhoto(name: string, photo: string) {
    const shot = portraitPhoto(photo);
    const handle = smonHandle(name);
    if (!shot || !handle) return;
    setPortraits((current) => {
      if (current[handle] === shot) return current;
      const next = { ...current, [handle]: shot };
      const keys = Object.keys(next);
      while (keys.length > 40) {
        const oldest = keys.shift();
        if (oldest) delete next[oldest];
      }
      window.localStorage.setItem("smooth-orion-portraits", JSON.stringify(next));
      window.dispatchEvent(new Event("orion-portraits"));
      return next;
    });
  }

  flushFriendRef.current = flushFriend;
  connectFriendsRef.current = connectFriends;
  ensureFriendRef.current = (friend) => { void ensureFriendLink(friend); void ensureFriendDirect(friend); };

  useEffect(() => {
    if (signalBoot.current) {
      signalBoot.current = false;
      return;
    }
    const keep = (map: Map<string, FriendPipe>, previous: Map<string, FriendPipe>, restore: boolean) => {
      for (const [roomId, pipe] of [...previous.entries()]) {
        const next = map.get(roomId);
        const peers = next?.media.getPeers;
        if (!peers) {
          if (restore && !map.has(roomId)) map.set(roomId, pipe);
          continue;
        }
        previous.delete(roomId);
        holdUntilPeerState({ leave: () => pipe.leave(), peers: () => pipe.media.getPeers?.() || {} }, () => peers());
      }
    };
    const links = new Map(friendLinks.current);
    const directs = new Map(friendDirects.current);
    friendLinks.current.clear();
    friendDirects.current.clear();
    for (const roomId of new Set([...links.keys(), ...directs.keys()])) {
      const friend = friendsRef.current.find((item) => item.room === roomId);
      if (!friend) {
        void links.get(roomId)?.leave();
        void directs.get(roomId)?.leave();
        continue;
      }
      ensureFriendRef.current(friend);
    }
    const watch = window.setInterval(() => {
      keep(friendLinks.current, links, false);
      keep(friendDirects.current, directs, false);
    }, 300);
    const stop = window.setTimeout(() => {
      window.clearInterval(watch);
      keep(friendLinks.current, links, true);
      keep(friendDirects.current, directs, true);
    }, 8000);
    return () => {
      window.clearInterval(watch);
      window.clearTimeout(stop);
    };
  }, [signal]);
  refreshHereRef.current = refreshFriendHere;
  removeFriendRef.current = (friend, block, silent) => { void removeFriend(friend, block, silent); };
  rememberPhotoRef.current = rememberPhoto;

  async function copyFingerprint(value: string) {
    const text = value.trim();
    if (!text) {
      setCopiedPrint(false);
      setFault("There is no fingerprint to copy.");
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      copied = document.execCommand("copy");
      area.remove();
    }
    if (!copied) {
      setCopiedPrint(false);
      setFault("The fingerprint could not be copied.");
      return;
    }
    setFault("");
    setCopiedPrint(true);
    if (copyPrintTimer.current) window.clearTimeout(copyPrintTimer.current);
    copyPrintTimer.current = window.setTimeout(() => setCopiedPrint(false), 2000);
  }

  async function copyKey() {
    const secret = secretRef.current;
    const label = roomName.trim();
    if (!secret || label.length < 2) return;
    const title = groupsRef.current.find((item) => item.id === label)?.title || "";
    const key = accessKey(label, secret, title);
    setKeyNote(key);
    try {
      await navigator.clipboard.writeText(key);
    } catch {
      setKeyNote(key);
    }
  }

  function joinWithKey(raw = joinKey) {
    const parsed = unpackKey(raw);
    if (!parsed) {
      setFault("That access key is not valid.");
      setTab("private");
      return;
    }
    if (groupEnded(parsed.room)) {
      setFault("That group was deleted. An access key cannot bring it back.");
      setTab("private");
      setJoinKey("");
      return;
    }
    const known = groupsRef.current.find((item) => item.id === parsed.room);
    setJoinKey("");
    setDraft("");
    setJoinOpen(false);
    setRecoveryMode(false);
    openPrivate(parsed.room, parsed.pass, known?.creator === true, parsed.title || known?.title || "");
    setThreadOpen(true);
  }

  function joinRoom(event: FormEvent) {
    event.preventDefault();
    joinWithKey();
  }

  endLocalRef.current = () => {
    closePrivate();
    setFault("The room creator ended this channel.");
  };

  const lines = tab === "public" ? publicLines : privateLines;
  const threadNeedle = threadFind.trim().toLowerCase();
  const shownLines = threadNeedle ? lines.filter((line) => line.text.toLowerCase().includes(threadNeedle)) : lines;
  const friendQueue = tab === "private" && privateOn && roomName.startsWith("friends-");
  const friendLive = friendPipeCount(roomName, friendDirects.current, friendLinks.current);
  const ready = tab === "public" ? publicReady : privateReady || (friendQueue && friendLive > 0);
  const count = tab === "public" ? publicPeers : Math.max(privatePeers, friendQueue ? friendLive : 0);
  const openFriend = friends.find((item) => item.room === roomName);
  const openGroupRoom = groups.find((item) => item.id === roomName);
  const myPowers: Privilege[] = privateRole === "creator" ? PRIVILEGES : (grants[smonHandle(smon)] || []);
  const friendIsOnline = (name: string) => prefs.online && (friendHere.includes(name) || privatePeople.some((person) => person.name === name));
  const photoOf = (name: string) => {
    const handle = smonHandle(name);
    const mine = smonHandle(nameRef.current || smon);
    if (handle && mine && handle === mine && prefs.photo) return prefs.photo;
    return portraits[handle] || "";
  };
  const presence = openFriend
    ? (friendIsOnline(openFriend.name) ? "Online" : "Offline")
    : tab === "public" && !publicOn ? "Off" : !ready ? "Connecting" : count === 0 ? "Just you" : count === 1 ? "1 here" : `${count} here`;
  const accountLabel = owned ? "Permanent" : "Guest";
  const chatChosen = Boolean(openFriend || openGroupRoom || (privateOn && roomName.trim()));
  const dialPeers = surface === "global" || tab === "public" ? people : privatePeople;
  const dialOpening = surface === "global" || tab === "public" ? publicOn && !publicReady : Boolean(privateOn && !privateReady && chatChosen);
  const dialPending = Object.entries(linkHealth).find(([, row]) => row.state === "new" || row.state === "checking" || row.state === "connecting");
  const dial = dialOpening
    ? { label: "Starting the connection", step: 28 }
    : dialPending
      ? { label: `Connecting to ${dialPeers.find((person) => person.id === dialPending[0])?.name || "a peer"}`, step: dialPending[1].state === "checking" ? 76 : dialPending[1].state === "connecting" ? 58 : 40 }
      : null;
  const peopleRoom = Boolean(openGroupRoom) || tab === "public";
  const inviteGroups = groups.filter((group) => {
    if (!group.id || group.id.startsWith("friends-")) return false;
    if (group.creator === true && group.pass.trim()) return true;
    return group.id === roomName && myPowers.includes("invite") && secretRef.current.trim().length > 0;
  });
  const chatTitle = openFriend ? (openFriend.display || openFriend.name) : openGroupRoom ? openGroupRoom.title : roomName.trim() || "Chat";
  const measuredRtt = Object.values(linkHealth).flatMap((row) => row.ms == null ? [] : [row.ms]);
  const linkPeerCount = Object.keys(linkHealth).length;
  const linkRttMs = measuredRtt.length ? measuredRtt.reduce((sum, ms) => sum + ms, 0) / measuredRtt.length : null;
  const dmChat = Boolean(openFriend) || (tab === "private" && roomName.startsWith("friends-"));
  const dmLinked = dmChat && (privateReady || friendLive > 0);
  const waitingForFriend = dmChat && !dmLinked && linkPeerCount === 0;
  const peerLinkStatus = linkPeerCount === 0
    ? noPeerLinkCopy(waitingForFriend)
    : peerLinkCopy(linkPeerCount, linkRttMs);
  const rttLabel = rttCopy(linkPeerCount, linkRttMs, waitingForFriend);
  const pathTitle = signal === "local" ? "Local network (Direct)" : signal === "nostr" ? "Public relays" : "Relay you run";
  const pathDetail = signal === "local" ? "ML-DSA-65 · AES-GCM · End-to-end encrypted · No relay" : "ML-DSA-65 · AES-GCM · End-to-end encrypted · Signaling relay";
  const linkTitle = dmChat ? (dmLinked ? pathTitle : "Waiting for your friend") : !ready ? "Room key is not open" : pathTitle;
  const linkDetail = dmChat ? (dmLinked ? pathDetail : "Messages are sealed between the two of you.") : !ready ? "Encryption is not open for this room." : pathDetail;
  const linkSummary = dmChat
    ? (count > 0 ? `ML-DSA-65 · AES-GCM · ${count} peer${count === 1 ? "" : "s"} connected` : dmLinked ? "ML-DSA-65 · AES-GCM · No peer connected" : "ML-DSA-65 · AES-GCM · Waiting for your friend")
    : ready ? `ML-DSA-65 · AES-GCM · ${count > 0 ? `${count} peer${count === 1 ? "" : "s"} connected` : "No peer connected"}` : "Room key is not open";
  const linkOpen = dmChat ? dmLinked : ready;
  const sealOpen = dmChat || ready;
  const needle = find.trim().toLowerCase();
  const roster = (tab === "public" ? people : privatePeople).filter((person) => !needle || person.name.includes(needle));
  const sendLabel = unpackKey(draft) || (tab === "private" && !privateOn && recoveryMode && unpackKey(joinKey)) ? "Join" : "Send";
  const postureTitle = posture === "safe" ? "No anomalies detected" : posture === "probing" ? "Invalid traffic dropped" : "One peer quarantined";
  const typingNames = typers[tab];
  const typingLabel = typingNames.length === 0 ? "" : typingNames.length === 1 ? `${typingNames[0]} is typing` : `${typingNames.slice(0, 3).join(", ")} are typing`;
  const faces = friends.map((friend) => ({
    id: friend.room,
    name: friend.display || friend.name,
    online: friendIsOnline(friend.name),
  }));
  useEffect(() => {
    const names = new Set(prefs.online ? friendHere : []);
    if (prefs.online && privateOn && roomName.startsWith("friends-") && privatePeers > 0) {
      const open = friends.find((friend) => friend.room === roomName);
      if (open) names.add(open.name);
    }
    window.dispatchEvent(new CustomEvent("orion-friend-online", { detail: { names: [...names] } }));
  }, [friendHere, prefs.online, privateOn, roomName, privatePeers, friends]);
  async function acceptBond(bond: Bond) {
    if (!bond.peer || bond.peer.length < 40) {
      setFault("That request has no identity key.");
      return;
    }
    const mine = await myFriendPublic();
    const mark = await fingerprintOf(bond.peer);
    saveFriend({ name: bond.name, display: bond.display || bond.name, room: bond.room, pass: "", peer: bond.peer });
    const channel = publicKey.current;
    const send = publicSend.current;
    if (channel && send && bond.via) {
      const me = smonHandle(nameRef.current) || ensureSmon();
      const sealed = await sealNote({ name: me, show: publicDisplay(), text: "accept", at: Date.now(), kind: "invite", room: bond.room, pass: `p:${mine}` }, channel.key);
      await send(sealed, bond.via);
    }
    const nextBook = putBond(trustRef.current, { ...bond, fingerprint: mark.fingerprint, state: "accepted", at: Date.now(), delivery: bond.via ? "sent" : "local", warn: "" }, `Friendship recorded with ${bond.display || bond.name}. Waiting for their acknowledgement.`);
    trustRef.current = nextBook;
    setTrustBook(nextBook);
    void saveTrust(nextBook);
    setIncoming(null);
    openFriendRoom({ name: bond.name, display: bond.display || bond.name, room: bond.room, pass: "", peer: bond.peer });
    setPeerEpoch((value) => value + 1);
  }

  async function declineBond(bond: Bond, silent: boolean) {
    const nextBook = putBond(trustRef.current, { ...bond, state: "declined", at: Date.now(), delivery: silent ? "local" : "sent" }, `Declined ${bond.display || bond.name}`);
    trustRef.current = nextBook;
    setTrustBook(nextBook);
    void saveTrust(nextBook);
    if (!silent && bond.via && publicKey.current && publicSend.current) {
      const me = smonHandle(nameRef.current) || ensureSmon();
      const sealed = await sealNote({ name: me, show: publicDisplay(), text: "decline", at: Date.now(), kind: "invite", room: bond.room, pass: `p:${await myFriendPublic()}` }, publicKey.current.key);
      await publicSend.current(sealed, bond.via);
    }
    setIncoming(null);
  }

  function cancelBond(bond: Bond) {
    const nextBook = putBond(trustRef.current, { ...bond, state: "cancelled", at: Date.now(), delivery: "local" }, `Cancelled the request to ${bond.display || bond.name}`);
    trustRef.current = nextBook;
    setTrustBook(nextBook);
    void saveTrust(nextBook);
    const friend = friendsRef.current.find((item) => item.room === bond.room);
    if (friend) removeFriend(friend, false);
  }

  function clearKeyWarning(bond: Bond) {
    const nextBook = putBond(trustRef.current, { ...bond, warn: "" }, `Kept the previous key for ${bond.display || bond.name}`);
    trustRef.current = nextBook;
    setTrustBook(nextBook);
    void saveTrust(nextBook);
  }

  const listHidden = (room: "public" | "private", title: string, preview: string, count: number) => {
    const text = `${room} ${title} ${preview}`.toLowerCase();
    if (needle && !text.includes(needle)) return true;
    if (listFilter === "unread") return count <= 0;
    if (listFilter === "all") return false;
    return listFilter !== room;
  };
  const openBody = (id: string) => id === roomName || (id === "public" && tab === "public") ? (id === "public" ? publicLines : privateLines).map((line) => line.text).join(" ") : "";
  const friendHidden = (friend: KeptFriend) => lane === "groups" || listHidden("private", friend.display || friend.name, `${previews[friend.room]?.text || ""} ${openBody(friend.room)}`, unreadRooms[friend.room] || 0);
  const groupHidden = (group: KeptGroup) => lane === "direct" || listHidden("private", group.title, `${previews[group.id]?.text || ""} ${openBody(group.id)}`, unreadRooms[group.id] || 0);
  const openBond = trustBook.bonds.find((item) => openFriend && item.room === openFriend.room && item.state !== "removed" && item.state !== "declined" && item.state !== "cancelled");
  const sharedMedia = Object.entries(roomFiles).filter(([, file]) => file.mime.startsWith("image/") || file.mime.startsWith("video/") || /\.(webm|mp4|jpe?g|png|gif)$/i.test(file.name));
  const sharedFiles = Object.entries(roomFiles).filter(([id]) => !sharedMedia.some(([mediaId]) => mediaId === id));
  const unreadTotal = Object.values(unreadRooms).reduce((sum, count) => sum + count, 0);
  useEffect(() => {
    announceDmUnread(unreadTotal);
  }, [unreadTotal]);
  const visibleChats = friends.filter((friend) => !friendHidden(friend)).length + groups.filter((group) => !groupHidden(group)).length;

  function resizeList(event: ReactPointerEvent<HTMLDivElement>) {
    if (narrow) return;
    dragPane(event, listWidth, 220, 520, "grow-right", (next) => {
      setListWidth(next);
      keepPane("smooth-orion-chat-width", next);
    });
  }

  function resizePeer(event: ReactPointerEvent<HTMLDivElement>) {
    if (!peerOpen) return;
    dragPane(event, peerWidth, 220, 420, "grow-left", (next) => {
      setPeerWidth(next);
      keepPane("smooth-orion-chat-peer", next);
    });
  }

  function resizePeople(event: ReactPointerEvent<HTMLDivElement>) {
    if (!peopleOpen) return;
    dragPane(event, peopleWidth, 180, 360, "grow-left", (next) => {
      setPeopleWidth(next);
      keepPane("smooth-orion-chat-people", next);
    });
  }

  async function sendGlobalMessage(text: string, topic: Topic, quote?: Quote | null) {
    const sent = await deliver("public", stripTrackingInText(text), quote || null, topic);
    if (!sent) return false;
    const clean = text.replace(/\s+/g, " ").trim();
    const line = [...publicLinesRef.current].reverse().find((item) => item.self && item.text === clean);
    if (line) {
      rememberTopic(line.id, topicOf(topic));
      if (line.quote?.id) rememberTopic(line.quote.id, topicOf(topic));
    }
    return true;
  }

  async function answerIncoming() {
    if (!incoming) return;
    if (incoming.room.startsWith("friends-")) {
      if (!incoming.pass.startsWith("p:")) {
        noteSocial("That request used a room key and was refused.");
        setIncoming(null);
        return;
      }
      const mine = await myFriendPublic();
      const peer = incoming.pass.slice(2);
      const roomReply = incoming.via === "room" && privateKey.current && privateSend.current;
      const channel = roomReply ? privateKey.current : publicKey.current;
      const send = roomReply ? privateSend.current : publicSend.current;
      if (!channel || !send) {
        noteSocial("Stay in this chat and accept again so the other person is told.");
        return;
      }
      saveFriend({ name: incoming.from, display: incoming.show || incoming.from, room: incoming.room, pass: "", peer });
      const me = smonHandle(nameRef.current) || ensureSmon();
      const sealed = await sealNote({ name: me, show: publicDisplay(), text: "accept", at: Date.now(), kind: "invite", room: incoming.room, pass: `p:${mine}` }, channel.key);
      await send(sealed, incoming.peerId);
      setIncoming(null);
      openFriendRoom({ name: incoming.from, display: incoming.show || incoming.from, room: incoming.room, pass: "", peer });
      setPeerEpoch((value) => value + 1);
      if (surface === "global") onOpenDirect?.();
      return;
    }
    openPrivate(incoming.room, incoming.pass, false, incoming.title || "");
    setIncoming(null);
    if (surface === "global") onOpenDirect?.();
  }

  if (surface === "global") {
    const knownNames = [...friends.map((friend) => friend.display || friend.name), ...trustBook.bonds.map((bond) => bond.display || bond.name)];
    return (
      <GlobalChat
        lines={publicLines}
        ready={publicReady}
        connected={publicOn}
        peers={publicPeers}
        people={people}
        dial={dial}
        selfName={publicDisplay() || smon}
        selfHandle={smonHandle(smon) || smonHandle(nameRef.current) || "me"}
        reactions={reactions}
        onReact={(id, emoji) => {
          const name = smonHandle(nameRef.current) || "me";
          signalRef.current("public", name, `react:${id}:${emoji}`);
          signalSendRef.current("public", `react:${id}:${emoji}`);
        }}
        identity={owned ? "Permanent identity" : "Guest"}
        knownNames={knownNames}
        fault={publicFault}
        onDismissFault={() => setPublicFault("")}
        media={roomFiles}
        onConnect={connectPublic}
        onDisconnect={disconnectPublic}
        onSend={sendGlobalMessage}
        onFile={async (file, caption, topic, quote) => {
          const name = file.name || "";
          const image = file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/gif" || /\.(png|jpe?g|gif)$/i.test(name);
          const video = file.type === "video/mp4" || file.type === "video/webm" || /\.(mp4|webm)$/i.test(name);
          if (!image && !video) {
            setPublicFault("Global Chat takes a PNG, JPEG, GIF, MP4, or WebM.");
            return false;
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const sent = await postCopySession(image ? "photo" : "file", bytes, name || (image ? "photo.jpg" : "clip.mp4"), caption, topic, quote || null);
          if (!sent) setPublicFault("Connect to Global Chat before attaching a file.");
          return sent;
        }}
        onNeedMedia={(id) => { void needCopy(id); }}
        onDeleteOwn={(id, fileId) => { void retireOwnPost(id, fileId); }}
        onOpenDirect={() => onOpenDirect?.()}
        groups={groups.filter((group) => group.creator === true && !group.id.startsWith("friends-")).map((group) => ({ id: group.id, title: group.title }))}
        onFriendRequest={(person) => void requestFriend(person)}
        onInviteGroup={(person, groupId) => void invitePersonToGroup(person, groupId)}
        incoming={incoming ? {
          text: incoming.room.startsWith("friends-") ? `${incoming.show || incoming.from} sent a friend request` : `${incoming.from} invited you to ${incoming.title || "a group"}`,
          action: incoming.room.startsWith("friends-") ? "Accept" : "Join",
          onAccept: () => { void answerIncoming(); },
          onDismiss: () => setIncoming(null),
        } : null}
        onBlock={(id) => blockPerson({ id, name: people.find((person) => person.id === id)?.name || "peer" })}
        onUnblock={unblockPerson}
      />
    );
  }

  return (
    <section
      className="talk room"
      data-peer={publicOn ? (publicReady ? "ready" : "joining") : "off"}
      data-narrow={narrow ? "true" : "false"}
      data-thread={threadOpen ? "true" : "false"}
      data-people={chatChosen && peopleOpen && peopleRoom ? "true" : "false"}
      data-list="open"
      data-peer-panel={chatChosen && peerOpen ? "open" : "closed"}
      data-chosen={chatChosen ? "true" : "false"}
      style={{ "--chat-list": `${listWidth}px`, "--chat-peer": chatChosen && peerOpen ? `${peerWidth}px` : "0px", "--chat-people": chatChosen && peopleOpen && peopleRoom ? `${peopleWidth}px` : "0px" } as CSSProperties}
    >
      <nav className="desk-nav" aria-label="Chat sections">
        {([
          ["chats", "Inbox"],
          ["calls", "Calls"],
          ["peers", "Peers"],
          ["files", "Files"],
          ["transfers", "Transfers"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" title={label} aria-label={label} data-active={desk === id} onClick={() => { setDesk(id); if (id === "chats") setLane("all"); if (id === "peers") setLane("direct"); }}>
            {label.slice(0, 1)}
            {id === "chats" && unreadTotal > 0 ? <i>{unreadTotal > 9 ? "9+" : unreadTotal}</i> : null}
            {id === "transfers" && transfer ? <i /> : null}
          </button>
        ))}
        <button type="button" title="Home" aria-label="Home" onClick={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "dashboard" }))}>H</button>
        <button type="button" title="Settings" aria-label="Settings" onClick={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "preferences" }))}>S</button>
        <p className="desk-store">
          {count > 0 ? `${count} connected` : ready ? "No peer connected" : "Not connected"}
          {storeUse?.quota ? <span>{formatBytes(storeUse.usage)} / {formatBytes(storeUse.quota)}</span> : null}
        </p>
      </nav>
      <aside className="chat-list" data-search={searchOpen ? "open" : "closed"} data-network={network ? "true" : "false"}>
        <div className="chat-list-head">
          <h2>Inbox</h2>
          <div className="chat-list-tools">
            <button
              type="button"
              title={privateNet ? "Leave the private network" : "Connect privately"}
              aria-label={privateNet ? "Leave the private network" : "Connect privately"}
              aria-pressed={privateNet}
              data-active={privateNet}
              onClick={() => (privateNet ? disconnectPrivate() : connectPrivate())}
            >
              <Link2 size={20} strokeWidth={1.75} />
            </button>
            <button className="chat-search-toggle" type="button" title="Search" aria-label="Search" aria-pressed={searchOpen} onClick={() => setSearchOpen((open) => !open)}>
              <Search size={20} strokeWidth={1.75} />
            </button>
            <button type="button" title="Friends" aria-label={trustBook.bonds.some((bond) => bond.state === "incoming") ? "Friends, incoming request" : "Friends"} aria-pressed={network} data-active={network} onClick={() => setNetwork((open) => !open)}>
              <Users size={20} strokeWidth={1.75} />
              {trustBook.bonds.some((bond) => bond.state === "incoming") ? <i className="chat-request-dot" /> : null}
            </button>
            <button type="button" title="New group chat" aria-label="New group chat" onClick={startGroup}>
              <Plus size={20} strokeWidth={1.75} />
            </button>
          </div>
        </div>
        <p className="chat-net">{privateNet ? "Private network" : "Private network is off"}</p>
        {network ? (
          <TrustPanel
            book={trustBook}
            people={people}
            online={prefs.online ? friendHere : []}
            onRequest={(person) => void requestFriend(person)}
            onOpen={(bond) => {
              const friend = friends.find((item) => item.room === bond.room) || { name: bond.name, display: bond.display, room: bond.room, pass: "", peer: bond.peer };
              openFriendRoom(friend);
              setThreadOpen(true);
            }}
            onRemove={(bond) => {
              const friend = friends.find((item) => item.room === bond.room);
              if (friend) removeFriend(friend, false);
            }}
            onBlock={(bond) => {
              const friend = friends.find((item) => item.room === bond.room);
              if (friend) removeFriend(friend, true);
            }}
            onUnblock={(bond) => {
              const nextBook = putBond(trustRef.current, { ...bond, state: "cancelled", at: Date.now(), delivery: "local" }, `Unblocked ${bond.display || bond.name}`);
              trustRef.current = nextBook;
              setTrustBook(nextBook);
              void saveTrust(nextBook);
              blockedFriendsRef.current = blockedFriendsRef.current.filter((item) => item.name !== bond.name);
            }}
            onCancel={cancelBond}
            onDecline={(bond, silent) => void declineBond(bond, silent)}
            onAccept={(bond) => void acceptBond(bond)}
            onPrivacy={(discover, silentDecline) => {
              const nextBook = { ...trustRef.current, privacy: { discover, silentDecline } };
              trustRef.current = nextBook;
              setTrustBook(nextBook);
              void saveTrust(nextBook);
              if (discover === "off") {
                prefsRef.current = { ...prefsRef.current, requests: false };
                setPrefs(prefsRef.current);
              }
            }}
            onTrustPeer={clearKeyWarning}
          />
        ) : null}
        <GrokSend
          ready
          kind="task"
          title="Inbox"
          text="Please review my Smooth Orion inbox and tell me what needs a reply."
          onNeedLink={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "linking" }))}
        />
        <button
          type="button"
          className="chat-join"
          aria-pressed={joinOpen}
          onClick={() => {
            setJoinOpen((open) => !open);
            setNamingGroup(false);
            setFault("");
            setThreadOpen(false);
          }}
        >
          <span className="chat-avatar" aria-hidden="true"><Users size={18} strokeWidth={1.75} /></span>
          <span>
            <strong>Join group</strong>
            <em>Join with an invite or room code</em>
          </span>
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
        {joinOpen ? (
          <form className="restore-flow" aria-label="Join a group" onSubmit={joinRoom}>
            <label>
              Group key
              <textarea
                value={joinKey}
                rows={3}
                autoFocus
                placeholder="Paste or type a group key"
                aria-label="Group key"
                title="Group key"
                onChange={(event) => { setJoinKey(event.target.value); setFault(""); }}
              />
            </label>
            <button type="submit" disabled={!unpackKey(joinKey)}>Join group</button>
            <button type="button" className="quiet" onClick={() => setJoinOpen(false)}>Cancel</button>
          </form>
        ) : null}
        {namingGroup ? (
          <form className="restore-flow" aria-label="Name a group chat" onSubmit={createGroup}>
            <label>
              Group name
              <input
                value={groupDraft}
                placeholder="Family, studio, trip"
                aria-label="Group name"
                autoFocus
                onChange={(event) => setGroupDraft(event.target.value)}
              />
            </label>
            <button type="submit">Create group</button>
            <button type="button" className="quiet" onClick={() => setNamingGroup(false)}>Cancel</button>
          </form>
        ) : null}
        <label className="chat-search">
          <Search size={16} strokeWidth={1.75} />
          <input
            value={find}
            placeholder="Search conversations"
            aria-label="Search names and open messages"
            title="Search names and open messages"
            onChange={(event) => setFind(event.target.value)}
          />
        </label>
        <div className="chat-faces" aria-label="Friends" hidden={listFilter === "unread"}>
          <button type="button" className="chat-face" onClick={startGroup}>
            <span className="chat-avatar" aria-hidden="true"><Plus size={18} strokeWidth={1.75} /></span>
            <small>New</small>
          </button>
          {faces.map((person) => {
            const friend = friends.find((item) => item.room === person.id);
            if (friend && friendHidden(friend)) return null;
            return (
              <button
                key={person.id}
                type="button"
                className="chat-face"
                onClick={() => { if (friend) { openFriendRoom(friend); setThreadOpen(true); } }}
              >
                <Portrait name={person.name} photo={photoOf(friend?.name || person.name)} online={person.online} />
                <small>{person.name}</small>
              </button>
            );
          })}
        </div>
        <div className="desk-lanes" role="tablist" aria-label="Direct or groups">
          {([
            ["all", "All"],
            ["direct", "Direct"],
            ["groups", "Groups"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={lane === id}
              data-active={lane === id ? "true" : "false"}
              onClick={() => setLane(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="chat-filters" role="tablist" aria-label="Chat filters">
          {([
            ["all", "All"],
            ["private", "Private"],
            ["unread", "Unread"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={listFilter === id} data-active={listFilter === id ? "true" : "false"} onClick={() => setListFilter(id)}>
              {label}
              {id === "unread" && unreadTotal > 0 ? <i className="chat-unread">{unreadTotal > 9 ? "9+" : unreadTotal}</i> : null}
            </button>
          ))}
        </div>
        <p className="chat-section">Recent</p>
        {friends.map((friend) => (
          <button
            key={friend.room}
            type="button"
            className="chat-row"
            data-active={tab === "private" && roomName === friend.room}
            hidden={friendHidden(friend)}
            onClick={() => { openFriendRoom(friend); setThreadOpen(true); setUnreadRooms((current) => ({ ...current, [friend.room]: 0 })); }}
          >
            <Portrait name={friend.display || friend.name} photo={photoOf(friend.name)} online={friendIsOnline(friend.name)} />
            <span>
              <strong>{friend.display || friend.name}</strong>
              <em>{previews[friend.room]?.text || (friendIsOnline(friend.name) ? "Online" : "Offline")}</em>
            </span>
            <span className="chat-row-meta">
              {previews[friend.room]?.at ? <time>{clockLabel(previews[friend.room].at)}</time> : null}
              {unreadRooms[friend.room] ? <i className="chat-unread">{unreadRooms[friend.room] > 9 ? "9+" : unreadRooms[friend.room]}</i> : null}
            </span>
          </button>
        ))}
        {groups.map((group) => (
          <button
            key={group.id}
            type="button"
            className="chat-row"
            data-active={tab === "private" && roomName === group.id}
            hidden={groupHidden(group)}
            onClick={() => { openPrivate(group.id, group.pass, group.creator === true, group.title); setThreadOpen(true); setUnreadRooms((current) => ({ ...current, [group.id]: 0 })); }}
          >
            <span className="chat-avatar" style={{ background: faceColor(group.title), color: "#fff" }} aria-hidden="true">{initials(group.title)}</span>
            <span>
              <strong>{group.title}</strong>
              <em>{previews[group.id]?.text || "Group"}</em>
            </span>
            <span className="chat-row-meta">
              {previews[group.id]?.at ? <time>{clockLabel(previews[group.id].at)}</time> : null}
              {unreadRooms[group.id] ? <i className="chat-unread">{unreadRooms[group.id] > 9 ? "9+" : unreadRooms[group.id]}</i> : null}
            </span>
          </button>
        ))}
        {visibleChats === 0 ? (
          <p className="chat-net">{listFilter === "unread" ? "No unread chats." : listFilter === "private" ? "No private chats yet." : "No chats match."}</p>
        ) : null}
      </aside>
      {narrow ? null : (
        <div
          className="chat-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize chat list"
          aria-valuemin={220}
          aria-valuemax={520}
          aria-valuenow={listWidth}
          tabIndex={0}
          onPointerDown={resizeList}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const next = Math.min(520, Math.max(220, listWidth + (event.key === "ArrowRight" ? 24 : -24)));
            setListWidth(next);
            keepPane("smooth-orion-chat-width", next);
          }}
        />
      )}
      <div className="chat-main" data-desk={desk}>
        {chatChosen ? null : (
          <div className="chat-idle">
            <h2>No chat open</h2>
            <p>Choose a direct message or a group. A room stays closed until you open it.</p>
            <div className="chat-idle-actions">
              <button type="button" onClick={() => setNetwork(true)}>Find people</button>
              <button type="button" onClick={startGroup}>Create a group</button>
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "global" }))}>Open Global Chat</button>
            </div>
          </div>
        )}
        <header className="chat-head">
          <button
            className="chat-back"
            type="button"
            title="Back to chats"
            aria-label="Back to chats"
            onClick={() => { setThreadOpen(false); setPeopleOpen(false); }}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
          <Portrait name={chatTitle} photo={openFriend ? photoOf(openFriend.name) : tab === "public" ? photoOf(smon || nameRef.current) : ""} />
          <div>
            <strong>{chatTitle}</strong>
            <em>{tab === "public" ? `${smon ? smonHandle(smon) : "guest"} · ${accountLabel}` : presence}</em>
            <em className="desk-link" data-ready={linkOpen ? "yes" : "no"}>{linkSummary}</em>
            <label className="path-pick" data-mode={signal}>
              <select aria-label="Signaling path" value={signal} onChange={(event) => { const mode = event.target.value as SignalMode; setSignalMode(mode); setSignal(mode); }}>
                <option value="local">Local network</option>
                <option value="nostr">Public relays</option>
                <option value="custom">My relay</option>
              </select>
            </label>
            <RelayGuide signal={signal} onCreate={() => { void createMyRelay(); }} onJoined={applyJoin} onAdminChanged={(body) => { void refreshRelayAdmin(body); }} status={relayStatus} />
            <p className="signal-note">{signalLabel(signal)}</p>
            <details className="link-meter">
              <summary>Connection</summary>
              {linkPeerCount === 0 ? <p>{peerLinkStatus}</p> : Object.keys(linkHealth).map((id) => <p key={id}>{linkWord(id)}</p>)}
            </details>
          </div>
          <div className="chat-tools">
            <span className="posture-dot" data-level={posture} title={postureTitle} role="status" aria-label={postureTitle} />
            {privateOn ? (
              <>
                <button type="button" title="Audio call" aria-label="Audio call" onClick={() => placeCall("audio")}>
                  <Phone size={18} strokeWidth={1.75} />
                </button>
                <button type="button" title="Video call" aria-label="Video call" onClick={() => placeCall("video")}>
                  <Video size={18} strokeWidth={1.75} />
                </button>
              </>
            ) : null}
            <button type="button" title={localCall && callKind === "video" ? (sharing ? "Stop sharing the screen" : "Share screen") : "Share what you are doing"} aria-label={localCall && callKind === "video" ? "Share screen" : "Share what you are doing"} aria-pressed={shareActivity || sharing} onClick={() => { if (localCall && callKind === "video") void shareScreen(); else setShareActivity((value) => !value); }}>
              <MonitorUp size={18} strokeWidth={1.75} />
            </button>
            {openGroupRoom ? (
              <button type="button" title="Copy access key" aria-label="Copy access key" onClick={() => void copyKey()}>
                <Link2 size={18} strokeWidth={1.75} />
              </button>
            ) : null}
            {openGroupRoom?.creator ? (
              <button type="button" title="End channel" aria-label="End channel" onClick={() => void endChannel()}>
                <Unlink size={18} strokeWidth={1.75} />
              </button>
            ) : null}
          </div>
        </header>
        <PeerDial dial={dial} />
        <div className="link-card" data-ready={linkOpen ? "yes" : "no"} role="status">
          <Shield size={16} strokeWidth={1.75} />
          <span>
            <strong>{linkTitle}</strong>
            <em>{linkDetail}</em>
          </span>
          <b>{rttLabel}</b>
        </div>
        {friendTools && openFriend ? (
          <div className="chat-panel">
            <button type="button" onClick={() => { deleteMessages(openFriend); setFriendTools(false); }}>Delete messages</button>
            <button type="button" data-tone="bad" onClick={() => { removeFriend(openFriend, false); setFriendTools(false); }}>Unfriend</button>
            <button type="button" data-tone="bad" onClick={() => { removeFriend(openFriend, true); setFriendTools(false); }}>Block</button>
          </div>
        ) : null}
        {inviteOpen && openGroupRoom ? (
          <form
            className="chat-panel"
            aria-label="Choose a friend to invite"
            onSubmit={(event) => {
              event.preventDefault();
              const friend = friends.find((item) => item.room === invitePick && !item.blocked);
              if (!friend) {
                setFault("Choose one friend to invite.");
                return;
              }
              void inviteFriend(friend);
            }}
          >
            {friends.some((friend) => !friend.blocked) ? (
              <>
                <label>
                  Choose a friend
                  <select aria-label="Choose a friend" value={invitePick} onChange={(event) => setInvitePick(event.target.value)}>
                    <option value="">Choose a friend</option>
                    {friends.filter((friend) => !friend.blocked).map((friend) => (
                      <option key={friend.room} value={friend.room}>{friend.display || friend.name}</option>
                    ))}
                  </select>
                </label>
                <button type="submit" disabled={!invitePick}>Invite</button>
              </>
            ) : <span>Add a friend in Chat before inviting them to this group.</span>}
          </form>
        ) : null}
        {groupTools && openGroupRoom?.creator ? (
          <div className="chat-panel">
            <button type="button" onClick={() => { setDeleteAsk(true); setGroupTools(false); }}>Delete for everyone</button>
          </div>
        ) : null}
        {deleteAsk && openGroupRoom?.creator ? (
          <div className="chat-banner" role="dialog" aria-label="Delete group">
            <span>End {openGroupRoom.title} for everyone? Only you, the creator, can do this.</span>
            <button type="button" data-tone="bad" onClick={() => void deleteGroup(openGroupRoom)}>Delete</button>
            <button type="button" className="quiet" data-tone="good" onClick={() => setDeleteAsk(false)}>Keep</button>
          </div>
        ) : null}
        {nameCheck ? (
          <div className="chat-banner" role="dialog" aria-label="Verify username">
            <span>You are on a new link. {nameCheck} might be taken. Verify it before using it here.</span>
            <button type="button" onClick={verifyKeptName}>Verify</button>
            <button type="button" className="quiet" onClick={declineKeptName}>Use a guest name</button>
            <button type="button" className="banner-x" aria-label="Close alert" onClick={declineKeptName}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}
        {incoming ? (
          <div className="chat-banner" role="status" aria-live="polite">
            <span>{incoming.room.startsWith("friends-") ? `${incoming.show || incoming.from} sent a friend request` : `${incoming.from} invited you to a private chat`}</span>
            <button
              type="button"
              data-tone="good"
              title={incoming.room.startsWith("friends-") ? "Accept friend request" : "Join this private chat"}
              onClick={() => { void answerIncoming(); }}
            >
              {incoming.room.startsWith("friends-") ? "Accept" : "Join"}
            </button>
            <button type="button" className="banner-x" aria-label="Close alert" onClick={() => setIncoming(null)}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}
        {standIn && standInNote ? (
          <div className="chat-banner" role="status">
            <span>You've activated auto reply.</span>
            <button type="button" className="banner-x" aria-label="Close alert" onClick={() => setStandInNote(false)}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}
        {fault ? (
          <div className="chat-fault" role="status">
            <span>{fault}</span>
            <button type="button" aria-label="Close alert" onClick={() => setFault("")}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}
        {recoveryMode ? (
          <section className="restore-flow" aria-label="Access key">
            {roomRecovery ? (
              <label>
                Share this access key
                <textarea readOnly rows={3} value={roomRecovery} aria-label="Access key" title="Access key" />
              </label>
            ) : null}
            {roomRecovery ? (
              <button type="button" onClick={() => void navigator.clipboard.writeText(roomRecovery).then(() => setKeyNote(roomRecovery), () => setKeyNote(roomRecovery))}>Copy access key</button>
            ) : null}
            <form onSubmit={joinRoom}>
              <label>
                Group key
                <textarea
                  value={joinKey}
                  rows={3}
                  placeholder="Paste or type a group key"
                  aria-label="Group key"
                  title="Group key"
                  onChange={(event) => { setJoinKey(event.target.value); setFault(""); }}
                />
              </label>
              <button type="submit" disabled={!unpackKey(joinKey)}>Join group</button>
            </form>
          </section>
        ) : null}
        {recoveryMode && keyNote ? <p className="chat-fault">Access key copied</p> : null}
        <label className="desk-thread-find">
          <Search size={14} strokeWidth={1.75} />
          <input value={threadFind} placeholder="Search this conversation" aria-label="Search this conversation" onChange={(event) => setThreadFind(event.target.value)} />
        </label>
        <div className="desk-board">
          {desk === "calls" ? <p>{callPhase ? `${callName || "Call"} · ${callKind || "call"}` : "No call is open. Audio and video calls start from a private chat."}</p> : null}
          {desk === "peers" ? (
            <ul>
              {friends.map((friend) => <li key={friend.room}>{friend.display || friend.name} · {friendIsOnline(friend.name) ? "Online" : "Offline"}</li>)}
              {people.map((person) => <li key={person.id}>{person.name} · In the room</li>)}
            </ul>
          ) : null}
          {desk === "files" ? (
            <ul>
              {Object.entries(roomFiles).map(([id, file]) => <li key={id}><a href={file.url} download={file.name}>{file.name}</a> {file.size ? formatBytes(file.size) : ""}</li>)}
              {Object.keys(roomFiles).length === 0 ? <li>No files in this session.</li> : null}
            </ul>
          ) : null}
          {desk === "transfers" ? <p>{transfer ? `${transfer.name} · ${formatBytes(transfer.sent)} of ${formatBytes(transfer.total)}` : "No transfer is running."}</p> : null}
        </div>
        {transfer ? <p className="desk-transfer" role="status">{transfer.name} · {formatBytes(transfer.sent)} of {formatBytes(transfer.total)}</p> : null}
        <div className="chat-stream">
          {tab === "private" && (callPhase || localCall || remoteCall) ? (
            <section className="call-sheet" data-phase={callPhase || "live"} data-kind={callPhase === "incoming" ? (callAsk?.kind || "video") : (callKind || "video")} role="dialog" aria-label={callPhase === "incoming" ? "Incoming call" : callPhase === "outgoing" && !remoteCall ? "Outgoing call" : "Call"}>
              <header className="call-bar">
                <strong>{callPhase === "incoming" ? (callAsk?.name || callName || "Call") : (callName || "Call")}</strong>
                <em>{callPhase === "incoming" ? `Incoming ${callAsk?.kind === "audio" ? "audio" : "video"} call` : callPhase === "outgoing" && !remoteCall ? `Calling · ${callKind === "audio" ? "audio" : "video"}` : remoteCall || callPhase === "live" ? "Connected" : callKind === "audio" ? "Audio call" : "Video call"}</em>
                {callPhase !== "incoming" && (remoteCall || callPhase === "live") ? <time>{callClock(callSecs)}</time> : null}
              </header>
              {callPhase === "incoming" || callKind === "audio" || (!callKind && callPhase === "outgoing") ? (
                <div className="call-person">
                  <Portrait name={callPhase === "incoming" ? (callAsk?.name || callName) : (callName || "Call")} photo={photoOf(callPhase === "incoming" ? (callAsk?.name || callName) : callName)} />
                  {callKind === "audio" ? (
                    <div className="call-wave" data-live={remoteCall ? "on" : "off"} aria-hidden="true">
                      {Array.from({ length: 7 }, (_, index) => <i key={index} />)}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {callPhase !== "incoming" && callKind === "video" ? (
                <div className="call-stage" data-kind="video">
                  <video ref={remoteVideo} autoPlay playsInline />
                  <video ref={localVideo} className="call-self" data-off={callBlind} autoPlay playsInline muted />
                </div>
              ) : null}
              <audio ref={remoteAudio} autoPlay />
              <div className="call-actions">
                {callPhase === "incoming" && callAsk ? (
                  <>
                    <button type="button" className="call-round" data-tone="bad" aria-label="Decline" onClick={() => { setCallAsk(null); setCallPhase(null); void sendCallSignal("call:end"); }}>
                      <PhoneOff size={22} strokeWidth={1.75} />
                      <span>Decline</span>
                    </button>
                    <button type="button" className="call-round" data-tone="good" aria-label="Accept" onClick={() => {
                      const asking = callAsk;
                      const via = asking.via || "room";
                      const peerId = asking.peerId || connectedCall()?.id || "";
                      const media = mediaFor(via) || mediaFor("room") || mediaFor("direct") || mediaFor("link");
                      if (!peerId || !media) {
                        setFault("The other person is not connected yet.");
                        return;
                      }
                      callViaRef.current = via;
                      callMediaRef.current = media;
                      setCallAsk(null);
                      setCallName(asking.name);
                      setCallPhase("live");
                      if (pendingRemote.current) setRemoteCall(pendingRemote.current);
                      void sendCallSignal("call:accept");
                      void beginCall(peerId, asking.kind);
                    }}>
                      {callAsk.kind === "audio" ? <Phone size={22} strokeWidth={1.75} /> : <Video size={22} strokeWidth={1.75} />}
                      <span>Accept</span>
                    </button>
                  </>
                ) : (
                  <>
                    {localCall ? (
                      <button type="button" className="call-tool" aria-pressed={callMuted} aria-label={callMuted ? "Unmute" : "Mute"} onClick={toggleCallMic}>
                        {callMuted ? <MicOff size={20} strokeWidth={1.75} /> : <Mic size={20} strokeWidth={1.75} />}
                      </button>
                    ) : null}
                    {localCall && callKind === "video" ? (
                      <button type="button" className="call-tool" aria-pressed={callBlind} aria-label={callBlind ? "Turn camera on" : "Turn camera off"} onClick={toggleCallCam}>
                        {callBlind ? <VideoOff size={20} strokeWidth={1.75} /> : <Video size={20} strokeWidth={1.75} />}
                      </button>
                    ) : null}
                    {localCall && callKind === "video" ? (
                      <button type="button" className="call-tool" aria-pressed={sharing} aria-label={sharing ? "Stop sharing the screen" : "Share screen"} onClick={() => void shareScreen()}>
                        <MonitorUp size={20} strokeWidth={1.75} />
                      </button>
                    ) : null}
                    <button type="button" className="call-round" data-tone="bad" aria-label={callPhase === "outgoing" && !remoteCall ? "Cancel" : "End"} onClick={hangUp}>
                      <PhoneOff size={22} strokeWidth={1.75} />
                      <span>{callPhase === "outgoing" && !remoteCall ? "Cancel" : "End"}</span>
                    </button>
                  </>
                )}
              </div>
            </section>
          ) : null}
          {lens ? (
            <section className="capture-sheet" data-mode={lens.mode} role="dialog" aria-label={lens.mode === "clip" ? "Video" : "Camera"}>
              <header className="capture-bar">
                <button type="button" aria-label="Close camera" onClick={closeLens}><X size={18} strokeWidth={1.75} /></button>
                <div className="capture-modes" role="group" aria-label="Camera mode">
                  <button type="button" aria-pressed={lens.mode === "photo"} disabled={clipOn} onClick={() => void chooseLensMode("photo")}>Photo</button>
                  <button type="button" aria-pressed={lens.mode === "clip"} disabled={clipOn} onClick={() => void chooseLensMode("clip")}>Video</button>
                </div>
                <button type="button" aria-label="Flip camera" disabled={clipOn || Boolean(shot)} onClick={() => void flipLens()}><RotateCcw size={18} strokeWidth={1.75} /></button>
              </header>
              <div className="capture-stage">
                {shot?.kind === "photo" ? <img src={shot.url} alt="Photo preview" /> : null}
                {shot && shot.kind !== "photo" ? <video src={shot.url} controls playsInline /> : null}
                {shot ? null : <video ref={lensVideo} autoPlay playsInline muted />}
                {clipOn ? <time>{callClock(clipSecs)}</time> : null}
              </div>
              <div className="capture-actions">
                {shot ? (
                  <>
                    <button type="button" onClick={() => { dropHeld(shotRef.current); shotRef.current = null; setShot(null); }}>Retake</button>
                    <button type="button" data-tone="good" onClick={() => void sendShot()}><Check size={18} strokeWidth={1.75} /> Send</button>
                  </>
                ) : lens.mode === "photo" ? (
                  <button type="button" className="capture-shutter" aria-label="Take photo" onClick={() => void snapPhoto()} />
                ) : (
                  <button type="button" className="capture-shutter" data-rec={clipOn} aria-label={clipOn ? "Stop video" : "Record video"} onClick={() => (clipOn ? clipStop.current?.() : recordClip())}>
                    {clipOn ? <Square size={16} strokeWidth={2.5} /> : null}
                  </button>
                )}
              </div>
            </section>
          ) : null}
          {voiceLab ? (
            <section className="capture-sheet" data-mode="voice" role="dialog" aria-label="Voice recording">
              <header className="capture-bar">
                <button type="button" aria-label="Discard recording" onClick={closeVoice}><X size={18} strokeWidth={1.75} /></button>
                <strong>{voiceTake ? "Review" : "Recording"}</strong>
                <time>{callClock(voiceSecs)}</time>
              </header>
              <div className="voice-stage">
                {voiceTake ? <audio src={voiceTake.url} controls /> : (
                  <div className="voice-bars" aria-hidden="true">
                    {voiceBars.map((height, index) => <i key={index} style={{ height }} />)}
                  </div>
                )}
              </div>
              <div className="capture-actions">
                {voiceTake ? (
                  <>
                    <button type="button" onClick={closeVoice}>Discard</button>
                    <button type="button" data-tone="good" onClick={() => void sendVoice()}><Check size={18} strokeWidth={1.75} /> Send</button>
                  </>
                ) : (
                  <button type="button" className="capture-shutter" data-rec="true" aria-label="Stop and review" onClick={keepVoice}>
                    <Square size={16} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </section>
          ) : null}
          <div className="thread" ref={threadRef}>
            {pinnedId && privateLines.some((line) => line.id === pinnedId) ? (
              <button type="button" className="msg-pin-bar" onClick={() => document.getElementById(`msg-${pinnedId}`)?.scrollIntoView({ block: "center" })}>
                <Pin size={14} strokeWidth={1.75} />
                <span>{(() => { const pinned = privateLines.find((line) => line.id === pinnedId); return pinned ? `${pinned.self ? "You" : pinned.name}: ${quotePreview(pinned.text)}` : "Pinned message"; })()}</span>
              </button>
            ) : null}
            {shownLines.length === 0 ? null : (
              <>
                <p className="chat-day">Today {clockLabel(shownLines[0].at)}</p>
                {shownLines.map((line) => (
                  <article key={line.id} id={`msg-${line.id}`} className={`msg${line.self ? " self" : ""}`} data-picked={pickedIds.includes(line.id) ? "true" : "false"} data-star={starredIds.includes(line.id) ? "true" : "false"} data-pin={pinnedId === line.id ? "true" : "false"} data-menu={reactOpen === line.id ? menuPlace : undefined}>
                    {selecting ? (
                      <button type="button" className="msg-pick" aria-pressed={pickedIds.includes(line.id)} aria-label={pickedIds.includes(line.id) ? "Deselect message" : "Select message"} onClick={() => setPickedIds((ids) => ids.includes(line.id) ? ids.filter((id) => id !== line.id) : [...ids, line.id])}>
                        {pickedIds.includes(line.id) ? <Check size={14} strokeWidth={2} /> : null}
                      </button>
                    ) : null}
                    <Portrait name={line.self ? (publicDisplay() || smon || "me") : line.name} photo={line.self ? prefs.photo : photoOf(line.who || line.name)} />
                    {line.self ? null : (
                      <button type="button" className="msg-name" title={line.name} onClick={() => { setPeopleOpen(true); setMenu({ id: line.peerId, name: line.who || line.name }); }}>
                        {line.name}
                      </button>
                    )}
                    <div
                      className="msg-bubble"
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest("a, button, video, audio, select, label")) return;
                        if (selecting) {
                          setPickedIds((ids) => ids.includes(line.id) ? ids.filter((id) => id !== line.id) : [...ids, line.id]);
                          return;
                        }
                        setReactOpen((current) => current === line.id ? null : line.id);
                      }}
                      onDoubleClick={(event) => {
                        if ((event.target as HTMLElement).closest("a, button, video")) return;
                        setReactOpen(line.id);
                      }}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || (event.target as HTMLElement).closest("a, button, video")) return;
                        const startX = event.clientX;
                        const startY = event.clientY;
                        window.clearTimeout(pressTimer.current);
                        pressTimer.current = window.setTimeout(() => setReactOpen(line.id), 420);
                        const cancel = (ev: PointerEvent) => {
                          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) window.clearTimeout(pressTimer.current);
                        };
                        const up = () => {
                          window.clearTimeout(pressTimer.current);
                          window.removeEventListener("pointermove", cancel);
                          window.removeEventListener("pointerup", up);
                        };
                        window.addEventListener("pointermove", cancel);
                        window.addEventListener("pointerup", up);
                      }}
                    >
                    {line.quote ? <div className="msg-quote"><strong>{line.quote.name}</strong><span>{line.quote.text}</span></div> : null}
                    {(() => {
                      const news = newsPost(line.text);
                      if (news) {
                        return (
                          <p className="msg-news">
                            <strong>Breaking</strong>
                            <a href={news.url} target="_blank" rel="noreferrer">{news.title}</a>
                            <span>{news.source}</span>
                          </p>
                        );
                      }
                      const file = filePost(line.text);
                      const caption = file ? fileCaption(line.text) : "";
                      if (file && rejectedFiles[file.id]) return <p>Corrupt file rejected.</p>;
                      const saved = file ? roomFiles[file.id] : null;
                      if (file && saved) {
                        const media = file.kind === "voice"
                          ? <audio className="msg-audio" src={saved.url} controls />
                          : file.kind === "photo" || saved.mime.startsWith("image/")
                            ? <img className="msg-photo" src={saved.url} alt="Photo" onLoad={(event) => {
                              const img = event.currentTarget;
                              img.dataset.frame = img.naturalHeight > img.naturalWidth * 1.15 ? "tall" : img.naturalWidth > img.naturalHeight * 1.15 ? "wide" : "square";
                            }} />
                            : saved.mime.startsWith("video/") || /\.(webm|mp4)$/i.test(saved.name)
                              ? <VisibleVideo className="msg-clip" src={saved.url} />
                              : (
                                <a className="msg-file" href={saved.url} download={saved.name}>
                                  <strong>{saved.name}</strong>
                                  {saved.size ? <span>{formatBytes(saved.size)}</span> : null}
                                </a>
                              );
                        return <>{caption ? <p>{caption}</p> : null}{media}</>;
                      }
                      if (file) return <PendingCopy id={file.id} kind={file.kind} caption={caption} onNeed={needCopy} />;
                      return <p>{line.text}</p>;
                    })()}
                    {gloss[line.id] ? <p className="msg-gloss"><span>{translateLabel(gloss[line.id].target)}</span>{gloss[line.id].text}</p> : null}
                    {glossBusy === line.id ? <p className="msg-gloss">Translating on this device…</p> : null}
                    </div>
                    {reactOpen === line.id ? createPortal(
                      <div className="msg-react-bar" role="group" aria-label="React to message" style={menuBox ? { position: "fixed", top: menuBox.top, left: menuBox.left, width: menuBox.width, right: "auto", bottom: "auto", zIndex: 40 } : { zIndex: 40 }}>
                        <div className="msg-react-emojis">
                          {REACTS.map((emoji) => {
                            const mine = smonHandle(smon) || "me";
                            const pressed = (reactions[line.id]?.[emoji] || []).includes(mine);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                aria-label={`React ${emoji}`}
                                aria-pressed={pressed}
                                onClick={() => {
                                  const name = smonHandle(nameRef.current) || "me";
                                  signalRef.current(tab, name, `react:${line.id}:${emoji}`);
                                  signalSendRef.current(tab, `react:${line.id}:${emoji}`);
                                  setMoreReacts(false);
                                  setReactOpen(null);
                                }}
                              >
                                {emoji}
                              </button>
                            );
                          })}
                          <button type="button" className="msg-react-more" aria-label="More reactions" aria-expanded={moreReacts} onClick={() => setMoreReacts((open) => !open)}>+</button>
                        </div>
                        {moreReacts ? (
                          <div className="msg-react-more-grid" role="group" aria-label="More reactions">
                            {MORE_REACTS.map((emoji) => {
                              const mine = smonHandle(smon) || "me";
                              const pressed = (reactions[line.id]?.[emoji] || []).includes(mine);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  aria-label={`React ${emoji}`}
                                  aria-pressed={pressed}
                                  onClick={() => {
                                    const name = smonHandle(nameRef.current) || "me";
                                    signalRef.current(tab, name, `react:${line.id}:${emoji}`);
                                    signalSendRef.current(tab, `react:${line.id}:${emoji}`);
                                    setMoreReacts(false);
                                    setReactOpen(null);
                                  }}
                                >
                                  {emoji}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        <div className="msg-actions">
                          <button type="button" onClick={() => { setQuoting({ id: line.id, name: line.self ? "You" : line.name, text: quotePreview(line.text) }); setReactOpen(null); }}><Reply size={15} strokeWidth={1.75} /> Reply</button>
                          <button type="button" onClick={() => void navigator.clipboard.writeText(line.text).catch(() => setFault("The message could not be copied."))}><Copy size={15} strokeWidth={1.75} /> Copy</button>
                          <button type="button" onClick={() => { setForwardLine(line); setReactOpen(null); }}><Forward size={15} strokeWidth={1.75} /> Forward</button>
                          <button type="button" onClick={() => { const next = pinnedId === line.id ? "" : line.id; savePinned(roomName, next); setPinnedId(next); setReactOpen(null); }}><Pin size={15} strokeWidth={1.75} /> {pinnedId === line.id ? "Unpin" : "Pin"}</button>
                          <button type="button" onClick={() => { setStarredIds(toggleStarred(roomName, line.id)); setReactOpen(null); }}><Star size={15} strokeWidth={1.75} /> {starredIds.includes(line.id) ? "Unstar" : "Star"}</button>
                          <button type="button" onClick={() => { setSelecting(true); setPickedIds([line.id]); setReactOpen(null); }}><CheckSquare size={15} strokeWidth={1.75} /> Select</button>
                          <button type="button" data-tone="bad" onClick={() => { setDeleteIds([line.id]); setReactOpen(null); }}><Trash2 size={15} strokeWidth={1.75} /> Delete</button>
                        </div>
                        <div className="msg-translate">
                          <button type="button" aria-pressed={autoTranslate} onClick={() => rememberTranslate({ auto: !autoTranslate })}><Languages size={15} strokeWidth={1.75} /> Auto translate {autoTranslate ? "on" : "off"}</button>
                          <div className="msg-translate-row">
                            <select aria-label="Translate from" value={translateFrom} onChange={(event) => rememberTranslate({ from: event.target.value })}>
                              {TRANSLATE_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                            </select>
                            <select aria-label="Translate to" value={translateTo} onChange={(event) => rememberTranslate({ to: event.target.value })}>
                              {TRANSLATE_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                            </select>
                          </div>
                          <button type="button" onClick={() => { const plain = fileCaption(line.text) || line.text; const target = preferredLang(); void translateLine(line.id, plain, sourceForTranslate(plain, isTranslateLang(translateFrom) ? translateFrom : "en", target), target); }}>Translate this message</button>
                        </div>
                      </div>,
                      document.body,
                    ) : null}
                    <button type="button" className="msg-react-open" aria-label="React" onClick={() => setReactOpen((current) => current === line.id ? null : line.id)}>👍</button>
                    <div className="msg-foot">
                      {(() => {
                        const chosen = Object.entries(reactions[line.id] || {}).filter(([, names]) => names.length);
                        if (!chosen.length) return <span className="msg-badge-slot" />;
                        const faces = chosen.map(([emoji]) => emoji).slice(0, 3).join("");
                        const total = chosen.reduce((sum, [, names]) => sum + names.length, 0);
                        const who = chosen.flatMap(([emoji, names]) => names.map((person) => `${person} ${emoji}`)).join(", ");
                        return (
                          <button type="button" className="msg-badge" title={who} aria-label={who} onClick={() => setReactOpen(line.id)}>
                            {faces}{total > 1 ? ` ${total}` : ""}
                          </button>
                        );
                      })()}
                      <div className="msg-meta">
                        {starredIds.includes(line.id) ? <Star size={12} strokeWidth={1.75} aria-label="Starred" /> : null}
                        {pinnedId === line.id ? <Pin size={12} strokeWidth={1.75} aria-label="Pinned" /> : null}
                        <time>{clockLabel(line.at)}</time>
                        {line.self ? (
                          <span className="msg-eye" data-read={seenIds[line.id] ? "open" : "closed"} aria-label={seenIds[line.id] ? "Seen" : "Not seen"}>
                            {seenIds[line.id] ? <Eye size={12} strokeWidth={1.75} /> : <EyeOff size={12} strokeWidth={1.75} />}
                            <span>{seenIds[line.id] ? "Seen" : "Sent"}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </>
            )}
          </div>
          <div className="pane-dock" aria-label="Panels beside this chat">
            {peopleRoom ? (
              <button type="button" title={peopleOpen ? "Hide people" : "Show people"} aria-label={peopleOpen ? "Hide people" : "Show people"} aria-pressed={peopleOpen} onClick={() => setPeopleOpen((open) => !open)}>
                <Users size={16} strokeWidth={1.75} />
              </button>
            ) : null}
            <button type="button" title={peerOpen ? "Hide details" : "Show details"} aria-label={peerOpen ? "Hide details" : "Show details"} aria-pressed={peerOpen} onClick={() => setPeerOpen((open) => !open)}>
              <PanelRight size={16} strokeWidth={1.75} />
            </button>
          </div>
          {peopleRoom ? <aside className="chat-people">
              {peopleOpen ? (
                <div className="pane-resize" role="separator" aria-orientation="vertical" aria-label="Resize people" aria-valuemin={180} aria-valuemax={360} aria-valuenow={peopleWidth} tabIndex={0} onPointerDown={resizePeople} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(360, Math.max(180, peopleWidth + (event.key === "ArrowLeft" ? 24 : -24))); setPeopleWidth(next); keepPane("smooth-orion-chat-people", next); }} />
              ) : null}
              <strong>People</strong>
              <em>{presence}</em>
              <p className="room-you">You · {tab === "private" && privateOn && !roomName.startsWith("friends-") ? roleOf(smon || nameRef.current) : "Member"} · Active</p>
              {roster.map((person) => (
                <button key={person.id} type="button" className="room-person" title={person.name} onClick={() => setMenu(person)}>
                  <Portrait name={person.name} photo={photoOf(person.name)} online />
                  <span>
                    <strong>{person.name}</strong>
                    <em>{roleOf(person.name)} · {linkWord(person.id)}</em>
                  </span>
                </button>
              ))}
              {menu && smonHandle(menu.name) !== smonHandle(smon) ? (
                <div className="chat-menu" role="menu" aria-label={`Friend ${menu.name}`}>
                  <button type="button" data-tone="good" title="Send a friend request" onClick={() => void requestFriend(menu)}>Add friend</button>
                </div>
              ) : null}
              {menu && tab === "public" ? (
                <div className="chat-menu" role="menu" aria-label={menu.name}>
                  <button type="button" title="Invite into the open group. A group can hold more than one person." disabled={Boolean(blocked[menu.id]) || !myPowers.includes("invite")} onClick={() => void invitePerson(menu)}>Invite</button>
                  {blocked[menu.id] ? (
                    <button type="button" data-tone="good" title="Unblock" onClick={() => unblockPerson(menu.id)}>Unblock</button>
                  ) : (
                    <button type="button" data-tone="bad" title="Block invites both ways" onClick={() => blockPerson(menu)}>Block</button>
                  )}
                </div>
              ) : null}
              {menu && tab === "private" && roomName.startsWith("friends-") ? (
                <div className="chat-menu" role="menu" aria-label={menu.name}>
                  <button type="button" title="Start an audio call" onClick={() => { setMenu(null); placeCall("audio"); }}>Audio</button>
                  <button type="button" title="Start a video call" onClick={() => { setMenu(null); placeCall("video"); }}>Video</button>
                </div>
              ) : null}
              {menu && tab === "private" && !roomName.startsWith("friends-") ? (
                <div className="chat-menu" role="menu" aria-label={menu.name}>
                  <button type="button" title="Start an audio call" onClick={() => { const peer = menu; setMenu(null); callViaRef.current = "room"; callMediaRef.current = callRoomRef.current; setCallName(peer.name); setCallPhase("outgoing"); void sendCallSignal("call:ask:audio"); void beginCall(peer.id, "audio"); }}>Audio</button>
                  <button type="button" title="Start a video call" onClick={() => { const peer = menu; setMenu(null); callViaRef.current = "room"; callMediaRef.current = callRoomRef.current; setCallName(peer.name); setCallPhase("outgoing"); void sendCallSignal("call:ask:video"); void beginCall(peer.id, "video"); }}>Video</button>
                  {privateRole === "creator" && smonHandle(menu.name) !== smonHandle(hostRef.current) ? (
                    <button type="button" aria-pressed={(grants[smonHandle(menu.name)] || []).includes("roles")} onClick={() => setAdmin(menu, !(grants[smonHandle(menu.name)] || []).includes("roles"))}>
                      {(grants[smonHandle(menu.name)] || []).includes("roles") ? "Remove admin" : "Make admin"}
                    </button>
                  ) : null}
                  {PRIVILEGES.filter((privilege) => privilege === "roles" ? privateRole === "creator" : myPowers.includes("roles")).map((privilege) => (
                    <button key={privilege} type="button" aria-pressed={(grants[smonHandle(menu.name)] || []).includes(privilege)} onClick={() => togglePrivilege(menu, privilege)}>{PRIVILEGE_LABEL[privilege]}</button>
                  ))}
                  {myPowers.includes("kick") && smonHandle(menu.name) !== smonHandle(hostRef.current) ? (
                    <button type="button" data-tone="bad" onClick={() => void kickPerson(menu)}>Remove</button>
                  ) : null}
                </div>
              ) : null}
            </aside> : null}
        </div>
        {callNotice ? <p className="chat-activity" role="status">{callNotice}</p> : null}
        {tab === "private" && privateOn && activities.length > 0 ? (
          <p className="chat-activity">{activities.map((item) => `${item.name}: ${item.text}`).join(" · ")}</p>
        ) : null}
        {typingLabel ? <p className="chat-typing">{typingLabel}</p> : null}
        {selecting ? (
          <div className="msg-select-bar" role="toolbar" aria-label="Selected messages">
            <strong>{pickedIds.length} selected</strong>
            <button type="button" disabled={!pickedIds.length} onClick={() => void navigator.clipboard.writeText(privateLines.filter((line) => pickedIds.includes(line.id)).map((line) => line.text).join("\n")).catch(() => setFault("The messages could not be copied."))}>Copy</button>
            <button type="button" data-tone="bad" disabled={!pickedIds.length} onClick={() => setDeleteIds(pickedIds)}>Delete</button>
            <button type="button" onClick={() => { setSelecting(false); setPickedIds([]); }}>Cancel</button>
          </div>
        ) : null}
        {quoting ? (
          <div className="chat-quote">
            <span>{quoting.name}</span>
            <strong>{quoting.text}</strong>
            <button type="button" aria-label="Cancel reply" onClick={() => setQuoting(null)}><X size={14} strokeWidth={1.75} /></button>
          </div>
        ) : null}
        {forwardLine ? (
          <div className="msg-sheet" role="dialog" aria-label="Forward message">
            <header>
              <strong>Forward</strong>
              <button type="button" aria-label="Close forward" onClick={() => setForwardLine(null)}><X size={14} strokeWidth={1.75} /></button>
            </header>
            <p>{quotePreview(forwardLine.text)}</p>
            {friends.filter((friend) => !friend.blocked).map((friend) => (
              <button key={friend.room} type="button" onClick={() => void forwardToFriend(forwardLine, friend)}>{friend.display || friend.name}</button>
            ))}
            {groups.map((group) => (
              <button key={group.id} type="button" onClick={() => forwardToGroup(forwardLine, group)}>{group.title}</button>
            ))}
            {friends.filter((friend) => !friend.blocked).length === 0 && groups.length === 0 ? <p>No other chat can take this message yet.</p> : null}
          </div>
        ) : null}
        {deleteIds.length ? (
          <div className="msg-sheet" role="dialog" aria-label="Delete message">
            <header>
              <strong>{deleteIds.length === 1 ? "Delete message" : `Delete ${deleteIds.length} messages`}</strong>
            </header>
            <p>This removes {deleteIds.length === 1 ? "it" : "them"} from this device.</p>
            <button type="button" data-tone="bad" onClick={() => dropPrivateLines(deleteIds)}>Delete</button>
            <button type="button" onClick={() => setDeleteIds([])}>Cancel</button>
          </div>
        ) : null}
        <form
          className="chat-compose"
          onSubmit={(event) => {
            event.preventDefault();
            if (unpackKey(draft)) {
              joinWithKey(draft);
              return;
            }
            const which = tab === "public" ? "public" : "private";
            if (tab === "private" && !privateReady && !friendQueue) {
              if (unpackKey(joinKey)) joinWithKey();
              else setFault("Type an access key to join a private group.");
              return;
            }
            if (draft.trim() || heldFile) {
              if (which === "public") void sendPublic();
              else void sendPrivate();
            }
          }}
        >
          <div className="chat-entry">
            <button type="button" className="tool" title="Attach a file" aria-label="Attach a file" disabled={!shareRoom() || hearing || shooting || Boolean(callPhase)} onClick={() => attachPicker.current?.click()}>
              <Plus size={18} strokeWidth={1.75} />
            </button>
            <textarea
              value={draft}
              rows={1}
              placeholder={tab === "private" && !privateReady && !friendQueue ? "Type an access key" : "Type a message..."}
              title={tab === "private" && !privateReady && !friendQueue ? "Type an access key" : "Type a message"}
              disabled={tab === "public" && (!publicReady || Boolean(nameCheck))}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (unpackKey(draft)) {
                    joinWithKey(draft);
                    return;
                  }
                  if (tab === "public") void sendPublic();
                  else if (privateReady || friendQueue) void sendPrivate();
                  else setFault("Type an access key to join a private group.");
                }
              }}
            />
            <button type="button" className="tool" title="Emoji" aria-label="Emoji" aria-pressed={emojiOpen} onClick={() => setEmojiOpen((open) => !open)}>
              <Smile size={16} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="auto-reply"
              title={standIn ? "Turn off auto reply" : "Auto reply"}
              aria-label={standIn ? "Turn off auto reply" : "Auto reply"}
              aria-pressed={standIn}
              data-active={standIn}
              onClick={toggleStandIn}
            >
              <Sparkles size={16} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="tool"
              title="Attach a file"
              aria-label="Attach a file"
              disabled={!shareRoom() || hearing || shooting || Boolean(callPhase)}
              onClick={() => attachPicker.current?.click()}
            >
              <Paperclip size={16} strokeWidth={1.75} />
            </button>
            <input
              ref={attachPicker}
              type="file"
              hidden
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (picked) void attachFile(picked);
              }}
            />
            <button
              type="button"
              className="tool"
              title="Camera"
              aria-label="Camera"
              disabled={!shareRoom() || hearing || shooting || Boolean(callPhase)}
              onClick={() => void openCamera()}
            >
              <Camera size={16} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="capture"
              title={hearing ? "Recording" : "Microphone"}
              aria-label={hearing ? "Recording" : "Microphone"}
              aria-pressed={hearing || voiceLab}
              data-active={hearing || voiceLab}
              disabled={!shareRoom() || shooting || Boolean(callPhase)}
              onClick={() => void openVoice()}
            >
              <Mic size={16} strokeWidth={1.75} />
            </button>
            <button
              type="submit"
              title={sendLabel}
              aria-label={sendLabel}
              disabled={unpackKey(draft) ? false : tab === "public" ? !publicReady || Boolean(nameCheck) || (!draft.trim() && !heldFile) : (privateReady || friendQueue) ? !draft.trim() && !heldFile : !unpackKey(joinKey)}
            >
              <Send size={16} strokeWidth={1.75} />
            </button>
          </div>
          {heldFile ? (
            <div className="chat-staged" aria-label="Selected file">
              {heldFile.mime.startsWith("image/") ? <img src={heldFile.url} alt="" /> : heldFile.mime.startsWith("video/") || /\.(webm|mp4)$/i.test(heldFile.name) ? <video src={heldFile.url} controls playsInline /> : <strong>{heldFile.name}</strong>}
              <button type="button" className="quiet" onClick={() => attachPicker.current?.click()}>Change</button>
              <button type="button" className="quiet" onClick={clearHeldFile}>Cancel</button>
            </div>
          ) : null}
          {emojiOpen ? (
            <div className="emoji-row" role="group" aria-label="Insert emoji">
              {REACTS.map((emoji) => (
                <button key={emoji} type="button" aria-label={`Insert ${emoji}`} onClick={() => { setDraft((value) => `${value}${emoji}`); setEmojiOpen(false); }}>{emoji}</button>
              ))}
            </div>
          ) : null}
        </form>
      </div>
      <aside className="desk-peer" aria-label="Peer">
        {peerOpen ? (
          <div className="pane-resize" role="separator" aria-orientation="vertical" aria-label="Resize details" aria-valuemin={220} aria-valuemax={420} aria-valuenow={peerWidth} tabIndex={0} onPointerDown={resizePeer} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(420, Math.max(220, peerWidth + (event.key === "ArrowLeft" ? 24 : -24))); setPeerWidth(next); keepPane("smooth-orion-chat-peer", next); }} />
        ) : null}
        <header>
          <Portrait name={chatTitle} photo={openFriend ? photoOf(openFriend.name) : ""} />
          <strong>{chatTitle}</strong>
          <em>{openFriend ? (friendIsOnline(openFriend.name) ? "Online" : "Offline") : presence}</em>
        </header>
        <div className="desk-tabs" role="tablist">
          {(["details", "relay", "media", "files"] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={peerTab === id} data-active={peerTab === id} onClick={() => setPeerTab(id)}>{id === "details" ? "Details" : id === "relay" ? "Relay" : id === "media" ? "Media" : "Files"}</button>
          ))}
        </div>
        {peerTab === "relay" ? (
          <section className="desk-signal" data-mode={signal} aria-label="Signaling">
            <span>Signaling</span>
            <strong>{signal === "local" ? "Local network" : signal === "nostr" ? "Public relays" : "My relay"}</strong>
            <label className="path-pick" data-mode={signal}>
              <select aria-label="Signaling path" value={signal} onChange={(event) => { const mode = event.target.value as SignalMode; setSignalMode(mode); setSignal(mode); }}>
                <option value="local">Local network</option>
                <option value="nostr">Public relays</option>
                <option value="custom">My relay</option>
              </select>
            </label>
            <RelayGuide signal={signal} onCreate={() => { void createMyRelay(); }} onJoined={applyJoin} onAdminChanged={(body) => { void refreshRelayAdmin(body); }} status={relayStatus} />
            <p>{signalLabel(signal)}</p>
          </section>
        ) : null}
        {peerTab === "details" ? (
          <div className="desk-security">
            <p className="desk-link" data-ready={linkOpen ? "yes" : "no"} data-tone={linkOpen && count > 0 ? "good" : linkOpen || dmChat ? "warn" : "bad"}>{linkSummary}</p>
            <p data-tone={posture === "safe" ? "good" : posture === "probing" ? "warn" : "bad"}>{postureTitle}</p>
            <div className="link-meter">
              <p>Connection</p>
              {linkPeerCount === 0 ? <p data-tone="muted">{peerLinkStatus}</p> : Object.keys(linkHealth).map((id) => <p key={id} data-tone="good">{linkWord(id)}</p>)}
            </div>
            <p><span>Connection</span><strong data-tone={linkOpen ? "good" : "warn"}>{linkTitle}</strong></p>
            <p><span>Encryption</span><strong data-tone={sealOpen ? "good" : "bad"}>{sealOpen ? "ML-DSA-65 · AES-GCM" : "Not open"}</strong></p>
            <p><span>{dmChat ? "Identity" : "Key"}</span><strong data-tone={openBond?.fingerprint && !openBond.warn ? "good" : openBond?.warn ? "bad" : "warn"}>{openBond?.fingerprint && !openBond.warn ? "Verified" : openBond?.warn ? "Changed" : "Not verified"}</strong></p>
            <p><span>Peer ID</span><strong data-tone={openBond?.peer ? "good" : "muted"}>{openBond?.peer ? `${openBond.peer.slice(0, 4)}…${openBond.peer.slice(-4)}` : "Not measured"}</strong></p>
            <p><span>RTT</span><strong data-tone={linkRttMs != null ? "good" : "muted"}>{rttLabel}</strong></p>
            {openBond?.warn ? <p data-tone="bad">{openBond.warn}</p> : null}
            {openBond?.fingerprint ? <button type="button" data-tone={copiedPrint ? "good" : undefined} aria-live="polite" onClick={() => void copyFingerprint(openBond.fingerprint)}><Copy size={16} strokeWidth={1.75} /> {copiedPrint ? "Copied" : "Copy fingerprint"}</button> : null}
            <p className="desk-about"><span>About</span>{signal === "local" ? "Local network only. A person on another network needs a public relay or a relay you run." : signalLabel(signal)}</p>
          </div>
        ) : null}
        {peerTab === "media" ? (
          <div className="desk-gallery">
            {sharedMedia.map(([id, file]) => file.mime.startsWith("video/") || /\.(webm|mp4)$/i.test(file.name) ? <VisibleVideo key={id} src={file.url} /> : <img key={id} src={file.url} alt={file.name} />)}
            {sharedMedia.length === 0 ? <p>No photos or video in this session.</p> : null}
          </div>
        ) : null}
        {peerTab === "files" ? (
          <ul>
            {sharedFiles.map(([id, file]) => <li key={id}><a href={file.url} download={file.name}>{file.name}</a> {file.size ? formatBytes(file.size) : ""}</li>)}
            {sharedFiles.length === 0 ? <li>No other files in this session.</li> : null}
          </ul>
        ) : null}
        {peerTab === "details" && chatChosen ? (
          <div className="desk-actions">
            <p>This room</p>
            <button type="button" aria-pressed={recoveryMode} data-active={recoveryMode} onClick={() => setRecoveryMode((on) => !on)}><Plus size={16} strokeWidth={1.75} /> Join group</button>
            {privateOn ? <button type="button" onClick={closePrivate}><LogOut size={16} strokeWidth={1.75} /> Disconnect</button> : null}
            <button type="button" aria-pressed={roomNotify} data-active={roomNotify} onClick={toggleRoomNotify}>{roomNotify ? <Bell size={16} strokeWidth={1.75} /> : <BellOff size={16} strokeWidth={1.75} />} {roomNotify ? "Notifications on" : "Notifications off"}</button>
          </div>
        ) : null}
        {peerTab === "details" && openFriend ? (
          <div className="desk-actions">
            <p>This person</p>
            <button type="button" disabled={!privateOn} onClick={() => placeCall("audio")}><Phone size={16} strokeWidth={1.75} /> Audio call</button>
            <button type="button" disabled={!privateOn} onClick={() => placeCall("video")}><Video size={16} strokeWidth={1.75} /> Video call</button>
            <button type="button" onClick={() => attachPicker.current?.click()}><Paperclip size={16} strokeWidth={1.75} /> Share a file</button>
            <button type="button" onClick={sendLocation}><MapPin size={16} strokeWidth={1.75} /> Send location</button>
            <button type="button" onClick={() => deleteMessages(openFriend)}><Trash2 size={16} strokeWidth={1.75} /> Delete messages</button>
            {inviteGroups.map((group) => (
              <button key={group.id} type="button" onClick={() => void inviteFriend(openFriend, group.id)}><UserPlus size={16} strokeWidth={1.75} /> Invite to {group.title}</button>
            ))}
            {inviteGroups.length === 0 ? <p>No group on this device can take an invite.</p> : null}
            {openBond?.warn ? <button type="button" onClick={() => clearKeyWarning(openBond)}><Shield size={16} strokeWidth={1.75} /> Keep the previous key</button> : null}
            <button type="button" data-tone="bad" onClick={() => removeFriend(openFriend, false)}><UserMinus size={16} strokeWidth={1.75} /> Unfriend</button>
            <button type="button" data-tone="bad" onClick={() => removeFriend(openFriend, true)}><Ban size={16} strokeWidth={1.75} /> Block</button>
          </div>
        ) : null}
        {peerTab === "details" && openGroupRoom && !openFriend ? (
          <div className="desk-actions">
            <p>People in this group</p>
            {privatePeople.length === 0 ? <p>Nobody else is in this group right now.</p> : privatePeople.map((person) => (
              <button key={person.id} type="button" data-tone="bad" disabled={!myPowers.includes("kick")} onClick={() => void kickPerson(person)}><UserMinus size={16} strokeWidth={1.75} /> Remove {person.name}</button>
            ))}
            {myPowers.includes("invite") && friends.some((friend) => !friend.blocked) ? (
              <form onSubmit={(event) => { event.preventDefault(); const friend = friends.find((item) => item.room === invitePick && !item.blocked); if (friend) void inviteFriend(friend); }}>
                <label>
                  Invite a friend
                  <select aria-label="Choose a friend" value={invitePick} onChange={(event) => setInvitePick(event.target.value)}>
                    <option value="">Choose a friend</option>
                    {friends.filter((friend) => !friend.blocked).map((friend) => (
                      <option key={friend.room} value={friend.room}>{friend.display || friend.name}</option>
                    ))}
                  </select>
                </label>
                <button type="submit" disabled={!invitePick}><UserPlus size={16} strokeWidth={1.75} /> Send invite</button>
              </form>
            ) : null}
            <button type="button" onClick={() => void leaveGroup(openGroupRoom)}><LogOut size={16} strokeWidth={1.75} /> Leave group</button>
            {openGroupRoom.creator ? <button type="button" data-tone="bad" onClick={() => setDeleteAsk(true)}><Trash2 size={16} strokeWidth={1.75} /> Delete group for everyone</button> : null}
          </div>
        ) : null}
      </aside>
      {offlineFlash ? <p className="net-flash" role="status">{OFFLINE_IMAGE_WARN}</p> : null}
    </section>
  );
}

export default function Room(props: Parameters<typeof RoomLive>[0]) {
  const [ready, setReady] = useState(false);
  const [fault, setFault] = useState("");
  useEffect(() => {
    let gone = false;
    loadAddressKey().then(() => loadDeviceIdentity()).then(() => signedClientWho()).then(() => {
      announceRelayIdentity();
      if (!gone) setReady(true);
    }).catch((error: unknown) => {
      if (!gone) setFault(error instanceof Error ? error.message : "The address key could not be read.");
    });
    return () => {
      gone = true;
    };
  }, []);
  if (fault) return <p className="chat-fault" role="alert">{fault}</p>;
  if (!ready) return <p className="chat-net">Opening the address key on this device.</p>;
  return <RoomLive {...props} />;
}
