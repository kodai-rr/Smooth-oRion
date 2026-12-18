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
import { NerdReadout } from "./nerd-mode";
import { stationById } from "@/lib/broadcast";
import { loadFriends, loadPortraits, loadPrefs, type KeptFriend } from "@/lib/chat-keep";
import { modelLabel, PROVIDERS, type ProviderId } from "@/lib/models";
import pkg from "@/package.json";
import { keptHandle } from "@/lib/name-chain";
import { shellPlatform } from "@/lib/shell-host";
import { smonHandle } from "@/lib/smon";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";
import { noteDashEvent, recordPeers } from "@/lib/dash-live";
import Dashboard from "./dashboard";
import {
  AlertCircle,
  AtSign,
  Check,
  CircleCheck,
  CircleHelp,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  MessageCircle,
  Music2,
  Orbit,
  Radio,
  ChevronDown,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Settings,
  Smile,
  Sparkles,
  Unlink,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

type View = "dashboard" | "room" | "global" | "stations" | "eye" | "account" | "updates";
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
type WatchedStation = { id: string; title: string; group: string; kind: string };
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
};

const NAV: { id: View; label: string; short: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { id: "room", label: "Inbox", short: "Inbox", icon: MessageCircle },
  { id: "global", label: "Global chat", short: "Global", icon: Globe },
  { id: "stations", label: "Stations", short: "Live", icon: Radio },
  { id: "eye", label: "Sola Skimer", short: "Sky", icon: Orbit },
  { id: "account", label: "Account", short: "You", icon: KeyRound },
  { id: "updates", label: "Updates", short: "Updates", icon: RefreshCw },
];

const ERRORS: Record<string, string> = {
  x_client: "Add an X client ID before connecting.",
  x_denied: "X authorization was cancelled.",
  x_state: "That login could not be verified. Connect again.",
  x_token: "X did not finish signing you in.",
  spotify_client: "Add a Spotify client ID and secret before connecting.",
  spotify_denied: "Spotify authorization was cancelled.",
  spotify_state: "That Spotify login could not be verified. Connect again.",
  spotify_token: "Spotify did not finish signing you in.",
};

