"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Identity from "./identity";
import { GlobalPrivacyCard } from "./global-chat";
import OrionMark from "./orion-mark";
import ChatSettings from "./chat-settings";
import Room from "./room";
import EyeView from "./eye";
import Broadcast from "./broadcast";
import OssLicences from "./oss-licences";
import AboutPolicy from "./about-policy";
import Fold from "./fold";
import { stationById } from "@/lib/broadcast";
import { TOPIC_LABEL, TOPICS, type Topic } from "@/lib/global-chat";
import { loadFriends, loadPortraits, loadPrefs, type KeptFriend } from "@/lib/chat-keep";
import { modelLabel, PROVIDERS, type ProviderId } from "@/lib/models";
import pkg from "@/package.json";
import { keptHandle } from "@/lib/name-chain";
import { shellPlatform } from "@/lib/shell-host";
import { smonHandle } from "@/lib/smon";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";
import { noteDashEvent, recordPeers } from "@/lib/dash-live";
import { bindActivityAutosave, bindErrorCapture, bindNetworkCapture, noteActivity } from "@/lib/activity-log";
import { markAutoUpdateCheck, shouldSkipAutoUpdateCheck } from "@/lib/update-check";
import CommandPalette from "./command-palette";
import SituationBrief from "./situation-brief";
import GlassBox from "./glass-box";
import type { Headline } from "@/lib/news";
import type { BriefPin } from "@/lib/mission-brief";

type UpdateSnapshot = {
  current: string;
  updateAvailable: boolean;
  scheme?: string;
  error?: string;
  latest: { tag: string; name: string; notes: string; url: string; publishedAt?: string } | null;
  releases?: { tag: string; name: string; notes: string; url: string; publishedAt?: string }[];
};

let updateFlight: Promise<UpdateSnapshot> | null = null;
let updateMemo: UpdateSnapshot | null = null;

