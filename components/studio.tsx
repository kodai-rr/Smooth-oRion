"use client";

import { useEffect, useRef, useState } from "react";
import Room from "./room";
import EyeView from "./eye";
import { PROVIDERS, type ProviderId } from "@/lib/models";
import {
  AlertCircle,
  AlignLeft,
  ArrowUp,
  AtSign,
  Check,
  CircleCheck,
  CircleHelp,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Flame,
  KeyRound,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  MessageCircle,
  Music2,
  PenLine,
  Orbit,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Smile,
  Sparkles,
  Square,
  Sun,
  Unlink,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

type View = "dashboard" | "talk" | "room" | "eye" | "compose" | "account";
type Message = { role: "user" | "assistant"; content: string };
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

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "talk", label: "Talk", icon: MessageCircle },
  { id: "room", label: "Room", icon: Users },
  { id: "eye", label: "Sola Skimer", icon: Orbit },
  { id: "compose", label: "Compose", icon: PenLine },
  { id: "account", label: "Account", icon: KeyRound },
];

const TONES: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "plain", label: "Plain", icon: AlignLeft },
  { id: "sharp", label: "Sharp", icon: Zap },
  { id: "warm", label: "Warm", icon: Sun },
  { id: "witty", label: "Witty", icon: Smile },
  { id: "bold", label: "Bold", icon: Flame },
];