export default function Studio({ shell = "web" }: { shell?: "web" | "android" | "desktop" }) {
  const phone = shell === "android";
  const packaged = shell !== "web";
  const [view, setView] = useState<View>("dashboard");
  const [tvOn, setTvOn] = useState(false);
  const [floatTv, setFloatTv] = useState(false);
  const [roomOpen, setRoomOpen] = useState(true);
  const [onlineFriends, setOnlineFriends] = useState<string[]>([]);
  const [portrait, setPortrait] = useState("");
  const [syncNames, setSyncNames] = useState(false);
  const [network, setNetwork] = useState<{ on: boolean; peers: number; since: number | null; privateNet: boolean; people: { id: string; name: string }[] }>({ on: false, peers: 0, since: null, privateNet: false, people: [] });
  const [nerdOn, setNerdOn] = useState(false);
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
  const [smon, setSmon] = useState("");
  const [updateInfo, setUpdateInfo] = useState<{
    current: string;
    updateAvailable: boolean;
    scheme?: string;
    error?: string;
    latest: { tag: string; name: string; notes: string; url: string; publishedAt?: string } | null;
    releases?: { tag: string; name: string; notes: string; url: string; publishedAt?: string }[];
  } | null>(null);
  const [applying, setApplying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [autoOn, setAutoOn] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [installPhase, setInstallPhase] = useState<"idle" | "installing" | "ready" | "confirm" | "done" | "failed">("idle");
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateLogs, setUpdateLogs] = useState<{ id: number; text: string; tone: "info" | "good" | "bad"; at: number }[]>([]);
  const [eyeOpen, setEyeOpen] = useState(false);
  const [aside, setAside] = useState(false);
  const [railWidth, setRailWidth] = useState(300);
  const [planet, setPlanet] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState<{ tone: "bad" | "good"; text: string } | null>(null);
  const [updateClosed, setUpdateClosed] = useState("");
  const [provider, setProvider] = useState<ProviderId>("xai");
  const [providerKey, setProviderKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [model, setModel] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showSpotify, setShowSpotify] = useState(false);
  const [showXCreds, setShowXCreds] = useState(true);
  const [showSpotifyCreds, setShowSpotifyCreds] = useState(true);
  const credsReady = useRef(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<"x" | "spotify" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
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
    if (nextView === "dashboard" || nextView === "room" || nextView === "stations" || nextView === "eye" || nextView === "account" || nextView === "updates") {
      setView(nextView);
      if (nextView === "room") setRoomOpen(true);
      if (nextView === "eye") setEyeOpen(true);
    }
    const code = params.get("error");
    const detail = params.get("m");
    if (code) setNotice({ tone: "bad", text: detail || ERRORS[code] || "Something went wrong." });
    if (params.get("connected") === "1") setNotice({ tone: "good", text: "X is connected." });
    if (params.get("spotify") === "1") setNotice({ tone: "good", text: "Spotify is with you. The studio will follow the song." });
    if (params.toString()) window.history.replaceState({}, "", "/");

    const interrupted = window.sessionStorage.getItem("smooth-orion-install");
    if (interrupted) {
      window.sessionStorage.removeItem("smooth-orion-install");
      setInstallPhase("failed");
      setUpdateLogs((current) => [...current, { id: Date.now(), text: `Install of ${interrupted} stopped when the app reloaded. Check the version, then try again if it is still old.`, tone: "bad", at: Date.now() }]);
    }
    setPolicy(window.localStorage.getItem("smooth-orion-policy") === "2026-12" ? "yes" : "no");
    setSmon(keptHandle() ?? "");
    void loadStatus();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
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
      setNetwork((current) => ({ on, peers, privateNet, people, since: on || privateNet ? current.since ?? Date.now() : null }));
    };
    window.addEventListener("orion-public", onPublic);
    const timer = window.setInterval(() => recordPeers(networkRef.current.peers), 60_000);
    return () => {
      window.removeEventListener("orion-public", onPublic);
      window.clearInterval(timer);
    };
  }, []);

  networkRef.current = network;
  useEffect(() => {
    recordPeers(network.peers);
    noteDashEvent("peers", network.peers ? `${network.peers} peer${network.peers === 1 ? "" : "s"} seen from this device` : "No peers seen from this device");
  }, [network.peers]);

  useEffect(() => {
    if (!updateInfo) return;
    if (updateInfo.updateAvailable && updateInfo.latest) noteDashEvent("update", `${updateInfo.latest.tag} is available`);
    else if (!updateInfo.error) noteDashEvent("update", `Up to date on ${updateInfo.current}`);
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

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGuideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideOpen]);

  async function loadStatus() {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) return;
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
    const timer = window.setInterval(pull, 3000);
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", pull);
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
    setShowXCreds(!status.xConfigured);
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
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || (model && model !== status?.model) || (status && provider !== status.provider)) {
      const saved = await saveSettings();
      if (!saved) return;
    }
    window.location.href = "/api/spotify/connect";
  }

  async function openWatched(id: string) {
    const station = stationById(id);
    if (station?.stream?.startsWith("https://") && (station.kind === "tv" || station.kind === "radio")) {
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
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || (model && model !== status?.model) || (status && provider !== status.provider)) {
      const saved = await saveSettings();
      if (!saved) return;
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

  function pushLog(text: string, tone: "info" | "good" | "bad" = "info") {
    const id = ++logSeq.current;
    setUpdateLogs((current) => [...current, { id, text, tone, at: Date.now() }]);
  }

  function showUpToDate() {
    setFresh(true);
    window.clearTimeout(freshTimer.current);
    freshTimer.current = window.setTimeout(() => setFresh(false), 2000);
  }

  async function checkForUpdates() {
    const seq = ++checkSeq.current;
    setChecking(true);
    setFresh(false);
    window.clearTimeout(freshTimer.current);
    try {
      const response = await fetch("/api/update", { cache: "no-store" });
      const body = (await response.json()) as NonNullable<typeof updateInfo>;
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
      title: "Stations",
      lede: "Free public television and radio.",
    },
    eye: {
      kicker: "System",
      title: "Sola Skimer",
      lede: "",
    },
    account: {
      kicker: "Account",
      title: "Account",
      lede: "",
    },
    updates: {
      kicker: "Settings",
      title: "About",
      lede: "",
    },
  };
  const heading = titles[view];
  const hello = clock ? `${greetingFor(clock)}, ${smon ? smonHandle(smon) : "guest"}` : "Welcome";
  const checkLabel = checking ? "Checking" : fresh ? "up to date" : "Check for updates";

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
  }

  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id === "dashboard" || id === "account" || id === "stations" || id === "eye" || id === "updates" || id === "room" || id === "global") go(id);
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
          <button
            type="button"
            className="brand-menu"
            aria-pressed={aside}
            aria-label={aside ? "Show the menu" : "Hide the menu"}
            onClick={() => setAside((open) => !open)}
          >
            <ChevronDown size={16} strokeWidth={1.75} />
          </button>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={view === item.id}
              onClick={() => go(item.id)}
            >
              <span className="nav-label">
                <item.icon size={18} strokeWidth={1.75} />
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
              <small>{shareRooms.public || shareRooms.private ? "Online" : "Offline"}</small>
            </span>
            <button className="rail-gear" type="button" aria-label="Profile and settings" title="Profile and settings" onClick={() => go("account")}>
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
        <header className="stage-bar">
          <div>
            <p className="greet">{hello}</p>
            <p className="eyebrow">{heading.kicker}</p>
            <h1>{heading.title}</h1>
            {heading.lede ? <p>{heading.lede}</p> : null}
          </div>
          <div className="stage-actions">
            <div className="update-check" data-auto={autoOn ? "on" : "off"}>
              <span>Version <strong>{version}</strong></span>
              <button className="ghost" type="button" aria-label="Open updates" data-fresh={fresh ? "true" : "false"} disabled={checking} onClick={() => { go("updates"); void checkForUpdates(); }}>
                <RefreshCw size={16} strokeWidth={1.75} className={checking ? "spin" : ""} />
                {checkLabel}
              </button>
            </div>
            <button className="ghost" type="button" title="How to connect" aria-label="How to connect" onClick={() => setGuideOpen(true)} aria-expanded={guideOpen}>
              <CircleHelp size={16} strokeWidth={1.75} />
              How to connect
            </button>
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
            network={network}
            updateInfo={updateInfo}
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

        {roomOpen || view === "stations" || view === "global" ? (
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
              kinds={["tv", "radio"]}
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
                    text: where === "private" ? "Open a private chat, then share the station there." : "Connect in Chat, then share the station with the people there.",
                  });
                  return;
                }
                window.dispatchEvent(new CustomEvent("orion-share-station", { detail: { id, where } }));
                setNotice({ tone: "good", text: where === "private" ? "Shared with the private chat." : "Shared with global chat. People there can join or decline." });
              }}
            />
          </section>
        ) : null}

        {eyeOpen ? (
          <div className="room-slot" hidden={view !== "eye"}>
            <EyeView planet={planet} onPlanet={watchPlanet} />
          </div>
        ) : null}

        {view === "updates" ? (
          <section className="update-screen" aria-label="About">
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
              {(androidInstall || windowsInstall) && (callOn || liveStation) && (installPhase === "ready" || (androidInstall && installPhase === "confirm")) ? <p className="update-now" data-tone="bad">A call or a live station is open. {androidInstall ? "Installing" : "Restarting"} will disconnect it.</p> : null}
              {updateLogs.length ? <p className="update-now" data-tone={updateLogs[updateLogs.length - 1].tone}>{updateLogs[updateLogs.length - 1].text}</p> : null}
              {(updateInfo?.latest ?? updateInfo?.releases?.[0])?.notes ? (
                <details className="release-notes">
                  <summary>Release notes</summary>
                  <p>{(updateInfo?.latest ?? updateInfo?.releases?.[0])?.notes}</p>
                </details>
              ) : null}
              <div className="row">
                <button className="secondary" type="button" aria-label="Check for updates" data-fresh={fresh ? "true" : "false"} disabled={checking || applying} onClick={() => void checkForUpdates()}>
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
                <ul className="release-list">
                  {(updateInfo?.releases || []).map((item) => (
                    <li key={item.tag}>
                      <strong>{item.name || item.tag}</strong>
                      <span>{item.tag}{releaseWhen(item.publishedAt) ? ` · ${releaseWhen(item.publishedAt)}` : ""}</span>
                      {item.notes ? (
                        <details className="release-notes">
                          <summary>Release notes</summary>
                          <p>{item.notes}</p>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </article>
            ) : null}
            <OssLicences />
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
          </section>
        ) : null}


        {view === "account" ? (
          <section className="account">
            <Identity
              onName={setSmon}
              onSync={() => {
                setRoomOpen(true);
                setSyncNames(true);
              }}
            />
            <GlobalPrivacyCard />
            <article className="card nerd-card" id="nerd-stats">
              <h2>Nerd Statistics</h2>
              <p>Local only. Nerd Mode stays off until you turn it on. It reads connections that already exist and does not upload anything.</p>
              <button className="secondary" type="button" aria-pressed={nerdOn} data-on={nerdOn ? "1" : "0"} onClick={() => setNerdOn((on) => !on)}>
                {nerdOn ? "Nerd Mode on" : "Nerd Mode off"}
              </button>
              {nerdOn ? <NerdReadout room={() => (window as Window & { __orionPeerRoom?: () => { getPeers?: () => Record<string, never> } | null }).__orionPeerRoom?.() ?? null} /> : null}
            </article>
            <ChatSettings />
            <div className="link-board" aria-label="Connections">
              <button className="link-tile" type="button" data-on={status?.llm && status.provider === provider ? "1" : "0"} onClick={() => document.getElementById("model-setup")?.scrollIntoView({ block: "start" })}>
                <Sparkles size={18} strokeWidth={1.75} />
                <strong>Model</strong>
                <em>{status?.llm && status.provider === provider ? "Ready" : "Needs a key"}</em>
              </button>
              <button className="link-tile" type="button" data-on={status?.xConnected ? "1" : status?.xConfigured ? "wait" : "0"} onClick={() => document.getElementById("x-setup")?.scrollIntoView({ block: "start" })}>
                <AtSign size={18} strokeWidth={1.75} />
                <strong>X</strong>
                <em>{status?.xConnected ? "Connected" : status?.xConfigured ? "Ready to sign in" : "Add the app"}</em>
              </button>
              <button className="link-tile" type="button" data-on={status?.spotifyConnected ? "1" : status?.spotifyConfigured ? "wait" : "0"} onClick={() => document.getElementById("spotify-setup")?.scrollIntoView({ block: "start" })}>
                <Music2 size={18} strokeWidth={1.75} />
                <strong>Spotify</strong>
                <em>{status?.spotifyConnected ? "Connected" : status?.spotifyConfigured ? "Ready to link" : "Add the app"}</em>
              </button>
            </div>
            <article className="card" style={{ gridColumn: "1 / -1" }}>
              <h2>
                <RefreshCw size={22} strokeWidth={1.75} />
                Software updates
              </h2>
              <p>{updateStatusText}. You are on {version}.</p>
              <div className="row">
                <button className="secondary" type="button" onClick={() => go("updates")}>About</button>
              </div>
            </article>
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
                {status?.savedKeys?.[provider] ? (
                  <button className="texty" type="button" onClick={() => clearKey("provider")}>
                    Remove saved key
                  </button>
                ) : null}
              </div>
            </form>

            <div className="card setup-card" id="x-setup">
              <div className="setup-head">
                <h2>
                  <AtSign size={22} strokeWidth={1.75} />
                  X
                </h2>
                <span className="link-state" data-on={status?.xConnected ? "1" : status?.xConfigured ? "wait" : "0"}>
                  {status?.xConnected ? "Connected" : status?.xConfigured ? "Ready to sign in" : "Add the app"}
                </span>
              </div>
              <p className="setup-lead">Sign in to post from the studio. The app credentials stay on this phone.</p>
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
              {status?.callbackUrl ? (
                <div className="field-block">
                  <p className="uri-label">Callback address</p>
                  <p className="field-hint">Paste this into the X app under User authentication settings.</p>
                  <div className="code">
                    <code>{status.callbackUrl}</code>
                    <button className="ghost" type="button" onClick={() => copyUri("x", status.callbackUrl!)}>
                      {copied === "x" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                      {copied === "x" ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              ) : null}
              <button className="fold-toggle" type="button" aria-expanded={showXCreds} onClick={() => setShowXCreds((value) => !value)}>
                App credentials
                <span>{showXCreds ? "Hide" : "Show"}</span>
              </button>
              {showXCreds ? (
                <div className="fold-body reveal">
                  <div className="field-block">
                    <label htmlFor="client">Client ID</label>
                    <input
                      id="client"
                      className="field"
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={status?.xConfigured ? "Leave blank to keep the current ID" : "From the X developer portal"}
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                    />
                  </div>
                  <div className="field-block">
                    <label htmlFor="secret">Client secret</label>
                    <p className="field-hint">Required for a confidential web app.</p>
                    <div className="secret-wrap">
                      <input
                        id="secret"
                        className="field"
                        type={showSecret ? "text" : "password"}
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="Required for confidential web apps"
                        value={clientSecret}
                        onChange={(event) => setClientSecret(event.target.value)}
                      />
                      <button className="ghost" type="button" onClick={() => setShowSecret((value) => !value)} aria-pressed={showSecret}>
                        {showSecret ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                        {showSecret ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="row setup-actions">
                <button className="secondary" type="button" onClick={() => void saveSettings()}>
                  <Check size={16} strokeWidth={1.75} />
                  Save X app
                </button>
                <button className="primary" type="button" onClick={() => void connectX()}>
                  <Link2 size={16} strokeWidth={1.75} />
                  Connect X
                </button>
              </div>
              {status?.xSource === "saved" ? (
                <button className="texty" type="button" onClick={() => clearKey("xClientId")}>
                  Remove saved client
                </button>
              ) : null}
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
                <button className="primary" type="button" onClick={() => void connectSpotify()}>
                  <Music2 size={16} strokeWidth={1.75} />
                  Link Spotify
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
        <footer className="rights">
          <span>{year ? `© ${year} Smooth Orion` : "© Smooth Orion"}</span>
        </footer>
      </main>
      {policy === "no" ? (
        <div className="policy-gate">
          <article className="card policy-card">
            <p className="eyebrow">Before you continue</p>
            <h2>How this studio may be used</h2>
            <ul>
              <li>Smooth Orion is intended for good use.</li>
              <li>Misuse is a violation of this policy.</li>
              <li>You are liable for the consequences of how you use the app.</li>
              <li>The developers are not responsible for how the app is used, and they are not responsible in any way for misuse or what follows from it.</li>
            </ul>
            <button
              className="primary"
              type="button"
              onClick={() => {
                window.localStorage.setItem("smooth-orion-policy", "2026-12");
                setPolicy("yes");
              }}
            >
              <Check size={16} strokeWidth={1.75} />
              I understand and accept
            </button>
          </article>
        </div>
      ) : null}
      {guideOpen ? (
        <button className="guide-backdrop" type="button" aria-label="Close connect guide" onClick={() => setGuideOpen(false)} />
      ) : null}
      <aside className={`guide${guideOpen ? " open" : ""}`} hidden={!guideOpen} aria-hidden={!guideOpen}>
        <div className="guide-head">
          <div>
            <p className="eyebrow">Setup</p>
            <h2>How to connect</h2>
          </div>
          <button className="ghost icon" type="button" onClick={() => setGuideOpen(false)} aria-label="Close">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
        <ol className="steps">
          <li>
            <strong>Model</strong>
            In Account, choose xAI, OpenRouter, Groq, Gemini, OpenAI, or Anthropic. Free models are marked Free. Paste that provider&apos;s key and save. Smooth Orion stores it encrypted.
          </li>
          <li>
            <strong>X</strong>
            On developer.x.com, open User authentication settings. Choose a confidential web app with Read and Write, then paste this callback URI.
            <p className="uri-label">X callback URI</p>
            <div className="code">
              <code>{status?.callbackUrl || "Loading the address from this browser"}</code>
              <button
                className="ghost"
                type="button"
                disabled={!status?.callbackUrl}
                onClick={() => {
                  if (status?.callbackUrl) copyUri("x", status.callbackUrl);
                }}
              >
                {copied === "x" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                {copied === "x" ? "Copied" : "Copy"}
              </button>
            </div>
          </li>
          <li>
            <strong>Spotify</strong>
            On developer.spotify.com, open the app Settings and add this redirect URI. Set the website URL to the same host and port as the address bar.
            <p className="uri-label">Spotify redirect URI</p>
            <div className="code">
              <code>{status?.spotifyCallbackUrl || "Loading the address from this browser"}</code>
              <button
                className="ghost"
                type="button"
                disabled={!status?.spotifyCallbackUrl}
                onClick={() => {
                  if (status?.spotifyCallbackUrl) copyUri("spotify", status.spotifyCallbackUrl);
                }}
              >
                {copied === "spotify" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                {copied === "spotify" ? "Copied" : "Copy"}
              </button>
            </div>
          </li>
        </ol>
      </aside>
    </div>
  );
}


function readWatched(): WatchedStation[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem("smooth-orion-recent") || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item.id !== "string" || typeof item.title !== "string") return [];
      return [{ id: item.id, title: item.title, group: typeof item.group === "string" ? item.group : "", kind: typeof item.kind === "string" ? item.kind : "" }];
    }).slice(0, 6);
  } catch {
    return [];
  }
}

function greetingFor(date: Date) {
  const hour = date.getHours();
  if (hour < 5 || hour >= 22) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