async function loadUpdateSnapshot(force: boolean) {
  if (!force && updateFlight) return updateFlight;
  if (!force && updateMemo && shouldSkipAutoUpdateCheck()) return updateMemo;
  const task = (async () => {
    const response = await fetch(force ? "/api/update?force=1" : "/api/update", { cache: "no-store" });
    const body = (await response.json()) as UpdateSnapshot;
    updateMemo = body;
    if (!force) markAutoUpdateCheck();
    return body;
  })().finally(() => {
    if (updateFlight === task) updateFlight = null;
  });
  updateFlight = task;
  return task;
}
import { guessMainLang, loadMainLang, saveMainLang } from "@/lib/app-lang";
import { DM_COUNT_EVENT, POST_COUNT_EVENT, postCounts } from "@/lib/post-counts";
import { TRANSLATE_LANGS } from "@/lib/live-translation/languages";
import Dashboard from "./dashboard";
import StudioDesk from "./studio-desk";
import AppearanceControls from "./appearance-controls";
import { NAV_ICON, OrionIcon } from "./orion-icons";
import { applyAppearance, readAppearance } from "@/lib/appearance";
import { readWatched, type WatchedStation } from "@/lib/watched";
import {
  AlertCircle,
  AtSign,
  Check,
  CircleCheck,
  Copy,
  Eye,
  EyeOff,
  Globe,
  User,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  Code2,
  Cpu,
  Flame,
  Gamepad2,
  MessageCircle,
  MessageSquare,
  Mail,
  Music2,
  Orbit,
  Radio,
  Shield,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Settings,
  Smile,
  Sparkles,
  PenLine,
  Unlink,
  Unplug,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

const TOPIC_ICON: Record<Topic, LucideIcon> = {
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

type View = "dashboard" | "desk" | "room" | "global" | "stations" | "eye" | "account" | "linking" | "preferences" | "updates";
const VIEWS: View[] = ["dashboard", "desk", "room", "global", "stations", "eye", "account", "linking", "preferences", "updates"];
type XUser = { id: string; name: string; username: string; profileImageUrl?: string };
type Post = { id: string; text: string; url: string; createdAt: string };
type DayCount = { replies: number; drafts: number; posts: number };
type Stats = { replies: number; drafts: number; posts: number; days: Record<string, DayCount> };
type Track = {
  title: string;
  artists: string;
  album: string;
  art?: string;
  url: string;
  progressMs: number;
  durationMs: number;
  isPlaying: boolean;
};
type RecentTrack = { title: string; artists: string; art?: string; url: string; playedAt: string };
type Status = {
  grok: boolean;
  grokSource: "saved" | "environment" | null;
  xConfigured: boolean;
  xSource: "saved" | "environment" | null;
  xConnected: boolean;
  spotifyConfigured: boolean;
  spotifySource: "saved" | "environment" | null;
  spotifyConnected: boolean;
  spotifyUser: { id: string; name: string; image?: string } | null;
  googleConnected: boolean;
  googleUser: { sub: string; email: string; name: string; picture?: string; linkedAt: string } | null;
  user: XUser | null;
  posts: Post[];
  stats: Stats;
  provider: string;
  model: string;
  modelLabel: string;
  tier: "free" | "paid";
  llm: boolean;
  llmSource: "saved" | "environment" | null;
  keys: Record<string, boolean>;
  savedKeys: Record<string, boolean>;
  callbackUrl: string;
  spotifyCallbackUrl: string;
  googleCallbackUrl: string;
  grokBotConfigured?: boolean;
  mcpEnabled?: boolean;
  mcpUrl?: string;
};

const NAV: { id: View; label: string; short: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { id: "desk", label: "Studio", short: "Studio", icon: PenLine },
  { id: "room", label: "Inbox", short: "Inbox", icon: MessageCircle },
  { id: "global", label: "Global chat", short: "Global", icon: Globe },
  { id: "stations", label: "Live Streams", short: "Live", icon: Radio },
  { id: "eye", label: "Sola Skimer", short: "Sky", icon: Orbit },
  { id: "account", label: "Profile", short: "You", icon: User },
  { id: "preferences", label: "Preferences", short: "Prefs", icon: Settings },
  { id: "linking", label: "Account linking", short: "Links", icon: Unplug },
  { id: "updates", label: "About", short: "About", icon: RefreshCw },
];

const ERRORS: Record<string, string> = {
  x_client: "This copy of Smooth Orion does not have an X app yet. You can still preview and share posts.",
  x_denied: "X authorization was cancelled.",
  x_state: "That login could not be verified. Connect again.",
  x_token: "X did not finish signing you in.",
  spotify_client: "Add a Spotify client ID and secret before connecting.",
  spotify_denied: "Spotify authorization was cancelled.",
  spotify_state: "That Spotify login could not be verified. Connect again.",
  spotify_token: "Spotify did not finish signing you in.",
  google_client: "This copy of Smooth Orion does not have a Google client ID yet.",
  google_denied: "Google authorization was cancelled.",
  google_state: "That Google login could not be verified. Link again.",
  google_token: "Google did not finish signing you in.",
};

export default function Studio({ shell = "web" }: { shell?: "web" | "android" | "desktop" }) {
  const phone = shell === "android";
  const packaged = shell !== "web";
  const [view, setView] = useState<View>("dashboard");
  const [tvOn, setTvOn] = useState(false);
  const [floatTv, setFloatTv] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [onlineFriends, setOnlineFriends] = useState<string[]>([]);
  const [portrait, setPortrait] = useState("");
  const [syncNames, setSyncNames] = useState(false);
  const [network, setNetwork] = useState<{ on: boolean; peers: number; since: number | null; privateNet: boolean; people: { id: string; name: string }[] }>({ on: false, peers: 0, since: null, privateNet: false, people: [] });
  const [watched, setWatched] = useState<WatchedStation[]>([]);
  const [friendOpen, setFriendOpen] = useState<{ room: string; token: number } | null>(null);
  const [shareRooms, setShareRooms] = useState({ public: false, private: false });
  const [liveChat, setLiveChat] = useState<{
    lines: { id: string; name: string; text: string; self: boolean; at: number }[];
    ready: boolean;
    held: boolean;
    gifs: Record<string, string>;
  }>({ lines: [], ready: false, held: false, gifs: {} });
  const [stationOffer, setStationOffer] = useState<{ id: string; from: string } | null>(null);
  const [liveStation, setLiveStation] = useState("");
  const [playToken, setPlayToken] = useState(0);
  const [livePlay, setLivePlay] = useState<{ stream: string; title: string; kind: "tv" | "radio"; group: string } | null>(null);
  const [policy, setPolicy] = useState<"unknown" | "yes" | "no">("unknown");
  const [aboutTab, setAboutTab] = useState<"overview" | "policy" | "licences">("overview");
  const [mainLang, setMainLang] = useState("en");
  const [needLang, setNeedLang] = useState(false);
  const [smon, setSmon] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateSnapshot | null>(null);
  const [applying, setApplying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [autoOn, setAutoOn] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [installPhase, setInstallPhase] = useState<"idle" | "installing" | "ready" | "confirm" | "done" | "failed">("idle");
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateLogs, setUpdateLogs] = useState<{ id: number; text: string; tone: "info" | "good" | "bad"; at: number }[]>([]);
  const [eyeOpen, setEyeOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [paletteHeadlines, setPaletteHeadlines] = useState<Headline[]>([]);
  const [skyJump, setSkyJump] = useState<{ box: string; lat: number; lon: number; label: string } | null>(null);
  const [aside, setAside] = useState(false);
  const [railWidth, setRailWidth] = useState(300);
  const [postsUnread, setPostsUnread] = useState(0);
  const [sharePost, setSharePost] = useState<{ id: string; caption: string; topic: Topic } | null>(null);
  const [dmUnread, setDmUnread] = useState(0);
  const [planet, setPlanet] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState<{ tone: "bad" | "good"; text: string } | null>(null);
  const [updateClosed, setUpdateClosed] = useState("");
  const [provider, setProvider] = useState<ProviderId>("xai");
  const [providerKey, setProviderKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [grokUrl, setGrokUrl] = useState("");
  const [grokToken, setGrokToken] = useState("");
  const [grokNote, setGrokNote] = useState("");
  const [mcpToken, setMcpToken] = useState("");
  const [linkBusy, setLinkBusy] = useState<"" | "x" | "spotify" | "google" | "grok" | "model">("");
  const [modelNote, setModelNote] = useState("");
  const [model, setModel] = useState("grok-4.7");
  const [showSecret, setShowSecret] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showSpotify, setShowSpotify] = useState(false);
  const [showXCreds, setShowXCreds] = useState(true);
  const [showSpotifyCreds, setShowSpotifyCreds] = useState(true);
  const credsReady = useRef(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<"x" | "spotify" | null>(null);
  const [spotifyId, setSpotifyId] = useState("");
  const [spotifySecret, setSpotifySecret] = useState("");
  const [now, setNow] = useState<Track | null>(null);
  const [recentTracks, setRecentTracks] = useState<RecentTrack[]>([]);
  const [syncedAt, setSyncedAt] = useState(0);
  const [tick, setTick] = useState(0);
  const [clock, setClock] = useState<Date | null>(null);
  const knownModel = useRef<string | null>(null);
  const knownProvider = useRef<string | null>(null);
  const checkSeq = useRef(0);
  const grabbed = useRef("");
  const [callOn, setCallOn] = useState(false);
  const freshTimer = useRef(0);
  const networkRef = useRef(network);
  const logSeq = useRef(0);
  const updateLogRef = useRef<HTMLOListElement>(null);
  const INSTALL_KEY = "smooth-orion-install";
  const version = updateInfo?.current || pkg.version;

  useEffect(() => {
    const pull = () => setPortrait(loadPrefs().photo);
    pull();
    window.addEventListener("orion-chat-prefs", pull);
    return () => window.removeEventListener("orion-chat-prefs", pull);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextView = params.get("view");
    if (nextView && VIEWS.includes(nextView as View)) {
      setView(nextView as View);
      if (nextView === "room" || nextView === "global") setRoomOpen(true);
      if (nextView === "eye") setEyeOpen(true);
    }
    const code = params.get("error");
    const detail = params.get("m");
    if (code) setNotice({ tone: "bad", text: detail || ERRORS[code] || "Something went wrong." });
    if (params.get("connected") === "1") setNotice({ tone: "good", text: "X is connected." });
    if (params.get("spotify") === "1") setNotice({ tone: "good", text: "Spotify is with you. The studio will follow the song." });
    if (params.get("google") === "1") setNotice({ tone: "good", text: "Google account linked on this device." });
    const keep = new URLSearchParams();
    if (nextView && VIEWS.includes(nextView as View) && nextView !== "dashboard") keep.set("view", nextView);
    if (nextView === "eye") {
      for (const key of ["depth", "body", "cam"]) {
        const value = params.get(key);
        if (value) keep.set(key, value);
      }
    }
    window.history.replaceState({}, "", keep.size ? `/?${keep}` : "/");

    const interrupted = window.sessionStorage.getItem("smooth-orion-install");
    if (interrupted) {
      window.sessionStorage.removeItem("smooth-orion-install");
      setInstallPhase("failed");
      setUpdateLogs((current) => [...current, { id: Date.now(), text: `Install of ${interrupted} stopped when the app reloaded. Check the version, then try again if it is still old.`, tone: "bad", at: Date.now() }]);
    }
    setPolicy(window.localStorage.getItem("smooth-orion-policy") === "2026-12" ? "yes" : "no");
    const keptLang = loadMainLang();
    setMainLang(keptLang || guessMainLang());
    setNeedLang(!keptLang);
    setSmon(keptHandle() ?? "");
    const counts = postCounts();
    setPostsUnread(counts.unread);
    void loadStatus();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    applyAppearance(readAppearance());
    bindActivityAutosave();
    bindNetworkCapture();
    bindErrorCapture();
    const onPalette = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onPalette);
    const onBrief = () => setBriefOpen(true);
    window.addEventListener("orion-open-brief", onBrief);
    const onSky = (event: Event) => {
      const place = (event as CustomEvent<{ box: string; lat: number; lon: number; label: string }>).detail;
      if (!place?.box) return;
      setSkyJump(place);
      setEyeOpen(true);
      go("eye");
    };
    window.addEventListener("orion-sky-jump", onSky);
    const localOnly = window.localStorage.getItem("smooth-orion-local-only") === "on";
    void fetch("/api/news", { cache: "no-store", headers: localOnly ? { "x-orion-local-only": "1" } : undefined }).then(async (response) => {
      const body = response.ok ? await response.json().catch(() => null) as { headlines?: Headline[] } | null : null;
      if (Array.isArray(body?.headlines)) setPaletteHeadlines(body.headlines);
    }).catch(() => undefined);
    noteActivity({ kind: "session", dir: "local", text: "App opened", detail: "This device started Smooth Orion" });
    return () => {
      window.removeEventListener("keydown", onPalette);
      window.removeEventListener("orion-sky-jump", onSky);
      window.removeEventListener("orion-open-brief", onBrief);
    };
  }, []);

  useEffect(() => {
    const onPublic = (event: Event) => {
      const detail = (event as CustomEvent<{ on?: boolean; peers?: number; privateNet?: boolean; people?: { id?: string; name?: string }[] }>).detail;
      const on = Boolean(detail?.on);
      const peers = typeof detail?.peers === "number" ? detail.peers : 0;
      const privateNet = Boolean(detail?.privateNet);
      const people = Array.isArray(detail?.people)
        ? detail.people.flatMap((person) => (person && typeof person.id === "string" && typeof person.name === "string" && person.name ? [{ id: person.id, name: person.name }] : []))
        : [];
      const current = networkRef.current;
      if (current.privateNet !== privateNet) noteActivity({ kind: "connection", dir: "local", text: privateNet ? "Private chats on" : "Private chats off" });
      if (current.peers !== peers) noteActivity({ kind: "peer", dir: "local", text: peers ? `${peers} peer${peers === 1 ? "" : "s"} seen from this device` : "No peers seen from this device" });
      const next = { on, peers, privateNet, people, since: on || privateNet ? current.since ?? Date.now() : null };
      networkRef.current = next;
      setNetwork(next);
    };
    window.addEventListener("orion-public", onPublic);
    const timer = window.setInterval(() => recordPeers(networkRef.current.peers), 60_000);
    return () => {
      window.removeEventListener("orion-public", onPublic);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const refreshPosts = () => {
      const counts = postCounts();
      setPostsUnread(counts.unread);
    };
    const refreshDms = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      setDmUnread(typeof count === "number" && count > 0 ? count : 0);
    };
    refreshPosts();
    window.addEventListener(POST_COUNT_EVENT, refreshPosts);
    window.addEventListener(DM_COUNT_EVENT, refreshDms);
    return () => {
      window.removeEventListener(POST_COUNT_EVENT, refreshPosts);
      window.removeEventListener(DM_COUNT_EVENT, refreshDms);
    };
  }, []);

  networkRef.current = network;
  useEffect(() => {
    recordPeers(network.peers);
    noteDashEvent("peers", network.peers ? `${network.peers} peer${network.peers === 1 ? "" : "s"} seen from this device` : "No peers seen from this device");
  }, [network.peers]);

  useEffect(() => {
    if (!updateInfo) return;
    if (updateInfo.updateAvailable && updateInfo.latest) {
      noteDashEvent("update", `${updateInfo.latest.tag} is available`);
      noteActivity({ kind: "update", dir: "in", text: `${updateInfo.latest.tag} is available`, detail: "Release check" });
    } else if (!updateInfo.error) {
      noteDashEvent("update", `Up to date on ${updateInfo.current}`);
      noteActivity({ kind: "update", dir: "local", text: `Up to date on ${updateInfo.current}`, detail: "Release check" });
    }
  }, [updateInfo]);

  useEffect(() => {
    if (view !== "dashboard") return;
    setWatched(readWatched());
  }, [view, liveStation, playToken]);

  useEffect(() => {
    const enabled = window.localStorage.getItem("smooth-orion-auto-update") !== "off";
    setAutoOn(enabled);
    if (!enabled) return;
    // The check itself does not block startup, and it does not restart the app.
    void checkForUpdates();
    const timer = window.setInterval(() => void checkForUpdates(), 15 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkForUpdates();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    const update = () => setClock(new Date());
    update();
    const timer = window.setInterval(update, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const statusFault = useRef(false);
  async function loadStatus() {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) {
      if (!statusFault.current) {
        statusFault.current = true;
        setNotice({ tone: "bad", text: "Could not load account state on this device." });
      }
      return;
    }
    statusFault.current = false;
    const next = (await response.json()) as Status;
    setStatus(next);
    const incoming = next.model || "grok-4.7";
    const incomingProvider = (PROVIDERS.some((item) => item.id === next.provider) ? next.provider : "xai") as ProviderId;
    setProvider((current) => {
      if (knownProvider.current === null || current === knownProvider.current) {
        knownProvider.current = incomingProvider;
        return incomingProvider;
      }
      knownProvider.current = incomingProvider;
      return current;
    });
    setModel((current) => {
      if (knownModel.current === null || current === knownModel.current) {
        knownModel.current = incoming;
        return incoming;
      }
      knownModel.current = incoming;
      return current;
    });
  }

  useEffect(() => {
    const pull = () => {
      if (document.visibilityState === "hidden") return;
      void loadStatus();
    };
    const timer = window.setInterval(pull, 12000);
    window.addEventListener("focus", pull);
    window.addEventListener("orion-session-refresh", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", pull);
      window.removeEventListener("orion-session-refresh", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, []);

  useEffect(() => {
    if (!status?.spotifyConnected) {
      setNow(null);
      setRecentTracks([]);
      return;
    }
    let stop = false;
    async function pull() {
      const response = await fetch("/api/spotify/now", { cache: "no-store" });
      if (!response.ok || stop) return;
      const payload = await response.json();
      if (stop) return;
      setNow(payload.playing || null);
      setRecentTracks(payload.recent || []);
      setSyncedAt(Date.now());
      if (payload.error && !payload.connected) {
        setStatus((current) => (current ? { ...current, spotifyConnected: false, spotifyUser: null } : current));
      }
    }
    void pull();
    // Listening status updates on its own while Spotify is connected.
    const timer = window.setInterval(pull, 4000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void pull();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status?.spotifyConnected]);

  useEffect(() => {
    if (!status || credsReady.current) return;
    credsReady.current = true;
    setShowXCreds(false);
    setShowSpotifyCreds(!status.spotifyConfigured);
  }, [status]);

  useEffect(() => {
    if (!now?.isPlaying) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [now?.isPlaying, now?.title, syncedAt]);

  async function saveSettings(event?: { preventDefault: () => void }) {
    event?.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          providerKey: providerKey || undefined,
          xClientId: clientId || undefined,
          xClientSecret: clientSecret || undefined,
          spotifyClientId: spotifyId || undefined,
          spotifyClientSecret: spotifySecret || undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not save.");
      setStatus(payload);
      setProviderKey("");
      setClientId("");
      setClientSecret("");
      setSpotifyId("");
      setSpotifySecret("");
      setNotice({ tone: "good", text: "Saved on this machine for this browser." });
      return true;
    } catch (error) {
      setNotice({ tone: "bad", text: error instanceof Error ? error.message : "Could not save." });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function clearKey(field: "provider" | "xClientId" | "xClientSecret" | "spotifyClientId") {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        field === "spotifyClientId"
          ? { spotifyClientId: null, spotifyClientSecret: null }
          : field === "provider"
            ? { provider, providerKey: null }
            : { [field]: null },
      ),
    });
    if (response.ok) setStatus(await response.json());
  }

  async function connectSpotify() {
    setNotice(null);
    setLinkBusy("spotify");
    if (!status?.spotifyConfigured && (!spotifyId.trim() || !spotifySecret.trim())) {
      setShowSpotifyCreds(true);
      setNotice({ tone: "bad", text: "Add the Spotify Client ID and secret in this card, then link again." });
      window.setTimeout(() => document.getElementById("spotify-id")?.focus(), 0);
      setLinkBusy("");
      return;
    }
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || (model && model !== status?.model) || (status && provider !== status.provider)) {
      const saved = await saveSettings();
      if (!saved) {
        setLinkBusy("");
        return;
      }
    }
    window.location.href = "/api/spotify/connect";
  }

  async function openWatched(id: string) {
    const station = stationById(id);
    if (station && (station.kind === "camera" || (station.stream?.startsWith("https://") && (station.kind === "tv" || station.kind === "radio")))) {
      setLivePlay(null);
      setLiveStation(station.id);
      setPlayToken((value) => value + 1);
      go("stations");
      return;
    }
    const response = await fetch(`/api/stations?id=${encodeURIComponent(id)}`);
    const body = response.ok ? await response.json().catch(() => null) : null;
    if (body?.stream?.startsWith("https://") && (body.kind === "tv" || body.kind === "radio")) {
      setLivePlay({ stream: body.stream, title: body.title || "Channel", kind: body.kind, group: body.group || "" });
      setLiveStation(id);
      setPlayToken((value) => value + 1);
      go("stations");
      return;
    }
    go("stations");
  }

  async function disconnectSpotify() {
    const response = await fetch("/api/spotify/logout", { method: "POST" });
    if (response.ok) {
      setStatus(await response.json());
      setNow(null);
      setRecentTracks([]);
      setNotice({ tone: "good", text: "Spotify disconnected." });
    }
  }

  async function connectX() {
    setNotice(null);
    setLinkBusy("x");
    if (!status?.xConfigured && !clientId.trim()) {
      setShowXCreds(true);
      setNotice({ tone: "bad", text: "Add the X Client ID in this card, save it, then connect." });
      window.setTimeout(() => document.getElementById("client")?.focus(), 0);
      setLinkBusy("");
      return;
    }
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || (model && model !== status?.model) || (status && provider !== status.provider)) {
      const saved = await saveSettings();
      if (!saved) {
        setLinkBusy("");
        return;
      }
    }
    window.location.href = "/api/x/connect";
  }

  async function disconnect() {
    const response = await fetch("/api/x/logout", { method: "POST" });
    if (response.ok) {
      setStatus(await response.json());
      setNotice({ tone: "good", text: "Disconnected from X." });
    }
  }

  async function connectGoogle() {
    setNotice(null);
    setLinkBusy("google");
    window.location.href = "/api/google/connect";
  }

  async function disconnectGoogle() {
    const response = await fetch("/api/google/logout", { method: "POST" });
    if (response.ok) {
      setStatus(await response.json());
      setNotice({ tone: "good", text: "Google account unlinked." });
    }
  }

  async function grokAction(action: "save" | "clear" | "test" | "mcp-on" | "mcp-off") {
    setGrokNote("");
    setLinkBusy("grok");
    const response = await fetch("/api/grok-bot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action === "save" ? { action, url: grokUrl, token: grokToken || undefined } : { action }),
    });
    const payload = await response.json().catch(() => null) as (Status & { mcpToken?: string; error?: string; ok?: boolean }) | null;
    if (!response.ok) {
      setGrokNote(payload?.error || "That Grok Bot request failed.");
      setLinkBusy("");
      return false;
    }
    if (payload && "xConfigured" in payload) setStatus(payload);
    if (action === "save") {
      setGrokUrl("");
      setGrokToken("");
      setGrokNote("Grok Bot webhook saved on this device.");
    } else if (action === "test") {
      setGrokNote("Grok Bot accepted the test. Check the Bot chat for the run.");
    } else if (action === "mcp-on" && payload?.mcpToken) {
      setMcpToken(payload.mcpToken);
      setGrokNote("MCP bridge is on. Copy the token now. It is not shown again.");
    } else if (action === "mcp-off") {
      setMcpToken("");
      setGrokNote("MCP bridge is off.");
    } else if (action === "clear") {
      setGrokNote("Grok Bot webhook removed.");
    }
    setLinkBusy("");
    return true;
  }

  function testModel() {
    if (status?.llm) {
      setModelNote(`${status.modelLabel || "The model"} is linked on this device.`);
      setNotice({ tone: "good", text: `${status.modelLabel || "The model"} is linked on this device.` });
      return;
    }
    setModelNote("Paste a model key and save it. The key stays encrypted on this device.");
    setNotice({ tone: "bad", text: "Paste a model key and save it. The key stays encrypted on this device." });
    document.getElementById("provider-key")?.focus();
  }

  function pushLog(text: string, tone: "info" | "good" | "bad" = "info") {
    const id = ++logSeq.current;
    setUpdateLogs((current) => [...current, { id, text, tone, at: Date.now() }]);
  }

  function showUpToDate() {
    setFresh(true);
    window.clearTimeout(freshTimer.current);
    freshTimer.current = window.setTimeout(() => setFresh(false), 2000);
  }

  async function checkForUpdates(force = false) {
    if (!force && updateMemo && shouldSkipAutoUpdateCheck()) {
      setUpdateInfo(updateMemo);
      return;
    }
    const seq = ++checkSeq.current;
    setChecking(true);
    setFresh(false);
    window.clearTimeout(freshTimer.current);
    try {
      const body = await loadUpdateSnapshot(force);
      if (seq !== checkSeq.current) return;
      setUpdateInfo(body);
      if (body.error) pushLog(body.error, "bad");
      else if (body.updateAvailable && body.latest) pushLog(`${body.latest.tag} is a newer release.`);
      else pushLog(`Up to date on ${body.current}.`, "good");
      if (!body.error && !body.updateAvailable) showUpToDate();
    } catch {
      if (seq !== checkSeq.current) return;
      setUpdateInfo((current) => ({
        current: current?.current || pkg.version,
        updateAvailable: false,
        latest: null,
        error: "Could not reach GitHub",
      }));
      pushLog("Could not reach GitHub", "bad");
    } finally {
      if (seq === checkSeq.current) setChecking(false);
    }
  }

  async function applyStudioUpdate(manual = true) {
    const release = updateInfo?.latest;
    if (!release || applying) return;
    setApplying(true);
    setInstallPhase("installing");
    if (manual) setView("updates");
    setUpdateProgress(4);
    pushLog(`Downloading ${release.tag}`);
    window.sessionStorage.setItem(INSTALL_KEY, release.tag);
    const controller = new AbortController();
    let timer: number | undefined;
    const bridgeWindow = window as Window & { smoothOrionUpdate?: (event: { progress?: number; log?: string; error?: boolean; done?: boolean; phase?: string }) => void };
    try {
      if (packaged) {
        const outcome = await new Promise<"done" | "ready" | "confirm" | "failed" | "timeout">((resolve) => {
          let closed = false;
          const close = (value: "done" | "ready" | "confirm" | "failed" | "timeout") => {
            if (closed) return;
            closed = true;
            window.clearTimeout(timer);
            resolve(value);
          };
          const arm = (wait: number) => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => close("timeout"), wait);
          };
          arm(180_000);
          bridgeWindow.smoothOrionUpdate = (event) => {
            if (typeof event.progress === "number") setUpdateProgress(Math.max(0, Math.min(100, event.progress)));
            if (event.log) pushLog(event.log, event.error ? "bad" : event.phase === "ready" ? "good" : "info");
            if (event.error) {
              setInstallPhase("failed");
              close("failed");
              return;
            }
            if (event.phase === "ready") {
              setInstallPhase("ready");
              close("ready");
              return;
            }
            if (event.phase === "confirm") {
              setInstallPhase("confirm");
              close("confirm");
              return;
            }
            if (event.done) {
              setInstallPhase("done");
              close("done");
              return;
            }
            arm((event.progress ?? 0) >= 90 ? 600_000 : 180_000);
          };
          void (async () => {
            try {
              const response = await fetch("/api/update", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tag: release.tag, action: "download" }),
              });
              const body = await response.json().catch(() => null) as { started?: boolean; error?: string; log?: string } | null;
              if (closed) return;
              if (!response.ok || !body?.started) {
                pushLog(body?.error || `The update did not apply (${response.status}).`, "bad");
                setInstallPhase("failed");
                close("failed");
                return;
              }
              if (body.log) pushLog(body.log);
            } catch (error) {
              if (closed) return;
              const message = error instanceof Error && error.message ? error.message : "The update did not apply.";
              pushLog(message, "bad");
              setInstallPhase("failed");
              close("failed");
            }
          })();
        });
        if (outcome === "timeout") {
          setInstallPhase("failed");
          pushLog("The install took too long and was stopped.", "bad");
        }
        return;
      }
      timer = window.setTimeout(() => controller.abort(), 90_000);
      const response = await fetch("/api/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: release.tag }),
        signal: controller.signal,
      });
      const reader = response.body?.getReader();
      if (!response.ok || !reader) throw new Error(`The update did not apply (${response.status}).`);
      const decoder = new TextDecoder();
      let pending = "";
      let finished = false;
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        pending += decoder.decode(step.value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as { progress?: number; log?: string; error?: boolean; done?: boolean };
          if (typeof event.progress === "number") setUpdateProgress(Math.max(0, Math.min(100, event.progress)));
          if (event.log) pushLog(event.log, event.error ? "bad" : event.done ? "good" : "info");
          if (event.error) {
            finished = true;
            setInstallPhase("failed");
          }
          if (event.done) {
            finished = true;
            setInstallPhase("done");
            setUpdateInfo((current) => current ? { ...current, current: release.tag, updateAvailable: false, latest: null } : current);
          }
        }
      }
      if (!finished) {
        setInstallPhase("failed");
        pushLog("The install stopped before it finished.", "bad");
      }
    } catch (error) {
      setInstallPhase("failed");
      const aborted = error instanceof Error && error.name === "AbortError";
      const message = error instanceof Error && error.message ? error.message : "The update did not apply.";
      pushLog(aborted ? "The install took too long and was stopped." : message, "bad");
    } finally {
      window.clearTimeout(timer);
      delete bridgeWindow.smoothOrionUpdate;
      window.sessionStorage.removeItem(INSTALL_KEY);
      setApplying(false);
    }
  }

  const voice = modelLabel(provider, model).trim() || "the model";
  const choice = PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0];
  const modelKnown = choice.models.some((item) => item.id === model);
  const titles: Record<View, { kicker: string; title: string; lede: string }> = {
    dashboard: {
      kicker: "Studio",
      title: "Dashboard",
      lede: "",
    },
    desk: {
      kicker: "Studio",
      title: "Studio",
      lede: "Think with the linked model, then draft and publish to X.",
    },
    room: {
      kicker: "Community",
      title: "Inbox",
      lede: "",
    },
    global: {
      kicker: "Public",
      title: "Global chat",
      lede: "Messages here can be copied by anyone in the room.",
    },
    stations: {
      kicker: "Public",
      title: "Live Streams",
      lede: "Free public television, radio, and cameras.",
    },
    eye: {
      kicker: "System",
      title: "Sola Skimer",
      lede: "",
    },
    account: {
      kicker: "Profile",
      title: "Profile",
      lede: "",
    },
    linking: {
      kicker: "Account",
      title: "Account linking",
      lede: "Optional connections for writing, posting, Google, music, and Grok Bot. The rest of the app works without them.",
    },
    preferences: {
      kicker: "Preferences",
      title: "Preferences",
      lede: "",
    },
    updates: {
      kicker: "Settings",
      title: "About",
      lede: "Version, releases, policy, and licences.",
    },
  };
  const heading = titles[view];
  const hello = clock ? `${greetingFor(clock)}, ${smon ? smonHandle(smon) : "guest"}` : "Welcome";
  const checkLabel = checking ? "Checking" : fresh ? "up to date" : "Check now";

  useEffect(() => {
    setRailWidth(readPane("smooth-orion-rail", 220, 420, 300));
  }, []);

  function resizeRail(event: ReactPointerEvent<HTMLDivElement>) {
    if (aside || phone) return;
    dragPane(event, railWidth, 220, 420, "grow-right", (next) => {
      setRailWidth(next);
      keepPane("smooth-orion-rail", next);
    });
  }

  useEffect(() => {
    const sync = () => {
      if (!document.fullscreenElement) setPlanet(false);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    const onOnline = (event: Event) => {
      const names = (event as CustomEvent<{ names?: string[] }>).detail?.names;
      setOnlineFriends(Array.isArray(names) ? names : []);
    };
    window.addEventListener("orion-friend-online", onOnline);
    return () => window.removeEventListener("orion-friend-online", onOnline);
  }, []);

  function go(next: View) {
    if (shell !== "android" && next !== "stations" && view === "stations" && tvOn) setFloatTv(true);
    if (next === "stations") setFloatTv(false);
    setView(next);
    if (next === "room" || next === "global") setRoomOpen(true);
    if (next === "eye") setEyeOpen(true);
    const keep = new URLSearchParams();
    if (next !== "dashboard") keep.set("view", next);
    if (next === "eye") {
      const current = new URLSearchParams(window.location.search);
      for (const key of ["depth", "body", "cam"]) {
        const value = current.get(key);
        if (value) keep.set(key, value);
      }
    }
    window.history.replaceState({}, "", keep.size ? `/?${keep}` : "/");
  }

  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id && VIEWS.includes(id as View)) go(id as View);
    };
    window.addEventListener("orion-open", onOpen);
    return () => window.removeEventListener("orion-open", onOpen);
  }, [shell, view, tvOn]);

  function watchPlanet(next: boolean) {
    setPlanet(next);
    if (next) {
      setAside(true);
      void document.documentElement.requestFullscreen().catch(() => undefined);
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }
  const year = clock?.getFullYear();

  function copyUri(kind: "x" | "spotify", value: string) {
    void navigator.clipboard.writeText(value).then(
      () => setCopied(kind),
      () => setCopied(null),
    );
  }

  useEffect(() => {
    updateLogRef.current?.scrollTo({ top: updateLogRef.current.scrollHeight });
  }, [updateLogs]);

  function setAutoUpdates(on: boolean) {
    window.localStorage.setItem("smooth-orion-auto-update", on ? "on" : "off");
    setAutoOn(on);
  }

  async function restartUpdate() {
    if (applying) return;
    setApplying(true);
    setInstallPhase("installing");
    pushLog("Restarting to install the update.");
    const bridgeWindow = window as Window & { smoothOrionUpdate?: (event: { progress?: number; log?: string; error?: boolean; done?: boolean; phase?: string }) => void };
    try {
      const outcome = await new Promise<"done" | "confirm" | "failed" | "timeout">((resolve) => {
        let closed = false;
        const timer = window.setTimeout(() => {
          if (!closed) resolve("timeout");
        }, 120_000);
        const close = (value: "done" | "confirm" | "failed" | "timeout") => {
          if (closed) return;
          closed = true;
          window.clearTimeout(timer);
          resolve(value);
        };
        bridgeWindow.smoothOrionUpdate = (event) => {
          if (typeof event.progress === "number") setUpdateProgress(Math.max(0, Math.min(100, event.progress)));
          if (event.log) pushLog(event.log, event.error ? "bad" : "info");
          if (event.error) close("failed");
          else if (event.phase === "confirm") close("confirm");
          else if (event.done) close("done");
        };
        void fetch("/api/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "restart" }),
        }).then(async (response) => {
          const body = await response.json().catch(() => null) as { started?: boolean; error?: string } | null;
          if (!response.ok || !body?.started) close("failed");
        }).catch(() => close("failed"));
      });
      if (outcome === "confirm") setInstallPhase("confirm");
      else if (outcome === "failed" || outcome === "timeout") setInstallPhase("failed");
      else setInstallPhase("done");
    } finally {
      delete bridgeWindow.smoothOrionUpdate;
      setApplying(false);
    }
  }

  useEffect(() => {
    const read = () => setCallOn(document.documentElement.dataset.orionCall === "on");
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-orion-call"] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!autoOn || !packaged || applying) return;
    if (installPhase === "installing" || installPhase === "ready" || installPhase === "confirm") return;
    const tag = updateInfo?.latest?.tag || "";
    if (!updateInfo?.updateAvailable || !tag || grabbed.current === tag) return;
    if (document.documentElement.dataset.orionCall === "on") return;
    grabbed.current = tag;
    void applyStudioUpdate(false);
  }, [autoOn, packaged, applying, installPhase, updateInfo]);

  const androidInstall = shell === "android";
  const windowsInstall = shell === "desktop" && shellPlatform() === "windows";
  const updateStatusText = installPhase === "installing"
    ? "Downloading"
    : installPhase === "ready"
      ? (androidInstall ? "Android is ready to install" : "Ready to install")
      : installPhase === "confirm"
        ? "Android is asking you to allow the install"
        : installPhase === "failed"
          ? "Update failed"
          : installPhase === "done"
            ? (androidInstall ? "Opening the Android install" : "Restarting")
            : checking
          ? "Checking releases"
          : updateInfo?.error
            ? updateInfo.error
            : updateInfo?.updateAvailable && updateInfo.latest
              ? `${updateInfo.latest.tag} is ready to install`
              : updateInfo
                ? "Up to date"
                : "Not checked yet";

  function releaseWhen(iso?: string) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.toLocaleString("en-SG", { timeZone: "Asia/Singapore", dateStyle: "medium", timeStyle: "short" })} Asia/Singapore`;
  }

  return (
    <div
      className={`app${phone ? " shell-android" : ""}${aside ? " rail-aside" : ""}${planet ? " observing" : ""}${view === "global" ? " view-global" : ""}${view === "dashboard" ? " view-dashboard" : ""}${view === "dashboard" || view === "eye" || view === "room" || view === "global" ? " fill" : ""}`}
      data-view={view}
      style={!phone && !planet && !aside ? { ["--rail" as string]: `${railWidth}px` } : undefined}
    >
      <aside className="rail">
        <div className="rail-horizon" aria-hidden="true" />
        <div className="brand">
          <OrionMark className="seal-mark" />
          <div className="brand-name">
            <strong>Smooth Orion</strong>
            <em>Studio</em>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={view === item.id}
              aria-current={view === item.id ? "page" : undefined}
              aria-label={
                item.id === "room" && dmUnread > 0
                  ? `${item.label}, ${dmUnread} unread`
                  : item.id === "global" && postsUnread > 0
                    ? `${item.label}, ${postsUnread} unread`
                    : item.label
              }
              onClick={() => go(item.id)}
            >
              <span className="nav-label">
                <span className="nav-icon">
                  <OrionIcon name={NAV_ICON[item.id] ?? "dashboard"} size={18} />
                  {item.id === "room" && dmUnread > 0 ? <i className="nav-badge">{dmUnread > 99 ? "99+" : dmUnread}</i> : null}
                  {item.id === "global" && postsUnread > 0 ? <i className="nav-badge">{postsUnread > 99 ? "99+" : postsUnread}</i> : null}
                </span>
                <span className="nav-long">{item.label}</span>
                <span className="nav-short">{item.short}</span>
              </span>
            </button>
          ))}
        </nav>
          <div className="rail-foot">
          <div className="status">
            <Sparkles size={16} strokeWidth={1.75} className={status?.llm ? "status-icon on" : "status-icon"} />
            {status?.llm ? `${voice} on` : "Model off"}
          </div>
          <div className="status rail-you">
            {portrait ? <img className="rail-portrait" src={portrait} alt="" /> : <Smile size={16} strokeWidth={1.75} className="status-icon on" />}
            <span>
              <strong>{smon ? smonHandle(smon) : "guest"}</strong>
              <small>{shareRooms.public || shareRooms.private ? "Online" : "Ready"}</small>
            </span>
            <button className="rail-gear" type="button" aria-label="Preferences" title="Preferences" onClick={() => go("preferences")}>
              <Settings size={16} strokeWidth={1.75} />
            </button>
          </div>
          <div className="status rail-net">
            <Users size={16} strokeWidth={1.75} className={shareRooms.public || network.privateNet ? "status-icon on" : "status-icon"} />
            <span>
              <strong>{shareRooms.public && network.privateNet ? "Two networks" : shareRooms.public ? "Global chat" : network.privateNet ? "Private chats" : "P2P off"}</strong>
              <small>{shareRooms.public ? `Global ${network.peers}` : "Global off"} · {network.privateNet ? "Private on" : "Private off"}</small>
            </span>
          </div>
          <div className="status">
            <Link2 size={16} strokeWidth={1.75} className={status?.xConnected ? "status-icon on" : "status-icon"} />
            {status?.xConnected && status.user ? (
              <span className="who">
                {status.user.profileImageUrl ? (
                  <img src={status.user.profileImageUrl} alt="" />
                ) : (
                  <span className="avatar-fallback">{status.user.name.slice(0, 1)}</span>
                )}
                <span>@{status.user.username}</span>
              </span>
            ) : (
              "X off"
            )}
          </div>
          {now ? (
            <div className="status listening">
              <Music2 size={16} strokeWidth={1.75} />
              <span>
                {now.title}
                <small>{now.artists}</small>
              </span>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="rail-toggle"
          aria-pressed={aside}
          aria-label={aside ? "Show the menu" : "Hide the menu"}
          onClick={() => setAside((open) => !open)}
        >
          {aside ? <PanelLeft size={16} strokeWidth={1.75} /> : <PanelLeftClose size={16} strokeWidth={1.75} />}
        </button>
        {phone || aside ? null : (
          <div
            className="rail-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the menu"
            aria-valuemin={220}
            aria-valuemax={420}
            aria-valuenow={railWidth}
            tabIndex={0}
            onPointerDown={resizeRail}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const next = Math.min(420, Math.max(220, railWidth + (event.key === "ArrowRight" ? 24 : -24)));
              setRailWidth(next);
              keepPane("smooth-orion-rail", next);
            }}
          />
        )}
      </aside>

      <main className={view === "stations" ? "stage stage-scroll" : "stage"}>
        <div className="stage-status" aria-label="Studio status">
          <span>{status?.llm ? `${voice} on` : "Model off"}</span>
          <span>{shareRooms.public ? `Global ${network.peers}` : "Global off"}</span>
          <span>{network.privateNet ? "Private on" : "Private off"}</span>
          {now ? <span>{now.title}</span> : null}
          <button type="button" onClick={() => go("preferences")}>Preferences</button>
        </div>
        <header className="stage-bar">
          <div>
            <p className="greet">{hello}</p>
            <p className="eyebrow">{heading.kicker}</p>
            <h1 className={view === "linking" ? "page-title-icon" : undefined}>
              {view === "linking" ? <Unplug size={18} strokeWidth={1.75} aria-hidden="true" /> : null}
              {heading.title}
            </h1>
            {heading.lede ? <p>{heading.lede}</p> : null}
          </div>
          <div className="stage-actions">
            <div className="update-check" data-auto={autoOn ? "on" : "off"}>
              <GlassBox />
              <button className="ghost" type="button" onClick={() => setPaletteOpen(true)}>Search</button>
              <button className="ghost" type="button" onClick={() => setBriefOpen(true)}>Brief</button>
              <span>Version <strong>{version}</strong></span>
            </div>
          </div>
        </header>
        {updateInfo?.updateAvailable && updateInfo.latest && updateClosed !== (updateInfo.latest.tag || updateInfo.latest.name) ? (
          <div className="update-note" role="status">
            <RefreshCw size={16} strokeWidth={1.75} />
            <p>{updateInfo.latest.name || updateInfo.latest.tag} is ready. You are on {updateInfo.current}.</p>
            <div>
              <button className="primary" type="button" disabled={applying} onClick={() => void applyStudioUpdate()}>
                {applying ? "Installing" : "Apply update"}
              </button>
              <button className="banner-x" type="button" aria-label="Close update alert" onClick={() => setUpdateClosed(updateInfo.latest?.tag || updateInfo.latest?.name || "update")}>
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ) : null}

        {sharePost ? (
          <form
            className="share-stream-sheet"
            onSubmit={(event) => {
              event.preventDefault();
              const caption = sharePost.caption.replace(/\s+/g, " ").trim();
              if (!caption) {
                setNotice({ tone: "bad", text: "Add a caption before posting this stream." });
                return;
              }
              window.dispatchEvent(new CustomEvent("orion-share-station", { detail: { id: sharePost.id, where: "public", caption, topic: sharePost.topic } }));
              setSharePost(null);
              setRoomOpen(true);
              go("global");
              setNotice({ tone: "good", text: "Posted to Global Chat. Everyone there can play it." });
            }}
          >
            <strong>Post this stream to Global Chat</strong>
            <p>Add a caption and pick a topic. People in Global Chat can play the stream without accepting.</p>
            <label>
              Caption
              <input value={sharePost.caption} maxLength={120} aria-label="Stream caption" onChange={(event) => setSharePost({ ...sharePost, caption: event.target.value })} />
            </label>
            <div className="gc-topics" role="group" aria-label="Stream tags">
              {TOPICS.map((id) => (
                <button key={id} type="button" data-topic={id} data-active={sharePost.topic === id} onClick={() => setSharePost({ ...sharePost, topic: id })}>{(() => { const Icon = TOPIC_ICON[id]; return <Icon size={14} strokeWidth={1.75} />; })()} {TOPIC_LABEL[id]}</button>
              ))}
            </div>
            <div className="share-stream-actions">
              <button className="primary" type="submit">Post stream</button>
              <button className="ghost" type="button" onClick={() => setSharePost(null)}>Cancel</button>
            </div>
          </form>
        ) : null}

        {stationOffer ? (
          <div className="banner air" role="status">
            <Radio size={18} strokeWidth={1.75} />
            <span>{stationOffer.from} is sharing a broadcast. Would you like to join?</span>
            <button
              className="primary"
              type="button"
              onClick={() => {
                const next = stationOffer.id;
                void (async () => {
                  const station = stationById(next);
                  let play: { stream: string; title: string; kind: "tv" | "radio"; group: string } | null = null;
                  if (station?.kind === "camera") {
                    setLivePlay(null);
                    setLiveStation(next);
                    setPlayToken((value) => value + 1);
                    go("stations");
                    setStationOffer(null);
                    return;
                  }
                  if (station?.stream?.startsWith("https://") && (station.kind === "tv" || station.kind === "radio")) {
                    play = { stream: station.stream, title: station.title, kind: station.kind, group: station.credit };
                  } else {
                    const response = await fetch(`/api/stations?id=${encodeURIComponent(next)}`);
                    const body = response.ok ? await response.json().catch(() => null) : null;
                    if (body?.stream?.startsWith("https://") && (body.kind === "tv" || body.kind === "radio")) {
                      play = { stream: body.stream, title: body.title || "Channel", kind: body.kind, group: body.group || "" };
                    }
                  }
                  if (!play) {
                    setStationOffer(null);
                    setNotice({ tone: "bad", text: "That broadcast could not be joined." });
                    return;
                  }
                  const joined = play;
                  let settled = false;
                  const finish = (ok: boolean) => {
                    if (settled) return;
                    settled = true;
                    if (!ok) {
                      setNotice({ tone: "bad", text: "That broadcast could not be joined." });
                      return;
                    }
                    setLivePlay(station ? null : joined);
                    setLiveStation(next);
                    setPlayToken((value) => value + 1);
                    go("stations");
                    setStationOffer(null);
                  };
                  window.setTimeout(() => finish(false), 800);
                  window.dispatchEvent(new CustomEvent("orion-join-station", { detail: { id: next, resolve: finish } }));
                })();
              }}
            >
              Join
            </button>
            <button className="ghost" type="button" onClick={() => setStationOffer(null)}>Decline</button>
            <button className="banner-x" type="button" aria-label="Close broadcast alert" onClick={() => setStationOffer(null)}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}

        {notice ? (
          <div className={notice.tone === "good" ? "banner good" : "banner"}>
            {notice.tone === "good" ? (
              <CircleCheck size={18} strokeWidth={1.75} />
            ) : (
              <AlertCircle size={18} strokeWidth={1.75} />
            )}
            <span>{notice.text}</span>
            <button className="banner-x" type="button" aria-label="Close alert" onClick={() => setNotice(null)}>
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : null}

        {view === "dashboard" ? (
          <Dashboard
            name={smon ? smonHandle(smon) : "guest"}
            named={Boolean(keptHandle())}
            network={network}
            updateInfo={updateInfo}
            watched={watched}
            recentTracks={recentTracks}
            nowPlaying={now ? `${now.title} · ${now.artists}` : ""}
            modelReady={Boolean(status?.llm)}
            xConnected={Boolean(status?.xConnected)}
            grokReady={Boolean(status?.grokBotConfigured)}
            onWatch={(id) => void openWatched(id)}
            onOpen={(next) => go(next)}
            onFriend={(room) => {
              setRoomOpen(true);
              setFriendOpen({ room, token: Date.now() });
              go("room");
            }}
            onDash={(action, id) => {
              if (action === "discussion" && id) {
                window.sessionStorage.setItem("smooth-orion-open-discussion", id);
                go("global");
                window.setTimeout(() => window.dispatchEvent(new CustomEvent("orion-open-discussion", { detail: id })), 250);
                return;
              }
              if (action === "connect") {
                setRoomOpen(true);
                window.setTimeout(() => window.dispatchEvent(new Event("orion-public-connect")), 50);
                return;
              }
              setRoomOpen(true);
              go("room");
              window.setTimeout(() => window.dispatchEvent(new CustomEvent("orion-dash", { detail: { action, id } })), 50);
            }}
          />
        ) : null}

        {policy === "yes" && !needLang && (roomOpen || view === "stations" || view === "global") ? (
          <div className="room-slot" hidden={view !== "room" && view !== "global"}>
            <Room
              autoPeer
              quietPeer={shell !== "android"}
              surface={view === "global" ? "global" : "direct"}
              onOpenDirect={() => go("room")}
              onName={setSmon}
              onRooms={setShareRooms}
              onLiveChat={setLiveChat}
              onStation={(id, from) => setStationOffer({ id, from })}
              modelReady={Boolean(status?.llm)}
              syncNames={syncNames}
              friendRoom={friendOpen?.room || ""}
              friendToken={friendOpen?.token || 0}
              activity={[heading.title, now?.title].filter(Boolean).join(" · ")}
            />
          </div>
        ) : null}

        {view === "stations" || floatTv ? (
          <section className="stations" data-float={floatTv ? (view === "stations" ? "dock" : "away") : "off"}>
            <Broadcast
              kinds={["tv", "radio", "camera"]}
              liveId={liveStation}
              playToken={playToken}
              livePlay={livePlay}
              rooms={shareRooms}
              liveChat={liveChat}
              floating={phone ? false : floatTv}
              onAir={setTvOn}
              onFloat={phone ? undefined : setFloatTv}
              onOpenStations={() => go("stations")}
              onTogether={(id, where) => {
                const open = where === "private" ? shareRooms.private : shareRooms.public;
                if (!open) {
                  setRoomOpen(true);
                  go("room");
                  setNotice({
                    tone: "bad",
                    text: where === "private" ? "Open a private chat, then share the live stream there." : "Connect in Chat, then share the live stream with the people there.",
                  });
                  return;
                }
                if (where === "public") {
                  setSharePost({ id, caption: stationById(id)?.title || "", topic: "broadcast" });
                  return;
                }
                window.dispatchEvent(new CustomEvent("orion-share-station", { detail: { id, where } }));
                setNotice({ tone: "good", text: "Shared with the private chat." });
              }}
            />
          </section>
        ) : null}

        {eyeOpen ? (
          <div className="room-slot" hidden={view !== "eye"}>
            <EyeView planet={planet} onPlanet={watchPlanet} jump={skyJump} />
          </div>
        ) : null}

        {view === "updates" ? (
          <section className="update-screen" aria-label="About">
            <div className="about-tabs" role="tablist" aria-label="About sections">
              {([
                ["overview", "Overview"],
                ["policy", "Policy"],
                ["licences", "Licences"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`about-tab-${id}`}
                  aria-selected={aboutTab === id}
                  aria-controls={`about-panel-${id}`}
                  tabIndex={aboutTab === id ? 0 : -1}
                  onClick={() => setAboutTab(id)}
                  onKeyDown={(event) => {
                    const order = ["overview", "policy", "licences"] as const;
                    const index = order.indexOf(aboutTab);
                    let next: (typeof order)[number] | null = null;
                    if (event.key === "ArrowRight") next = order[(index + 1) % order.length];
                    else if (event.key === "ArrowLeft") next = order[(index + order.length - 1) % order.length];
                    else if (event.key === "Home") next = order[0];
                    else if (event.key === "End") next = order[order.length - 1];
                    if (!next) return;
                    event.preventDefault();
                    setAboutTab(next);
                    window.setTimeout(() => document.getElementById(`about-tab-${next}`)?.focus(), 0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {aboutTab === "policy" ? (
              <div id="about-panel-policy" role="tabpanel" aria-labelledby="about-tab-policy">
                <AboutPolicy />
              </div>
            ) : null}
            {aboutTab === "licences" ? (
              <div id="about-panel-licences" role="tabpanel" aria-labelledby="about-tab-licences">
                <OssLicences />
              </div>
            ) : null}
            {aboutTab === "overview" ? (
            <div id="about-panel-overview" role="tabpanel" aria-labelledby="about-tab-overview">
            <article className="card update-status" data-phase={installPhase}>
              <h2>
                <RefreshCw size={22} strokeWidth={1.75} className={checking || installPhase === "installing" ? "spin" : ""} />
                {androidInstall ? "Android install" : windowsInstall ? "Windows install" : "About"}
              </h2>
              <p>{updateStatusText}</p>
              <dl className="about-versions">
                <div><dt>Current version</dt><dd>{version}</dd></div>
                <div><dt>Latest version</dt><dd>{updateInfo?.latest?.tag || (updateInfo && !updateInfo.updateAvailable ? version : "Not checked")}</dd></div>
                <div><dt>Publisher</dt><dd>Kodai-rr, Zyntrex Studios Ltd</dd></div>
              </dl>
              {windowsInstall ? (
                <label className="auto-update">
                  <input type="checkbox" checked={autoOn} onChange={(event) => setAutoUpdates(event.target.checked)} />
                  Download updates automatically
                </label>
              ) : null}
              {(androidInstall || windowsInstall) && (callOn || liveStation) && (installPhase === "ready" || (androidInstall && installPhase === "confirm")) ? <p className="update-now" data-tone="bad">A call or a live stream is open. {androidInstall ? "Installing" : "Restarting"} will disconnect it.</p> : null}
              {updateLogs.length ? <p className="update-now" data-tone={updateLogs[updateLogs.length - 1].tone}>{updateLogs[updateLogs.length - 1].text}</p> : null}
              {(updateInfo?.latest ?? updateInfo?.releases?.[0])?.notes ? (
                <Fold title="Release notes" summary="What changed in the latest published release.">
                  <p>{(updateInfo?.latest ?? updateInfo?.releases?.[0])?.notes}</p>
                </Fold>
              ) : null}
              <div className="row">
                <button className="secondary" type="button" aria-label="Check now" data-fresh={fresh ? "true" : "false"} disabled={checking || applying} onClick={() => void checkForUpdates(true)}>
                  {checkLabel}
                </button>
                {installPhase === "failed" && updateInfo?.latest ? (
                  <button className="primary" type="button" disabled={applying} onClick={() => { grabbed.current = ""; void applyStudioUpdate(); }}>
                    Try again
                  </button>
                ) : null}
                {installPhase !== "ready" && installPhase !== "confirm" && updateInfo?.updateAvailable && updateInfo.latest && (androidInstall || windowsInstall) ? (
                  <button className="primary" type="button" disabled={applying || checking} onClick={() => void applyStudioUpdate()}>
                    {applying ? "Downloading" : `Download ${updateInfo.latest.tag}`}
                  </button>
                ) : null}
                {androidInstall && (installPhase === "ready" || installPhase === "confirm") ? (
                  <button className="primary" type="button" disabled={applying} onClick={() => void restartUpdate()}>
                    Install on Android
                  </button>
                ) : null}
                {windowsInstall && installPhase === "ready" ? (
                  <button className="primary" type="button" disabled={applying} onClick={() => void restartUpdate()}>
                    Restart and update
                  </button>
                ) : null}
              </div>
              {installPhase === "installing" || installPhase === "ready" || updateProgress > 0 ? (
                <div className="update-meter">
                  <div className="update-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={updateProgress} aria-label={installPhase === "ready" ? "Verification complete" : "Download progress"}>
                    <span style={{ width: `${updateProgress}%` }} />
                  </div>
                  <strong>{installPhase === "ready" ? "Verified" : `${updateProgress}%`}</strong>
                </div>
              ) : null}
            </article>
            {(updateInfo?.releases || []).length ? (
              <article className="card">
                <h2>Releases</h2>
                <div className="fold-stack">
                  {(updateInfo?.releases || []).map((item) => (
                    <Fold key={item.tag} title={item.name || item.tag} summary={`${item.tag}${releaseWhen(item.publishedAt) ? ` · ${releaseWhen(item.publishedAt)}` : ""}`}>
                      {item.notes ? <p>{item.notes}</p> : <p>No notes were published for this release.</p>}
                    </Fold>
                  ))}
                </div>
              </article>
            ) : null}
            <article className="card">
              <h2>Log</h2>
              <ol className="update-log" ref={updateLogRef}>
                {updateLogs.length ? updateLogs.map((line) => (
                  <li key={line.id} data-tone={line.tone}>
                    <time dateTime={new Date(line.at).toISOString()}>{new Date(line.at).toLocaleTimeString("en-SG", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
                    {" "}
                    {line.text}
                  </li>
                )) : <li data-tone="info">No update activity yet.</li>}
              </ol>
            </article>
            </div>
            ) : null}
          </section>
        ) : null}


        {view === "preferences" ? (
          <section className="account" aria-label="Preferences">
            <div className="card appearance-card">
              <AppearanceControls />
            </div>
            <p className="account-kicker">Chat</p>
            <ChatSettings />
            <p className="account-kicker">Privacy</p>
            <GlobalPrivacyCard />
          </section>
        ) : null}

        {view === "linking" ? (
          <section className="account" aria-label="Account linking">
            <p className="account-kicker">Linked accounts</p>
            <div className="link-board" aria-label="Linked accounts">
              <button className="link-tile" type="button" data-on={status?.llm && status.provider === provider ? "1" : "0"} onClick={() => document.getElementById("model-setup")?.scrollIntoView({ block: "start" })}>
                <Sparkles size={18} strokeWidth={1.75} />
                <strong>Model</strong>
                <em>{status?.llm && status.provider === provider ? "Ready" : "Needs a key"}</em>
              </button>
              <button className="link-tile" type="button" data-on={status?.xConnected ? "1" : status?.xConfigured ? "wait" : "0"} onClick={() => document.getElementById("x-setup")?.scrollIntoView({ block: "start" })}>
                <AtSign size={18} strokeWidth={1.75} />
                <strong>X</strong>
                <em>{status?.xConnected ? "Connected" : status?.xConfigured ? "Ready to sign in" : "Share without signing in"}</em>
              </button>
              <button className="link-tile" type="button" data-on={status?.googleConnected ? "1" : "wait"} onClick={() => document.getElementById("google-setup")?.scrollIntoView({ block: "start" })}>
                <Mail size={18} strokeWidth={1.75} />
                <strong>Google</strong>
                <em>{status?.googleConnected ? "Connected" : "Ready to link"}</em>
              </button>
              <button className="link-tile" type="button" data-on={status?.spotifyConnected ? "1" : status?.spotifyConfigured ? "wait" : "0"} onClick={() => document.getElementById("spotify-setup")?.scrollIntoView({ block: "start" })}>
                <Music2 size={18} strokeWidth={1.75} />
                <strong>Spotify</strong>
                <em>{status?.spotifyConnected ? "Connected" : status?.spotifyConfigured ? "Ready to link" : "Add the app"}</em>
              </button>
            </div>

            <form className="card setup-card" id="model-setup" onSubmit={saveSettings}>
              <div className="setup-head">
                <h2>
                  <Sparkles size={22} strokeWidth={1.75} />
                  Model
                </h2>
                <span className="link-state" data-on={status?.llm && status.provider === provider ? "1" : "0"}>
                  {status?.llm && status.provider === provider ? "Ready" : "Needs a key"}
                </span>
              </div>
              <p className="setup-lead">The voice used in rooms. {choice.hint}</p>
              {status?.llm && status.provider === provider ? (
                <div className="pill">{status.llmSource === "environment" ? "From environment" : "Key saved"} · {status.tier === "free" ? "Free" : "Paid"}</div>
              ) : null}
              <div className="field-block">
                <label htmlFor="provider">Provider</label>
                <select
                  id="provider"
                  className="field"
                  value={provider}
                  onChange={(event) => {
                    const next = PROVIDERS.find((item) => item.id === event.target.value) ?? PROVIDERS[0];
                    setProvider(next.id);
                    if (!next.models.some((item) => item.id === model)) setModel(next.models[0].id);
                  }}
                >
                  {PROVIDERS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-block">
                <label htmlFor="model">Model</label>
                <select
                  id="model"
                  className="field"
                  value={modelKnown ? model : "custom"}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "custom") {
                      if (modelKnown) setModel("");
                      return;
                    }
                    setModel(value);
                  }}
                >
                  {choice.models.some((item) => item.tier === "free") ? (
                    <optgroup label="Free">
                      {choice.models
                        .filter((item) => item.tier === "free")
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                    </optgroup>
                  ) : null}
                  {choice.models.some((item) => item.tier === "paid") ? (
                    <optgroup label="Paid">
                      {choice.models
                        .filter((item) => item.tier === "paid")
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                    </optgroup>
                  ) : null}
                  <option value="custom">Custom model id</option>
                </select>
              </div>
              {modelKnown ? null : (
                <div className="field-block reveal">
                  <label htmlFor="custom-model">Model id</label>
                  <p className="field-hint">Optional. Use the id from the provider when it is not in the list.</p>
                  <input
                    id="custom-model"
                    className="field"
                    value={model}
                    placeholder="Model id from the provider"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(event) => setModel(event.target.value)}
                  />
                </div>
              )}
              <div className="field-block">
                <label htmlFor="provider-key">{choice.keyLabel}</label>
                <p className="field-hint">{status?.keys?.[provider] ? "A key is already saved. Paste a new one only to replace it." : `Looks like ${choice.placeholder}`}</p>
                <div className="secret-wrap">
                  <input
                    id="provider-key"
                    className="field"
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={status?.keys?.[provider] ? "Leave blank to keep the current key" : choice.placeholder}
                    value={providerKey}
                    onChange={(event) => setProviderKey(event.target.value)}
                  />
                  <button className="ghost" type="button" onClick={() => setShowKey((value) => !value)} aria-pressed={showKey}>
                    {showKey ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                    {showKey ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <div className="row setup-actions">
                <button className="primary" type="submit" disabled={saving}>
                  {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} strokeWidth={1.75} />}
                  {saving ? "Saving" : "Save"}
                </button>
                <button className="secondary" type="button" onClick={testModel}>
                  Test model
                </button>
                {status?.savedKeys?.[provider] ? (
                  <button className="texty" type="button" onClick={() => clearKey("provider")}>
                    Remove saved key
                  </button>
                ) : null}
              </div>
              {modelNote ? <p className="field-hint" role="status">{modelNote}</p> : null}
            </form>

            <div className="card setup-card" id="x-setup">
              <div className="setup-head">
                <h2>
                  <AtSign size={22} strokeWidth={1.75} />
                  X
                </h2>
                <span className="link-state" data-on={status?.xConnected ? "1" : status?.xConfigured ? "wait" : "0"}>
                  {status?.xConnected ? "Connected" : status?.xConfigured ? "Ready to sign in" : "Share without signing in"}
                </span>
              </div>
              <p className="setup-lead">Connect X only if you want to publish from Studio. You can preview and share a draft without connecting.</p>
              {status?.xConnected && status.user ? (
                <>
                  <div className="profile">
                    {status.user.profileImageUrl ? (
                      <img src={status.user.profileImageUrl} alt="" />
                    ) : (
                      <span className="avatar-fallback">{status.user.name.slice(0, 1)}</span>
                    )}
                    <div>
                      <strong>{status.user.name}</strong>
                      <span>@{status.user.username}</span>
                    </div>
                  </div>
                  <button className="ghost account-danger" type="button" onClick={() => void disconnect()}>
                    <Unlink size={16} strokeWidth={1.75} />
                    Disconnect
                  </button>
                </>
              ) : null}
              {status?.xConfigured ? (
                <div className="pill">{status.xSource === "environment" ? "Client from environment" : "Client saved"}</div>
              ) : null}
              <p className="field-hint">Sign-in uses X OAuth 2.0 with PKCE. The app asks for ongoing access and keeps the tokens encrypted on this device. No client secret is stored in the app.</p>
              {!status?.xConfigured ? (
                <p className="field-hint">This build can preview and share posts now. Connect X turns on after the publisher Client ID is included.</p>
              ) : null}
              <button className="fold-toggle" type="button" aria-expanded={showXCreds} onClick={() => setShowXCreds((value) => !value)}>
                Publisher Client ID
                <span>{showXCreds ? "Hide" : "Show"}</span>
              </button>
              {showXCreds ? (
                <div className="fold-body reveal">
                  <div className="field-block">
                    <label htmlFor="client">Client ID</label>
                    <p className="field-hint">Only the publisher fills this in. Leave it blank to keep the current ID.</p>
                    <input
                      id="client"
                      className="field"
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={status?.xConfigured ? "Leave blank to keep the current ID" : "Publisher Client ID"}
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                    />
                  </div>
                </div>
              ) : null}
              <div className="row setup-actions">
                <button className="secondary" type="button" onClick={() => void saveSettings()}>
                  <Check size={16} strokeWidth={1.75} />
                  Save Client ID
                </button>
                <button className="primary" type="button" onClick={() => void connectX()} disabled={linkBusy === "x"}>
                  {linkBusy === "x" ? <LoaderCircle size={16} className="spin" /> : <Link2 size={16} strokeWidth={1.75} />}
                  {linkBusy === "x" ? "Connecting" : "Connect X"}
                </button>
              </div>
              {status?.xSource === "saved" ? (
                <button className="texty" type="button" onClick={() => clearKey("xClientId")}>
                  Remove saved client
                </button>
              ) : null}
            </div>

            <div className="card setup-card" id="google-setup">
              <div className="setup-head">
                <h2>
                  <Mail size={22} strokeWidth={1.75} />
                  Google
                </h2>
                <span className="link-state" data-on={status?.googleConnected ? "1" : "wait"}>
                  {status?.googleConnected ? "Connected" : "Ready to link"}
                </span>
              </div>
              <p className="setup-lead">Link a Google account for this studio. Sign-in stays on this device.</p>
              {status?.googleConnected && status.googleUser ? (
                <>
                  <div className="profile">
                    {status.googleUser.picture ? (
                      <img src={status.googleUser.picture} alt="" />
                    ) : (
                      <span className="avatar-fallback">{status.googleUser.name.slice(0, 1)}</span>
                    )}
                    <div>
                      <strong>{status.googleUser.name}</strong>
                      <span>{status.googleUser.email}</span>
                    </div>
                  </div>
                  <button className="ghost account-danger" type="button" onClick={() => void disconnectGoogle()}>
                    <Unlink size={16} strokeWidth={1.75} />
                    Disconnect
                  </button>
                </>
              ) : (
                <div className="row setup-actions">
                  <button className="primary" type="button" onClick={() => void connectGoogle()} disabled={linkBusy === "google"}>
                    {linkBusy === "google" ? <LoaderCircle size={16} className="spin" /> : <Link2 size={16} strokeWidth={1.75} />}
                    {linkBusy === "google" ? "Connecting" : "Link Google account"}
                  </button>
                </div>
              )}
              <p className="field-hint">Direct OAuth 2.0 + PKCE · no Google SDKs or telemetry</p>
              {status?.googleCallbackUrl ? (
                <p className="field-hint">Loopback callback: {status.googleCallbackUrl}</p>
              ) : null}
            </div>

            <div className="card setup-card" id="grok-setup">
              <div className="setup-head">
                <h2>Grok Bot</h2>
                <span className="link-state" data-on={status?.grokBotConfigured ? "1" : "0"}>
                  {status?.grokBotConfigured ? "Webhook saved" : "Not linked"}
                </span>
              </div>
              <p className="setup-lead">Send a draft, summary, or task to a Grok Bot webhook routine. Paste the routine URL and bearer token. Both stay encrypted on this device.</p>
              <div className="field-block">
                <label htmlFor="grok-url">Webhook URL</label>
                <input
                  id="grok-url"
                  className="field"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={status?.grokBotConfigured ? "Leave blank to keep the saved URL" : "https:// webhook URL from the routine"}
                  value={grokUrl}
                  onChange={(event) => setGrokUrl(event.target.value)}
                />
              </div>
              <div className="field-block">
                <label htmlFor="grok-token">Bearer token</label>
                <input
                  id="grok-token"
                  className="field"
                  type="password"
                  autoComplete="off"
                  placeholder={status?.grokBotConfigured ? "Leave blank to keep the saved token" : "Routine bearer token"}
                  value={grokToken}
                  onChange={(event) => setGrokToken(event.target.value)}
                />
              </div>
              <div className="row setup-actions">
                <button className="secondary" type="button" onClick={() => void grokAction("save")} disabled={linkBusy === "grok"}>
                  {linkBusy === "grok" ? "Saving" : "Save Grok Bot"}
                </button>
                <button className="primary" type="button" onClick={() => {
                  setNotice(null);
                  if (!status?.grokBotConfigured && (!grokUrl.trim() || !grokToken.trim())) {
                    setGrokNote("Paste the webhook URL and bearer token, then test the connection.");
                    document.getElementById("grok-url")?.focus();
                    return;
                  }
                  if (!status?.grokBotConfigured) {
                    void grokAction("save").then((saved) => { if (saved) void grokAction("test"); });
                    return;
                  }
                  void grokAction("test");
                }} disabled={linkBusy === "grok"}>
                  {linkBusy === "grok" ? "Testing" : "Test connection"}
                </button>
              </div>
              {status?.grokBotConfigured ? (
                <button className="texty" type="button" onClick={() => void grokAction("clear")}>Remove webhook</button>
              ) : null}
              <h3>Let Grok Bot read this studio</h3>
              <p className="field-hint">Turn on the MCP bridge only if you want your Bot to read studio status, preview public posts, and save a note. Every call needs the scoped token. The bridge stays off until you turn it on.</p>
              <div className="row setup-actions">
                <button className="secondary" type="button" onClick={() => void grokAction(status?.mcpEnabled ? "mcp-off" : "mcp-on")}>
                  {status?.mcpEnabled ? "Turn off MCP bridge" : "Turn on MCP bridge"}
                </button>
              </div>
              {status?.mcpEnabled && status.mcpUrl ? (
                <div className="field-block">
                  <p className="uri-label">MCP address</p>
                  <div className="code"><code>{status.mcpUrl}</code></div>
                  <p className="field-hint">Ask your Grok Bot to add this MCP server with header Authorization: Bearer and the token below. A Bot in the cloud can reach this address only when this computer is available at that HTTPS host. The local helper is scripts/orion-mcp.mjs with ORION_MCP_URL and ORION_MCP_TOKEN.</p>
                  {mcpToken ? (
                    <>
                      <p className="uri-label">Scoped token</p>
                      <div className="code"><code>{mcpToken}</code></div>
                    </>
                  ) : (
                    <p className="field-hint">The token was shown when the bridge was turned on. Turn the bridge off and on to make a new token.</p>
                  )}
                </div>
              ) : null}
              {grokNote ? <p className="grok-card-note" role="status">{grokNote}</p> : null}
            </div>

            <div className="card setup-card" id="spotify-setup">
              <div className="setup-head">
                <h2>
                  <Music2 size={22} strokeWidth={1.75} />
                  Spotify
                </h2>
                <span className="link-state" data-on={status?.spotifyConnected ? "1" : status?.spotifyConfigured ? "wait" : "0"}>
                  {status?.spotifyConnected ? "Connected" : status?.spotifyConfigured ? "Ready to link" : "Add the app"}
                </span>
              </div>
              <p className="setup-lead">Link an account so the studio can follow what is playing.</p>
              {status?.spotifyConnected && status.spotifyUser ? (
                <>
                  <div className="profile">
                    {status.spotifyUser.image ? (
                      <img src={status.spotifyUser.image} alt="" />
                    ) : (
                      <span className="avatar-fallback">{status.spotifyUser.name.slice(0, 1)}</span>
                    )}
                    <div>
                      <strong>{status.spotifyUser.name}</strong>
                    </div>
                  </div>
                  <button className="ghost account-danger" type="button" onClick={() => void disconnectSpotify()}>
                    <Unlink size={16} strokeWidth={1.75} />
                    Disconnect
                  </button>
                </>
              ) : null}
              {status?.spotifyConfigured ? (
                <div className="pill">{status.spotifySource === "environment" ? "App from environment" : "App saved"}</div>
              ) : null}
              {status?.spotifyCallbackUrl ? (
                <div className="field-block">
                  <p className="uri-label">Redirect address</p>
                  <p className="field-hint">Add this in the Spotify app settings. Use the same host for the website URL.</p>
                  <div className="code">
                    <code>{status.spotifyCallbackUrl}</code>
                    <button className="ghost" type="button" onClick={() => copyUri("spotify", status.spotifyCallbackUrl!)}>
                      {copied === "spotify" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                      {copied === "spotify" ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              ) : null}
              <button className="fold-toggle" type="button" aria-expanded={showSpotifyCreds} onClick={() => setShowSpotifyCreds((value) => !value)}>
                App credentials
                <span>{showSpotifyCreds ? "Hide" : "Show"}</span>
              </button>
              {showSpotifyCreds ? (
                <div className="fold-body reveal">
                  <div className="field-block">
                    <label htmlFor="spotify-id">Client ID</label>
                    <input
                      id="spotify-id"
                      className="field"
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={status?.spotifyConfigured ? "Leave blank to keep the current ID" : "From the Spotify developer dashboard"}
                      value={spotifyId}
                      onChange={(event) => setSpotifyId(event.target.value)}
                    />
                  </div>
                  <div className="field-block">
                    <label htmlFor="spotify-secret">Client secret</label>
                    <div className="secret-wrap">
                      <input
                        id="spotify-secret"
                        className="field"
                        type={showSpotify ? "text" : "password"}
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="Required"
                        value={spotifySecret}
                        onChange={(event) => setSpotifySecret(event.target.value)}
                      />
                      <button className="ghost" type="button" onClick={() => setShowSpotify((value) => !value)} aria-pressed={showSpotify}>
                        {showSpotify ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                        {showSpotify ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="row setup-actions">
                <button className="secondary" type="button" onClick={() => void saveSettings()}>
                  <Check size={16} strokeWidth={1.75} />
                  Save Spotify app
                </button>
                <button className="primary" type="button" onClick={() => void connectSpotify()} disabled={linkBusy === "spotify"}>
                  {linkBusy === "spotify" ? <LoaderCircle size={16} className="spin" /> : <Music2 size={16} strokeWidth={1.75} />}
                  {linkBusy === "spotify" ? "Connecting" : "Link Spotify"}
                </button>
              </div>
              {status?.spotifySource === "saved" ? (
                <button className="texty" type="button" onClick={() => clearKey("spotifyClientId")}>
                  Remove saved app
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {view === "desk" ? (
          <StudioDesk
            modelReady={Boolean(status?.llm)}
            modelLabel={status?.modelLabel || voice}
            xConnected={Boolean(status?.xConnected)}
            xHandle={status?.user?.username || ""}
            grokReady={Boolean(status?.grokBotConfigured)}
            posts={status?.posts || []}
            onNeedLink={() => go("linking")}
          />
        ) : null}

        {view === "account" ? (
          <section className="account" aria-label="Profile">
            <Identity
              onName={setSmon}
              onSync={() => {
                setRoomOpen(true);
                setSyncNames(true);
              }}
            />
          </section>
        ) : null}
        <footer className="rights">
          <span>{year ? `© ${year} Smooth Orion` : "© Smooth Orion"}</span>
        </footer>
      </main>
      <CommandPalette
        open={paletteOpen}
        headlines={paletteHeadlines}
        views={NAV.map((item) => ({ id: item.id, label: item.label }))}
        onClose={() => setPaletteOpen(false)}
        onOpenView={(id) => go(id as View)}
        onBrief={() => setBriefOpen(true)}
        onMap={(box, lat, lon, label) => {
          setSkyJump({ box, lat, lon, label });
          setEyeOpen(true);
          go("eye");
        }}
      />
      <SituationBrief
        open={briefOpen}
        grokReady={Boolean(status?.grokBotConfigured)}
        onClose={() => setBriefOpen(false)}
        onNeedLink={() => go("linking")}
        onStudio={(text) => {
          window.sessionStorage.setItem("smooth-orion-studio-idea", text);
          setBriefOpen(false);
          go("desk");
        }}
        onOpen={(pin: BriefPin) => {
          setBriefOpen(false);
          if (pin.kind === "sky") {
            setEyeOpen(true);
            go("eye");
          } else if (pin.kind === "stream") go("stations");
          else if (pin.href) window.open(pin.href, "_blank", "noreferrer");
        }}
      />
      {policy === "no" || (policy === "yes" && needLang) ? (
        <div className="policy-gate">
          <article className="card policy-card welcome-card">
            <p className="eyebrow">Welcome</p>
            <h2>Your studio stays on this device</h2>
            <p className="welcome-lead">Smooth Orion works immediately with no account. Chats, notes, and the activity log stay here. Signing in is not required.</p>
            <div className="welcome-split">
              <section>
                <h3>Works now</h3>
                <ul>
                  <li>Dashboard, world headlines, and live streams</li>
                  <li>Sola Skimer sky picture</li>
                  <li>A guest name created on this device</li>
                </ul>
              </section>
              <section>
                <h3>Optional later</h3>
                <ul>
                  <li>A permanent name on Profile</li>
                  <li>Global Chat and private Inbox</li>
                  <li>A model, X, or Spotify connection</li>
                </ul>
              </section>
            </div>
            <p className="field-hint">Use the app for good. You are responsible for what you send. The developers are not responsible for misuse.</p>
            <label>
              Main language
              <select aria-label="Main language" value={mainLang} onChange={(event) => setMainLang(event.target.value)}>
                {TRANSLATE_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <button
              className="primary"
              type="button"
              onClick={() => {
                saveMainLang(mainLang);
                setNeedLang(false);
                if (policy === "no") {
                  window.localStorage.setItem("smooth-orion-policy", "2026-12");
                  setPolicy("yes");
                }
              }}
            >
              <Check size={16} strokeWidth={1.75} />
              Enter Smooth Orion
            </button>
          </article>
        </div>
      ) : null}
    </div>
  );
}


function greetingFor(date: Date) {
  const hour = date.getHours();
  if (hour < 5 || hour >= 22) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