const STARTERS = [
  "Help me think this through before I post it.",
  "What is a sharper way to say this?",
  "Draft a post about what I am building.",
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

export default function Studio() {
  const [view, setView] = useState<View>("dashboard");
  const [roomOpen, setRoomOpen] = useState(false);
  const [eyeOpen, setEyeOpen] = useState(false);
  const [aside, setAside] = useState(false);
  const [planet, setPlanet] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState<{ tone: "bad" | "good"; text: string } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [talk, setTalk] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [idea, setIdea] = useState("");
  const [tone, setTone] = useState("sharp");
  const [publish, setPublish] = useState(false);
  const [writing, setWriting] = useState(false);
  const [posting, setPosting] = useState(false);
  const [live, setLive] = useState<Post | null>(null);
  const [provider, setProvider] = useState<ProviderId>("xai");
  const [providerKey, setProviderKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [model, setModel] = useState("grok-4.7");
  const [showSecret, setShowSecret] = useState(false);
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
  const threadRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const knownModel = useRef<string | null>(null);
  const knownProvider = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextView = params.get("view");
    if (nextView === "dashboard" || nextView === "talk" || nextView === "room" || nextView === "eye" || nextView === "compose" || nextView === "account") {
      setView(nextView);
      if (nextView === "room") setRoomOpen(true);
      if (nextView === "eye") setEyeOpen(true);
    }
    const code = params.get("error");
    const detail = params.get("m");
    if (code) setNotice({ tone: "bad", text: detail || ERRORS[code] || "Something went wrong." });
    if (params.get("connected") === "1") setNotice({ tone: "good", text: "X is connected. Compose can publish." });
    if (params.get("spotify") === "1") setNotice({ tone: "good", text: "Spotify is with you. The studio will follow the song." });
    if (params.toString()) window.history.replaceState({}, "", "/");

    const storedTalk = sessionStorage.getItem("kodai-chat");
    const storedDraft = sessionStorage.getItem("kodai-draft");
    if (storedTalk) {
      try {
        const parsed = JSON.parse(storedTalk) as Message[];
        if (Array.isArray(parsed)) setMessages(parsed.slice(-40));
      } catch {
        sessionStorage.removeItem("kodai-chat");
      }
    }
    if (storedDraft) setDraft(storedDraft);
    setPublish(localStorage.getItem("kodai-autopost") === "1");
    void loadStatus();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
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
    sessionStorage.setItem("kodai-chat", JSON.stringify(messages.slice(-40)));
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    sessionStorage.setItem("kodai-draft", draft);
  }, [draft]);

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
    if (!now?.isPlaying) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [now?.isPlaying, now?.title, syncedAt]);

  async function ask(text: string) {
    const content = text.trim();
    if (!content || streaming) return;
    const history = [...messages, { role: "user" as const, content }].slice(-20);
    setMessages([...history, { role: "assistant", content: "" }]);
    setTalk("");
    setNotice(null);
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/grok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ mode: "chat", messages: history }),
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => ({ error: "The model could not reply." }));
        throw new Error(payload.error || "The model could not reply.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((item) => item.startsWith("data:"));
          if (!line) continue;
          const event = JSON.parse(line.slice(5).trim()) as { delta?: string; error?: string };
          if (event.error) throw new Error(event.error);
          if (event.delta) {
            const delta = event.delta;
            setMessages((current) => {
              const next = [...current];
              const last = next[next.length - 1];
              if (!last || last.role !== "assistant") return current;
              next[next.length - 1] = { ...last, content: last.content + delta };
              return next;
            });
          }
        }
      }
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === "AbortError";
      if (!aborted) setNotice({ tone: "bad", text: error instanceof Error ? error.message : "The model stopped." });
      setMessages((current) => {
        const next = [...current];
        const last = next[next.length - 1];
        if (last?.role === "assistant" && !last.content) next.pop();
        return next;
      });
    } finally {
      setStreaming(false);
      abortRef.current = null;
      void loadStatus();
    }
  }

  async function writeWithGrok() {
    if (writing) return;
    setWriting(true);
    setLive(null);
    setNotice(null);
    try {
      const response = await fetch("/api/grok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft",
          idea,
          tone,
          existing: draft,
          publish: publish && status?.xConnected,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The model could not write that.");
      setDraft(payload.text || "");
      if (payload.post) {
        setLive(payload.post);
        setStatus((current) => (current ? { ...current, posts: [payload.post, ...current.posts].slice(0, 8) } : current));
      } else if (payload.postError) {
        setNotice({ tone: "bad", text: payload.postError });
      }
    } catch (error) {
      setNotice({ tone: "bad", text: error instanceof Error ? error.message : "The model could not write that." });
    } finally {
      setWriting(false);
      void loadStatus();
    }
  }

  async function publishText(text: string) {
    const content = text.trim();
    if (!content || posting) return;
    if (!status?.xConnected) {
      setView("account");
      setNotice({ tone: "bad", text: "Connect X to publish this." });
      return;
    }
    setPosting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/x/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: content }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "X rejected the post.");
      setLive(payload.post);
      setStatus((current) => (current ? { ...current, posts: [payload.post, ...current.posts].slice(0, 8) } : current));
      setNotice({ tone: "good", text: "Posted to X." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not post.";
      if (/connect/i.test(message)) {
        setStatus((current) => (current ? { ...current, xConnected: false, user: null } : current));
      }
      setNotice({ tone: "bad", text: message });
    } finally {
      setPosting(false);
      void loadStatus();
    }
  }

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
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || model !== (status?.model || "grok-4.7") || provider !== (status?.provider || "xai")) {
      const saved = await saveSettings();
      if (!saved) return;
    }
    window.location.href = "/api/spotify/connect";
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
    if (providerKey || clientId || clientSecret || spotifyId || spotifySecret || model !== (status?.model || "grok-4.7") || provider !== (status?.provider || "xai")) {
      const saved = await saveSettings();
      if (!saved) return;
    }
    window.location.href = "/api/x/connect";
  }

  async function disconnect() {
    const response = await fetch("/api/x/logout", { method: "POST" });
    if (response.ok) {
      setStatus(await response.json());
      setNotice({ tone: "good", text: "Disconnected from X. Chat still works." });
    }
  }

  const count = [...draft].length;
  const voice = status?.modelLabel || "the model";
  const titles: Record<View, { kicker: string; title: string; lede: string }> = {
    dashboard: {
      kicker: "Studio",
      title: "Dashboard",
      lede: "The week so far, the people connected, and the song in the room.",
    },
    talk: {
      kicker: voice,
      title: "Talk",
      lede: `A quiet thread with ${voice}. It stays in this browser until you decide to publish.`,
    },
    room: {
      kicker: "Community",
      title: "Room",
      lede: "A room that opens between the people here. What you write is sealed before it travels.",
    },
    eye: {
      kicker: "System",
      title: "Sola Skimer",
      lede: "The solar system, kept live. Open a world, follow its trajectory, and skim the ground when you want Earth itself.",
    },
    compose: {
      kicker: "X",
      title: "Compose",
      lede: `Find the line, let ${voice} sharpen it, and send it when it feels ready.`,
    },
    account: {
      kicker: "Account",
      title: "Account",
      lede: "The voice you write with, the account you publish from, and the music you are in.",
    },
  };
  const heading = titles[view];
  const name = displayName(status);
  const hello = clock ? `${greetingFor(clock)}${name ? `, ${name}` : ""}` : "Welcome";

  useEffect(() => {
    const sync = () => {
      if (!document.fullscreenElement) setPlanet(false);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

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

  return (
    <div className={`app${aside ? " rail-aside" : ""}${planet ? " observing" : ""}`}>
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
              onClick={() => {
                setView(item.id);
                if (item.id === "room") setRoomOpen(true);
                if (item.id === "eye") setEyeOpen(true);
              }}
            >
              <span className="nav-label">
                <item.icon size={18} strokeWidth={1.75} />
                <span>{item.label}</span>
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

      <main className="stage">
        <header className="stage-bar">
          <div>
            <p className="greet">{hello}</p>
            <p className="eyebrow">{heading.kicker}</p>
            <h1>{heading.title}</h1>
            <p>{heading.lede}</p>
          </div>
          <div className="stage-actions">
            <button className="ghost" type="button" onClick={() => setGuideOpen(true)} aria-expanded={guideOpen}>
              <CircleHelp size={16} strokeWidth={1.75} />
              How to connect
            </button>
            {view !== "account" && status?.xConnected ? (
              <button className="ghost" type="button" onClick={() => setView("compose")}>
                <PenLine size={16} strokeWidth={1.75} />
                New post
              </button>
            ) : null}
          </div>
        </header>

        {notice ? (
          <div className={notice.tone === "good" ? "banner good" : "banner"}>
            {notice.tone === "good" ? (
              <CircleCheck size={18} strokeWidth={1.75} />
            ) : (
              <AlertCircle size={18} strokeWidth={1.75} />
            )}
            <span>{notice.text}</span>
          </div>
        ) : null}

        {view === "dashboard" ? (
          <Dashboard
            status={status}
            now={now}
            recent={recentTracks}
            syncedAt={syncedAt}
            tick={tick}
            onConnect={() => void connectSpotify()}
          />
        ) : null}

        {roomOpen ? (
          <div className="room-slot" hidden={view !== "room"}>
            <Room />
          </div>
        ) : null}

        {eyeOpen ? (
          <div className="room-slot" hidden={view !== "eye"}>
            <EyeView planet={planet} onPlanet={watchPlanet} />
          </div>
        ) : null}

        {view === "talk" ? (
          <section className="talk">
            <div className="thread" ref={threadRef}>
              {messages.length === 0 ? (
                <div className="empty">
                  <h2>The thread is open.</h2>
                  <p>Begin with a thought. Publishing can wait until you are signed in to X.</p>
                  <div className="chips">
                    {STARTERS.map((prompt) => (
                      <button key={prompt} type="button" onClick={() => setTalk(prompt)}>
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message, index) => (
                  <article key={`${message.role}-${index}`} className={`bubble ${message.role}`}>
                    {message.role === "assistant" ? (
                      <div className="kicker">
                        <Sparkles size={14} strokeWidth={1.75} />
                        {voice}
                      </div>
                    ) : (
                      <div className="kicker">You</div>
                    )}
                    <div className="body">
                      {message.content}
                      {streaming && index === messages.length - 1 && message.role === "assistant" ? (
                        <span className="caret" />
                      ) : null}
                    </div>
                    {message.role === "assistant" && message.content && !streaming ? (
                      <div className="actions">
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(message.content);
                            setView("compose");
                          }}
                        >
                          <PenLine size={15} strokeWidth={1.75} />
                          Use in Compose
                        </button>
                        <button type="button" onClick={() => publishText(message.content)} disabled={posting}>
                          {status?.xConnected ? <ArrowUp size={15} strokeWidth={1.75} /> : <Link2 size={15} strokeWidth={1.75} />}
                          {status?.xConnected ? "Post to X" : "Connect X to post"}
                        </button>
                      </div>
                    ) : null}
                  </article>
                ))
              )}
            </div>
            <form
              className="dock"
              onSubmit={(event) => {
                event.preventDefault();
                void ask(talk);
              }}
            >
              <textarea
                value={talk}
                placeholder={status?.llm ? `Ask ${voice}` : "Add an API key in Account, then ask here"}
                rows={2}
                onChange={(event) => setTalk(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void ask(talk);
                  }
                }}
              />
              <button className="primary" type="submit" disabled={streaming || !talk.trim()}>
                {streaming ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={16} strokeWidth={1.75} />}
                {streaming ? "Thinking" : "Send"}
              </button>
              <div className="hint">
                {streaming ? (
                  <button
                    className="texty"
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                  >
                    <Square size={12} strokeWidth={2} />
                    Stop
                  </button>
                ) : (
                  "Cmd+Enter to send"
                )}
              </div>
            </form>
          </section>
        ) : null}

        {view === "compose" ? (
          <section className="compose">
            <div className="sheet">
              <div className="sheet-top">
                <span className="mark">
                  {status?.xConnected ? <CircleCheck size={14} strokeWidth={1.75} /> : <PenLine size={14} strokeWidth={1.75} />}
                  {status?.xConnected ? "Ready to post" : "Draft"}
                </span>
                <span className={count > 280 ? "counter over" : "counter"}>{count} / 280</span>
              </div>
              <textarea
                value={draft}
                placeholder="The post itself."
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className="sheet-bottom">
                <span className="note">{count > 280 ? "Over the standard length. Premium accounts can go longer." : "Standard X length is 280."}</span>
                <button className="secondary" type="button" disabled={!draft.trim() || posting} onClick={() => publishText(draft)}>
                  {posting ? <LoaderCircle size={16} className="spin" /> : status?.xConnected ? <ArrowUp size={16} strokeWidth={1.75} /> : <Link2 size={16} strokeWidth={1.75} />}
                  {posting ? "Posting" : status?.xConnected ? "Post to X" : "Connect X to post"}
                </button>
              </div>
              {live ? (
                <div className="live">
                  <CircleCheck size={16} strokeWidth={1.75} />
                  Live on X.
                  <a href={live.url} target="_blank" rel="noreferrer">
                    Open the post
                    <ExternalLink size={14} strokeWidth={1.75} />
                  </a>
                </div>
              ) : null}
            </div>
            <aside className="panel">
              <h2>
                <Sparkles size={22} strokeWidth={1.75} />
                Write
              </h2>
              <p>Write it here first. When X is connected, the finished line can go out on its own.</p>
              <div className="tones">
                {TONES.map((item) => (
                  <button key={item.id} type="button" data-active={tone === item.id} onClick={() => setTone(item.id)}>
                    <item.icon size={14} strokeWidth={1.75} />
                    {item.label}
                  </button>
                ))}
              </div>
              <label htmlFor="idea">Idea or instruction</label>
              <textarea
                id="idea"
                className="field"
                rows={5}
                value={idea}
                placeholder="A launch note, a correction, a question worth asking."
                onChange={(event) => setIdea(event.target.value)}
              />
              <label className="switch">
                <input
                  type="checkbox"
                  checked={publish}
                  onChange={(event) => {
                    setPublish(event.target.checked);
                    localStorage.setItem("kodai-autopost", event.target.checked ? "1" : "0");
                  }}
                />
                <span>
                  Post automatically when the draft is ready
                  <br />
                  <span className="note">{status?.xConnected ? "X is connected." : "Connect X in Account first."}</span>
                </span>
              </label>
              <button
                className="primary"
                type="button"
                disabled={writing || (!idea.trim() && !draft.trim())}
                onClick={() => void writeWithGrok()}
              >
                {writing ? (
                  <LoaderCircle size={16} className="spin" />
                ) : publish && status?.xConnected ? (
                  <ArrowUp size={16} strokeWidth={1.75} />
                ) : draft.trim() ? (
                  <RefreshCw size={16} strokeWidth={1.75} />
                ) : (
                  <Sparkles size={16} strokeWidth={1.75} />
                )}
                {writing ? "Writing" : publish && status?.xConnected ? "Write and post" : draft.trim() ? "Refine" : "Write"}
              </button>
            </aside>
          </section>
        ) : null}

        {view === "account" ? (
          <section className="account">
            <form className="card" onSubmit={saveSettings}>
              <h2>
                <Sparkles size={22} strokeWidth={1.75} />
                Model
              </h2>
              <p>Choose the voice that answers. The key stays sealed on this machine, apart from X.</p>
              {status?.llm && status.provider === provider ? (
                <div className="pill">{status.llmSource === "environment" ? "From environment" : "Key saved"} · {status.tier === "free" ? "Free" : "Paid"}</div>
              ) : null}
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
              <label htmlFor="model">Model</label>
              <select
                id="model"
                className="field"
                value={(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models.some((item) => item.id === model) ? model : "custom"}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "custom") {
                    const known = (PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models.some((item) => item.id === model);
                    if (known) setModel("");
                    return;
                  }
                  setModel(value);
                }}
              >
                {(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models.some((item) => item.tier === "free") ? (
                  <optgroup label="Free">
                    {(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models
                      .filter((item) => item.tier === "free")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </optgroup>
                ) : null}
                {(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models.some((item) => item.tier === "paid") ? (
                  <optgroup label="Paid">
                    {(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models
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
              {(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).models.some((item) => item.id === model) ? null : (
                <input
                  id="custom-model"
                  className="field"
                  value={model}
                  placeholder="Model id from the provider"
                  onChange={(event) => setModel(event.target.value)}
                  style={{ marginTop: 8 }}
                />
              )}
              <p className="note">{(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).hint}</p>
              <label htmlFor="provider-key">{(PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).keyLabel}</label>
              <input
                id="provider-key"
                className="field"
                type="password"
                autoComplete="off"
                placeholder={status?.keys?.[provider] ? "Leave blank to keep the current key" : (PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]).placeholder}
                value={providerKey}
                onChange={(event) => setProviderKey(event.target.value)}
              />
              <div className="row" style={{ marginTop: 16 }}>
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

            <div className="card">
              <h2>
                <AtSign size={22} strokeWidth={1.75} />
                X
              </h2>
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
              ) : (
                <p>Sign in when a line is ready to leave the studio. Until then, the conversation stays here.</p>
              )}
              {status?.xConfigured ? (
                <div className="pill">{status.xSource === "environment" ? "Client from environment" : "Client saved"}</div>
              ) : null}
              <label htmlFor="client">Client ID</label>
              <input
                id="client"
                className="field"
                autoComplete="off"
                placeholder={status?.xConfigured ? "Leave blank to keep the current ID" : "From the X developer portal"}
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
              />
              <label htmlFor="secret">Client secret</label>
              <div className="secret-wrap">
                <input
                  id="secret"
                  className="field"
                  type={showSecret ? "text" : "password"}
                  autoComplete="off"
                  placeholder="Required for confidential web apps"
                  value={clientSecret}
                  onChange={(event) => setClientSecret(event.target.value)}
                />
                <button className="ghost" type="button" onClick={() => setShowSecret((value) => !value)}>
                  {showSecret ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                  {showSecret ? "Hide" : "Show"}
                </button>
              </div>
              <div className="row" style={{ marginTop: 16 }}>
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

            <div className="card">
              <h2>
                <Music2 size={22} strokeWidth={1.75} />
                Spotify
              </h2>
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
                      <span>Listening status updates on its own</span>
                    </div>
                  </div>
                  <button className="ghost" type="button" onClick={() => void disconnectSpotify()}>
                    <Unlink size={16} strokeWidth={1.75} />
                    Disconnect
                  </button>
                </>
              ) : (
                <p>Bring the song you are playing into the studio. The card follows the title, the artist, the art, and where you are in the track.</p>
              )}
              {status?.spotifyConfigured ? (
                <div className="pill">{status.spotifySource === "environment" ? "App from environment" : "App saved"}</div>
              ) : null}
              <label htmlFor="spotify-id">Client ID</label>
              <input
                id="spotify-id"
                className="field"
                autoComplete="off"
                placeholder={status?.spotifyConfigured ? "Leave blank to keep the current ID" : "From the Spotify developer dashboard"}
                value={spotifyId}
                onChange={(event) => setSpotifyId(event.target.value)}
              />
              <label htmlFor="spotify-secret">Client secret</label>
              <input
                id="spotify-secret"
                className="field"
                type="password"
                autoComplete="off"
                placeholder="Required"
                value={spotifySecret}
                onChange={(event) => setSpotifySecret(event.target.value)}
              />
              <div className="row" style={{ marginTop: 16 }}>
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
              <p className="note">The redirect URI to register is in How to connect.</p>
            </div>

            <div className="card">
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
                <p>Nothing has left the studio yet.</p>
              )}
            </div>
          </section>
        ) : null}
        <footer className="rights">
          <span>{year ? `© ${year} Smooth Orion` : "© Smooth Orion"}</span>
          <span>All rights reserved</span>
        </footer>
      </main>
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
          <li>
            <strong>Room</strong>
            Messages in the room are sealed in this browser before they go out. Anything left in the clear is ignored.
          </li>
        </ol>
        <p className="note">Use the host and port in the address bar. 127.0.0.1 and localhost are different URIs.</p>
      </aside>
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

function displayName(status: Status | null) {
  const raw = status?.user?.name || status?.spotifyUser?.name || "";
  return raw.trim().split(/\s+/)[0] || "";
}

function Dashboard({
  status,
  now,
  recent,
  syncedAt,
  tick,
  onConnect,
}: {
  status: Status | null;
  now: Track | null;
  recent: RecentTrack[];
  syncedAt: number;
  tick: number;
  onConnect: () => void;
}) {
  const stats = status?.stats ?? { replies: 0, drafts: 0, posts: 0, days: {} };
  const days = lastDays(stats);
  const max = Math.max(1, ...days.map((day) => day.total));
  const elapsed = now
    ? Math.min(now.durationMs || 0, now.progressMs + (now.isPlaying ? Date.now() - syncedAt : 0))
    : 0;
  void tick;

  return (
    <section className="dashboard">
      <article className={`now card${now ? "" : " idle"}`}>
        {now ? (
          now.art ? <img src={now.art} alt="" /> : <div className="art-fallback"><Music2 size={28} /></div>
        ) : null}
        <div>
          <p className="listening-label">
            <Music2 size={14} strokeWidth={1.75} />
            {now ? (now.isPlaying ? "Now playing" : "Paused") : "Listening"}
          </p>
          {now ? (
            <>
              <h2>{now.title}</h2>
              <p>
                {now.artists}
                {now.album ? ` · ${now.album}` : ""}
              </p>
              <div className="progress" aria-hidden="true">
                <span style={{ width: `${now.durationMs ? (elapsed / now.durationMs) * 100 : 0}%` }} />
              </div>
              <div className="times">
                <span>{clock(elapsed)}</span>
                <span>{clock(now.durationMs)}</span>
              </div>
              <a href={now.url} target="_blank" rel="noreferrer">
                Open in Spotify
                <ExternalLink size={14} strokeWidth={1.75} />
              </a>
            </>
          ) : status?.spotifyConnected ? (
            <>
              <h2>Waiting on a song.</h2>
              <p>Press play, and this card will stay with it.</p>
            </>
          ) : (
            <>
              <h2>Let the music in</h2>
              <p>Connect once. The track, the artist, the artwork, and your place in the song stay with you while you listen.</p>
              <button className="primary" type="button" onClick={onConnect}>
                <Music2 size={16} strokeWidth={1.75} />
                Link Spotify
              </button>
            </>
          )}
        </div>
      </article>

      <div className="metrics">
        <div className="metric">
          <Sparkles size={16} />
          <strong>{stats.replies}</strong>
          <span>Replies</span>
        </div>
        <div className="metric">
          <PenLine size={16} />
          <strong>{stats.drafts}</strong>
          <span>Drafts written</span>
        </div>
        <div className="metric">
          <ArrowUp size={16} />
          <strong>{stats.posts}</strong>
          <span>Posts on X</span>
        </div>
        <div className="metric">
          <Music2 size={16} />
          <strong>{status?.spotifyConnected ? "Live" : "Off"}</strong>
          <span>{status?.spotifyUser ? status.spotifyUser.name : "Spotify"}</span>
        </div>
      </div>

      <article className="card">
        <h2>Last 7 days</h2>
        <p>What this week has held: replies, drafts, and posts.</p>
        <div className="bars">
          {days.map((day) => (
            <div className="bar" key={day.key} title={`${day.replies} replies, ${day.drafts} drafts, ${day.posts} posts`}>
              <i style={{ height: day.total ? `${Math.max(8, (day.total / max) * 100)}%` : "4px" }} />
              <span>{day.label}</span>
            </div>
          ))}
        </div>
      </article>

      <div className="split">
        <article className="card">
          <h2>Recent posts</h2>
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
            <p>No posts have gone out yet.</p>
          )}
        </article>
        <article className="card">
          <h2>Recently played</h2>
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
            <p>{status?.spotifyConnected ? "The last songs have not arrived yet." : "Link Spotify, and the songs you just heard will gather here."}</p>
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

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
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
