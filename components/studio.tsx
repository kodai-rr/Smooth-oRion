"use client";

import { useEffect, useRef, useState } from "react";
import Identity from "./identity";
import ChatSettings from "./chat-settings";
import Room from "./room";
import EyeView from "./eye";
import Broadcast from "./broadcast";
import OssLicences from "./oss-licences";
import { stationById } from "@/lib/broadcast";
import { loadFriends, loadPortraits, loadPrefs, type KeptFriend } from "@/lib/chat-keep";
import { modelLabel, PROVIDERS, type ProviderId } from "@/lib/models";
import pkg from "@/package.json";
import { keptHandle } from "@/lib/name-chain";
import { shellPlatform } from "@/lib/shell-host";
import { smonHandle } from "@/lib/smon";
import {
  AlertCircle,
  AtSign,
  Check,
  CircleCheck,
  CircleHelp,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  Music2,
  Orbit,
  Radio,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Smile,
  Sparkles,
  Unlink,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

type View = "dashboard" | "room" | "stations" | "eye" | "account" | "updates";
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
  { id: "room", label: "Chat", short: "Chat", icon: Users },
  { id: "stations", label: "Stations", short: "Live", icon: Radio },
  { id: "eye", label: "Sola Skimer", short: "Sky", icon: Orbit },
  { id: "account", label: "Account", short: "You", icon: KeyRound },
  { id: "updates", label: "About", short: "About", icon: RefreshCw },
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
  const [roomOn, setRoomOn] = useState(false);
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
    return () => window.removeEventListener("orion-public", onPublic);
  }, []);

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
      title: "Chat",
      lede: "",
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
      lede: "Software updates install inside Smooth Orion.",
    },
  };
  const heading = titles[view];
  const hello = clock ? `${greetingFor(clock)}, ${smon ? smonHandle(smon) : "guest"}` : "Welcome";
  const checkLabel = checking ? "Checking" : fresh ? "up to date" : "Check for updates";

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
    if (next === "room") setRoomOpen(true);
    if (next === "eye") setEyeOpen(true);
  }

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
    <div className={`app${phone ? " shell-android" : ""}${aside ? " rail-aside" : ""}${planet ? " observing" : ""}${view === "eye" || view === "room" ? " fill" : ""}`}>
      <aside className="rail">
        <div className="brand">
          <div className="seal" aria-hidden="true">古</div>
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
          <div className="status">
            {portrait ? <img className="rail-portrait" src={portrait} alt="" /> : <Smile size={16} strokeWidth={1.75} className="status-icon on" />}
            {smon ? smonHandle(smon) : "guest"}
          </div>
          <div className="status">
            <Users size={16} strokeWidth={1.75} className={roomOn ? "status-icon on" : "status-icon"} />
            {roomOn ? "Chat on" : "Chat off"}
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
      </aside>

      <main className={view === "stations" ? "stage stage-scroll" : "stage"}>
        {view === "eye" || view === "room" ? (
          <button className="float-help" type="button" title="How to connect" aria-label="How to connect" aria-expanded={guideOpen} onClick={() => setGuideOpen(true)}>
            <CircleHelp size={18} strokeWidth={1.75} />
          </button>
        ) : null}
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
          <div className="banner">
            <RefreshCw size={18} strokeWidth={1.75} />
            <span>
              {updateInfo.latest.name || updateInfo.latest.tag} is a new release. You are on {updateInfo.current}.
            </span>
            <button className="primary" type="button" disabled={applying} onClick={() => void applyStudioUpdate()}>
              {applying ? "Installing" : "Apply update"}
            </button>
            <button className="banner-x" type="button" aria-label="Close update alert" onClick={() => setUpdateClosed(updateInfo.latest?.tag || updateInfo.latest?.name || "update")}>
              <X size={16} strokeWidth={1.75} />
            </button>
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
            status={status}
            now={now}
            recent={recentTracks}
            syncedAt={syncedAt}
            tick={tick}
            network={network}
            watched={watched}
            onConnect={() => void connectSpotify()}
            onOpen={(next) => go(next)}
            onWatch={(id) => void openWatched(id)}
            onlineFriends={onlineFriends}
            onFriend={(room) => {
              setRoomOpen(true);
              setFriendOpen({ room, token: Date.now() });
              go("room");
            }}
          />
        ) : null}

        {roomOpen || view === "stations" ? (
          <div className="room-slot" hidden={view !== "room"}>
            <Room
              autoPeer
              quietPeer={shell !== "android"}
              onLink={setRoomOn}
              onName={setSmon}
              onRooms={setShareRooms}
              onLiveChat={setLiveChat}
              onStation={(id, from) => setStationOffer({ id, from })}
              onOpenAccount={() => go("account")}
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
                setNotice({ tone: "good", text: where === "private" ? "Shared with the private chat." : "Shared with the public chat. People there can join or decline." });
              }}
            />
          </section>
        ) : null}

        {eyeOpen ? (
          <div className="room-slot" hidden={view !== "eye"}>
            <EyeView planet={planet} onPlanet={watchPlanet} />
          </div>
        ) : null}

        {view === "updates" && androidInstall ? (
          <section className="update-screen" aria-label="Android install">
            <article className="card update-status" data-phase={installPhase}>
              <h2>
                <RefreshCw size={22} strokeWidth={1.75} className={checking || installPhase === "installing" ? "spin" : ""} />
                Android install
              </h2>
              <p>{updateStatusText}</p>
              <dl className="about-versions">
                <div><dt>Current version</dt><dd>{version}</dd></div>
                <div><dt>Latest version</dt><dd>{updateInfo?.latest?.tag || (updateInfo && !updateInfo.updateAvailable ? version : "Not checked")}</dd></div>
                <div><dt>Publisher</dt><dd>Kodai-rr, Zyntrex Studios Ltd</dd></div>
              </dl>
              <p>Android asks you to allow the install. Smooth Orion cannot install an APK silently, and you do not have to find the file yourself.</p>
              {(callOn || liveStation) && (installPhase === "ready" || installPhase === "confirm") ? <p className="update-now" data-tone="bad">A call or a live station is open. Installing will disconnect it.</p> : null}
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
                {installPhase !== "ready" && installPhase !== "confirm" && updateInfo?.updateAvailable && updateInfo.latest ? (
                  <button className="primary" type="button" disabled={applying || checking} onClick={() => void applyStudioUpdate()}>
                    {applying ? "Downloading" : `Download ${updateInfo.latest.tag}`}
                  </button>
                ) : null}
                {installPhase === "ready" || installPhase === "confirm" ? (
                  <button className="primary" type="button" disabled={applying} onClick={() => void restartUpdate()}>
                    Install on Android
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

        {view === "updates" && windowsInstall ? (
          <section className="update-screen" aria-label="Windows install">
            <article className="card update-status" data-phase={installPhase}>
              <h2>
                <RefreshCw size={22} strokeWidth={1.75} className={checking || installPhase === "installing" ? "spin" : ""} />
                Windows install
              </h2>
              <p>{updateStatusText}</p>
              <dl className="about-versions">
                <div><dt>Current version</dt><dd>{version}</dd></div>
                <div><dt>Latest version</dt><dd>{updateInfo?.latest?.tag || (updateInfo && !updateInfo.updateAvailable ? version : "Not checked")}</dd></div>
                <div><dt>Publisher</dt><dd>Kodai-rr, Zyntrex Studios Ltd</dd></div>
              </dl>
              <label className="auto-update">
                <input type="checkbox" checked={autoOn} onChange={(event) => setAutoUpdates(event.target.checked)} />
                Download updates automatically
              </label>
              <p>Windows checks the update checksum, then installs after Smooth Orion closes and opens the app again. Publisher: Kodai-rr, Zyntrex Studios Ltd.</p>
              {(callOn || liveStation) && installPhase === "ready" ? <p className="update-now" data-tone="bad">A call or a live station is open. Restarting will disconnect it.</p> : null}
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
                {installPhase !== "ready" && updateInfo?.updateAvailable && updateInfo.latest ? (
                  <button className="primary" type="button" disabled={applying || checking} onClick={() => void applyStudioUpdate()}>
                    {applying ? "Downloading" : `Download ${updateInfo.latest.tag}`}
                  </button>
                ) : null}
                {installPhase === "ready" ? (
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
                  <button className="ghost" type="button" onClick={() => void disconnect()}>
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
                  <button className="ghost" type="button" onClick={() => void disconnectSpotify()}>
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

            <div className="card setup-card">
              <h2>
                <ExternalLink size={22} strokeWidth={1.75} />
                Recent posts
              </h2>
              {status?.posts?.length ? (
                <ul className="posts">
                  {status.posts.map((post) => (
                    <li key={post.id}>
                      <a href={post.url} target="_blank" rel="noreferrer">
                        <ExternalLink size={14} strokeWidth={1.75} />
                        {post.text}
                      </a>
                      <small>{when(post.createdAt)}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-hint">Posts you send from here show up in this list.</p>
              )}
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

const TILES = ["#243056", "#234e45", "#3d3457", "#591b17", "#334cb9", "#1d4a3c"];

function tileWash(id: string) {
  let n = 0;
  for (const char of id) n += char.charCodeAt(0);
  return TILES[n % TILES.length];
}

function MixRing({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <svg className="dash-ring" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="14" />
      {total ? parts.map((part) => {
        const length = (part.value / total) * circumference;
        const slice = (
          <circle
            key={part.label}
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={part.color}
            strokeWidth="14"
            strokeDasharray={`${length} ${circumference - length}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 60 60)"
          />
        );
        offset += length;
        return slice;
      }) : null}
    </svg>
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

function connectedFor(since: number, moment: number) {
  const seconds = Math.max(0, Math.floor((moment - since) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${rest}s`;
  return `${rest}s`;
}

function greetingFor(date: Date) {
  const hour = date.getHours();
  if (hour < 5 || hour >= 22) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const FEATURES: { id: View; title: string; text: string; icon: LucideIcon }[] = [
  { id: "room", title: "Chat", text: "Talk on the public network, or open a private chat. Messages stay sealed.", icon: Users },
  { id: "stations", title: "Stations", text: "Live TV and radio. Reactions sit beside the picture, apart from the lobby.", icon: Radio },
  { id: "eye", title: "Sola Skimer", text: "Flights, ships, storms, and launches on one map.", icon: Orbit },
  { id: "account", title: "Account", text: "Your name, keys, and the services this studio uses.", icon: KeyRound },
];

function DashFace({ name, photo }: { name: string; photo?: string }) {
  const letter = name.trim().slice(0, 1).toUpperCase() || "?";
  return photo ? <img className="dash-portrait" src={photo} alt="" /> : <span className="dash-portrait">{letter}</span>;
}

function Dashboard({
  status,
  now,
  recent,
  syncedAt,
  tick,
  network,
  watched,
  onConnect,
  onOpen,
  onWatch,
  onFriend,
  onlineFriends,
}: {
  status: Status | null;
  now: Track | null;
  recent: RecentTrack[];
  syncedAt: number;
  tick: number;
  network: { on: boolean; peers: number; since: number | null; privateNet: boolean; people: { id: string; name: string }[] };
  watched: WatchedStation[];
  onConnect: () => void;
  onOpen: (view: View) => void;
  onWatch: (id: string) => void;
  onFriend: (room: string) => void;
  onlineFriends: string[];
}) {
  const stats = status?.stats ?? { replies: 0, drafts: 0, posts: 0, days: {} };
  const days = lastDays(stats);
  const max = Math.max(1, ...days.map((day) => day.total));
  const elapsed = now
    ? Math.min(now.durationMs || 0, now.progressMs + (now.isPlaying ? Date.now() - syncedAt : 0))
    : 0;
  const [moment, setMoment] = useState(() => Date.now());
  const [friends, setFriends] = useState<KeptFriend[]>([]);
  const [portraits, setPortraits] = useState<Record<string, string>>({});
  useEffect(() => {
    const pull = () => setPortraits(loadPortraits());
    pull();
    window.addEventListener("orion-portraits", pull);
    window.addEventListener("orion-chat-prefs", pull);
    return () => {
      window.removeEventListener("orion-portraits", pull);
      window.removeEventListener("orion-chat-prefs", pull);
    };
  }, []);
  useEffect(() => {
    let gone = false;
    const pull = () => {
      void loadFriends().then((rows) => {
        if (!gone) setFriends(rows.filter((item) => !item.blocked));
      });
    };
    pull();
    window.addEventListener("orion-friends", pull);
    return () => {
      gone = true;
      window.removeEventListener("orion-friends", pull);
    };
  }, []);
  useEffect(() => {
    if (!network.since) return;
    const timer = window.setInterval(() => setMoment(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [network.since]);
  void tick;
  const peers = network.on ? (network.peers === 0 ? "Public" : "Public") : network.privateNet ? "Private" : "Not connected";
  const rankedFriends = [...friends].sort((a, b) => {
    const onlineA = onlineFriends.includes(a.name) ? 0 : 1;
    const onlineB = onlineFriends.includes(b.name) ? 0 : 1;
    if (onlineA !== onlineB) return onlineA - onlineB;
    return (a.display || a.name).localeCompare(b.display || b.name);
  });
  const onlineCount = rankedFriends.filter((friend) => onlineFriends.includes(friend.name)).length;
  const tvCount = watched.filter((station) => station.kind === "tv").length;
  const radioCount = watched.filter((station) => station.kind === "radio").length;
  const otherCount = Math.max(0, watched.length - tvCount - radioCount);
  const mix = watched.length
    ? [
        { label: "TV", value: tvCount, color: "#e14b1b" },
        { label: "Radio", value: radioCount, color: "#3dbe9a" },
        { label: "Other", value: otherCount, color: "#334cb9" },
      ].filter((part) => part.value > 0)
    : [
        { label: "Replies", value: stats.replies, color: "#334cb9" },
        { label: "Drafts", value: stats.drafts, color: "#3dbe9a" },
        { label: "Posts", value: stats.posts, color: "#e14b1b" },
      ].filter((part) => part.value > 0);
  const mixTotal = mix.reduce((sum, part) => sum + part.value, 0);

  return (
    <section className="dashboard dash">
      <div className="dash-top">
        <article className="dash-hero">
          {now?.art ? <img src={now.art} alt="" /> : <div className="dash-hero-wash" />}
          <div className="dash-hero-copy">
            <p className="dash-kicker">
              <i data-on={network.on || network.privateNet ? "true" : "false"} />
              {now ? (now.isPlaying ? "Now playing" : "Paused") : network.on ? "Public" : network.privateNet ? "Private" : "Studio"}
            </p>
            <h2>{now ? now.title : network.on ? "Public" : network.privateNet ? "Private" : "Smooth Orion"}</h2>
            <p>
              {now
                ? `${now.artists}${now.album ? ` · ${now.album}` : ""}`
                : network.since
                  ? `Connected ${connectedFor(network.since, moment)}`
                  : "Chat, stations, and the sky, in one place."}
            </p>
            {now ? (
              <div className="dash-progress" aria-hidden="true">
                <span style={{ width: `${now.durationMs ? (elapsed / now.durationMs) * 100 : 0}%` }} />
              </div>
            ) : null}
            <div className="dash-hero-actions">
              {now ? (
                <a className="dash-play" href={now.url} target="_blank" rel="noreferrer">Open</a>
              ) : (
                <button className="dash-play" type="button" onClick={() => onOpen("stations")}>Stations</button>
              )}
              <button className="dash-ghost" type="button" onClick={() => onOpen("room")}>{network.on ? "Chat" : "Open Chat"}</button>
              {now || status?.spotifyConnected ? null : (
                <button className="dash-ghost" type="button" onClick={onConnect}>Link Spotify</button>
              )}
            </div>
          </div>
        </article>
        <div className="dash-cats" aria-label="Studio">
          {FEATURES.map((feature, index) => (
            <button key={feature.id} type="button" title={feature.text} style={{ background: TILES[index % TILES.length] }} onClick={() => onOpen(feature.id)}>
              <feature.icon size={16} strokeWidth={1.75} />
              <strong>{feature.title}</strong>
            </button>
          ))}
        </div>
      </div>

      <div className="dash-people">
        <article className="dash-panel">
          <header>
            <h2>Friends</h2>
            <button type="button" onClick={() => onOpen("room")}>{onlineCount ? `${onlineCount} online` : "Chat"}</button>
          </header>
          {rankedFriends.length ? (
            <ul className="dash-friends">
              {rankedFriends.map((friend) => (
                <li key={friend.room}>
                  <button type="button" onClick={() => onFriend(friend.room)}>
                    <DashFace name={friend.display || friend.name} photo={portraits[smonHandle(friend.name)]} />
                    <strong>{friend.display || friend.name}</strong>
                    <span data-online={onlineFriends.includes(friend.name) ? "on" : "off"}>{onlineFriends.includes(friend.name) ? "Online" : "Offline"}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-note">Friends you add in Chat show up here.</p>
          )}
        </article>
        <article className="dash-panel">
          <header>
            <h2>Public room</h2>
            <button type="button" onClick={() => onOpen("room")}>{network.on ? `${network.people.length} connected` : "Chat"}</button>
          </header>
          {network.on && network.people.length ? (
            <ul className="dash-friends" aria-label="Connected public peers">
              {network.people.map((person) => (
                <li key={person.id}>
                  <button type="button" onClick={() => onOpen("room")}>
                    <DashFace name={person.name} photo={portraits[smonHandle(person.name)]} />
                    <strong>{person.name}</strong>
                    <span>In the public room</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-note">{network.on ? "No one else is connected in the public room." : "Connect in Chat to see who is in the public room. A name there is not a friend."}</p>
          )}
          {network.on && network.people.length ? <p className="dash-note">These are public connections. A matching name is not a friend.</p> : null}
        </article>
      </div>

      <div className="dash-kpis">
        <article>
          <span>{network.on ? "Public network" : "Network"}</span>
          <strong>{network.on ? "Public" : network.privateNet ? "Private" : "Off"}</strong>
          <em>{network.on ? "Listed publicly" : network.privateNet ? "Friends only" : peers}</em>
        </article>
        <article>
          <span>Connected</span>
          <strong>{network.since ? connectedFor(network.since, moment) : "—"}</strong>
          <em>{network.on ? "This session" : "Not connected"}</em>
        </article>
        <article>
          <span>Stations watched</span>
          <strong>{watched.length}</strong>
          <em>{watched.length ? `${tvCount} TV · ${radioCount} radio` : "None yet"}</em>
        </article>
        <article>
          <span>Replies</span>
          <strong>{stats.replies}</strong>
          <em>{stats.drafts} drafts · {stats.posts} posts</em>
        </article>
      </div>

      <div className="dash-charts">
        <article className="dash-panel">
          <header>
            <h2>Last 7 days</h2>
            <span>{days.reduce((sum, day) => sum + day.total, 0)} in the studio</span>
          </header>
          <div className="dash-bars">
            {days.map((day) => (
              <div className="dash-bar" key={day.key} title={`${day.replies} replies, ${day.drafts} drafts, ${day.posts} posts`}>
                <i style={{ height: day.total ? `${Math.max(8, (day.total / max) * 100)}%` : "4px" }}>
                  {day.total ? (
                    <>
                      <b style={{ flex: day.posts, background: "#e14b1b" }} />
                      <b style={{ flex: day.drafts, background: "#3dbe9a" }} />
                      <b style={{ flex: day.replies, background: "#334cb9" }} />
                    </>
                  ) : null}
                </i>
                <span>{day.label}</span>
              </div>
            ))}
          </div>
          <p className="dash-note"><i style={{ background: "#334cb9" }} /> Replies <i style={{ background: "#3dbe9a" }} /> Drafts <i style={{ background: "#e14b1b" }} /> Posts</p>
        </article>
        <article className="dash-panel">
          <header>
            <h2>{watched.length ? "Station mix" : "Studio mix"}</h2>
            <span>{mixTotal ? `${mixTotal} total` : "Empty"}</span>
          </header>
          <div className="dash-mix">
            <MixRing parts={mix} />
            <ul>
              {mix.length ? mix.map((part) => (
                <li key={part.label}>
                  <i style={{ background: part.color }} />
                  <span>{part.label}</span>
                  <strong>{mixTotal ? Math.round((part.value / mixTotal) * 100) : 0}%</strong>
                </li>
              )) : <li><span>Activity shows up here.</span></li>}
            </ul>
          </div>
        </article>
      </div>

      <article className="dash-panel">
        <header>
          <h2>Continue watching</h2>
          <button type="button" onClick={() => onOpen("stations")}>Stations</button>
        </header>
        {watched.length ? (
          <div className="dash-row">
            {watched.map((station) => (
              <button key={station.id} type="button" className="dash-show" style={{ background: tileWash(station.id) }} onClick={() => onWatch(station.id)}>
                <strong>{station.title}</strong>
                <span>{station.group || station.kind || "Live"}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="dash-note">Stations you open are kept here.</p>
        )}
      </article>

      <div className="dash-split">
        <article className="dash-panel">
          <header>
            <h2>Recent posts</h2>
            <span>{status?.posts.length ? `${status.posts.length}` : "None"}</span>
          </header>
          {status?.posts.length ? (
            <ul className="posts">
              {status.posts.map((post) => (
                <li key={post.id}>
                  <a href={post.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} />
                    {post.text}
                  </a>
                  <small>{when(post.createdAt)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-note">Posts you send from the studio land here.</p>
          )}
        </article>
        <article className="dash-panel">
          <header>
            <h2>Recently played</h2>
            <span>{recent.length ? `${recent.length}` : status?.spotifyConnected ? "Quiet" : "Spotify"}</span>
          </header>
          {recent.length ? (
            <ul className="tracks">
              {recent.map((track) => (
                <li key={`${track.url}-${track.playedAt}`}>
                  {track.art ? <img src={track.art} alt="" /> : <span className="art-fallback tiny"><Music2 size={14} /></span>}
                  <a href={track.url} target="_blank" rel="noreferrer">
                    <strong>{track.title}</strong>
                    <span>{track.artists}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-note">{status?.spotifyConnected ? "Nothing recent from Spotify yet." : "Link Spotify to see what you have been playing."}</p>
          )}
        </article>
      </div>
    </section>
  );
}

function lastDays(stats: Stats) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const row = stats.days[key] ?? { replies: 0, drafts: 0, posts: 0 };
    return {
      key,
      label: date.toLocaleDateString(undefined, { weekday: "narrow" }),
      total: row.replies + row.drafts + row.posts,
      ...row,
    };
  });
}

function when(iso: string) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
