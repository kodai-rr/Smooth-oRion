"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlignLeft,
  ArrowUp,
  AtSign,
  Check,
  CircleCheck,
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
  RefreshCw,
  Smile,
  Sparkles,
  Square,
  Sun,
  Unlink,
  Zap,
  type LucideIcon,
} from "lucide-react";

type View = "dashboard" | "talk" | "compose" | "account";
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
  model: string;
  callbackUrl: string;
  spotifyCallbackUrl: string;
};

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "talk", label: "Talk", icon: MessageCircle },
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
  const [xaiKey, setXaiKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [model, setModel] = useState("grok-4.7");
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<"x" | "spotify" | null>(null);
  const [spotifyId, setSpotifyId] = useState("");
  const [spotifySecret, setSpotifySecret] = useState("");
  const [now, setNow] = useState<Track | null>(null);
  const [recentTracks, setRecentTracks] = useState<RecentTrack[]>([]);
  const [syncedAt, setSyncedAt] = useState(0);
  const [tick, setTick] = useState(0);
  const [clock, setClock] = useState<Date | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextView = params.get("view");
    if (nextView === "dashboard" || nextView === "talk" || nextView === "compose" || nextView === "account") setView(nextView);
    const code = params.get("error");
    const detail = params.get("m");
    if (code) setNotice({ tone: "bad", text: detail || ERRORS[code] || "Something went wrong." });
    if (params.get("connected") === "1") setNotice({ tone: "good", text: "X is connected. Grok can publish from Compose." });
    if (params.get("spotify") === "1") setNotice({ tone: "good", text: "Spotify is linked. Kodai will follow what you play." });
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

  async function loadStatus() {
    const response = await fetch("/api/session");
    if (!response.ok) return;
    const next = (await response.json()) as Status;
    setStatus(next);
    setModel(next.model || "grok-4.7");
  }

  useEffect(() => {
    if (!status?.spotifyConnected) {
      setNow(null);
      setRecentTracks([]);
      return;
    }
    let stop = false;
    async function pull() {
      const response = await fetch("/api/spotify/now");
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
    const timer = window.setInterval(pull, 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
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
        const payload = await response.json().catch(() => ({ error: "Grok could not reply." }));
        throw new Error(payload.error || "Grok could not reply.");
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
      if (!aborted) setNotice({ tone: "bad", text: error instanceof Error ? error.message : "Grok stopped." });
      setMessages((current) => {
        const next = [...current];
        const last = next[next.length - 1];
        if (last?.role === "assistant" && !last.content) next.pop();
        return next;
      });
    } finally {
      setStreaming(false);
      abortRef.current = null;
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
      if (!response.ok) throw new Error(payload.error || "Grok could not write that.");
      setDraft(payload.text || "");
      if (payload.post) {
        setLive(payload.post);
        setStatus((current) => (current ? { ...current, posts: [payload.post, ...current.posts].slice(0, 8) } : current));
      } else if (payload.postError) {
        setNotice({ tone: "bad", text: payload.postError });
      }
    } catch (error) {
      setNotice({ tone: "bad", text: error instanceof Error ? error.message : "Grok could not write that." });
    } finally {
      setWriting(false);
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
          xaiApiKey: xaiKey || undefined,
          xClientId: clientId || undefined,
          xClientSecret: clientSecret || undefined,
          spotifyClientId: spotifyId || undefined,
          spotifyClientSecret: spotifySecret || undefined,
          model,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not save.");
      setStatus(payload);
      setXaiKey("");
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

  async function clearKey(field: "xaiApiKey" | "xClientId" | "xClientSecret" | "spotifyClientId") {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        field === "spotifyClientId" ? { spotifyClientId: null, spotifyClientSecret: null } : { [field]: null },
      ),
    });
    if (response.ok) setStatus(await response.json());
  }

  async function connectSpotify() {
    if (xaiKey || clientId || clientSecret || spotifyId || spotifySecret || model !== (status?.model || "grok-4.7")) {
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
    if (xaiKey || clientId || clientSecret || spotifyId || spotifySecret || model !== (status?.model || "grok-4.7")) {
      const saved = await saveSettings();
      if (!saved) return;
    }
    window.location.href = "/api/x/connect";
  }

  async function disconnect() {
    const response = await fetch("/api/x/logout", { method: "POST" });
    if (response.ok) {
      setStatus(await response.json());
      setNotice({ tone: "good", text: "Disconnected from X. Grok still works." });
    }
  }

  const count = [...draft].length;
  const titles: Record<View, { kicker: string; title: string; lede: string }> = {
    dashboard: {
      kicker: "Studio",
      title: "Dashboard",
      lede: "Your activity, connections, and what Spotify is playing.",
    },
    talk: {
      kicker: "Grok",
      title: "Talk",
      lede: "Ask Grok here. X only needs to be connected when you want to post.",
    },
    compose: {
      kicker: "X",
      title: "Compose",
      lede: "Write a post, let Grok refine it, then publish when you are ready.",
    },
    account: {
      kicker: "Keys",
      title: "Account",
      lede: "Connect Grok, X, and Spotify separately. Each one is optional.",
    },
  };
  const heading = titles[view];
  const name = displayName(status);
  const hello = clock ? `${greetingFor(clock)}${name ? `, ${name}` : ""}` : "Welcome";
  const year = clock?.getFullYear();

  return (
    <div className="app">
      <aside className="rail">
        <div className="brand">
          <div className="seal" aria-hidden="true">古</div>
          <div>
            <strong>Kodai</strong>
            <em>Grok and X</em>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <button key={item.id} type="button" data-active={view === item.id} onClick={() => setView(item.id)}>
              <span className="nav-label">
                <item.icon size={18} strokeWidth={1.75} />
                {item.label}
              </span>
              {item.id === "compose" && status?.xConnected ? <small>Live</small> : null}
            </button>
          ))}
        </nav>
        <div className="rail-foot">
          <div className="status">
            <Sparkles size={16} strokeWidth={1.75} className={status?.grok ? "status-icon on" : "status-icon"} />
            {status?.grok ? "Grok ready" : "Grok needs a key"}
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
              "X not connected"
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
      </aside>

      <main className="stage">
        <header className="stage-bar">
          <div>
            <p className="greet">{hello}</p>
            <p className="eyebrow">{heading.kicker}</p>
            <h1>{heading.title}</h1>
            <p>{heading.lede}</p>
          </div>
          {view !== "account" && status?.xConnected ? (
            <button className="ghost" type="button" onClick={() => setView("compose")}>
              <PenLine size={16} strokeWidth={1.75} />
              New post
            </button>
          ) : null}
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

        {view === "talk" ? (
          <section className="talk">
            <div className="thread" ref={threadRef}>
              {messages.length === 0 ? (
                <div className="empty">
                  <h2>Ask Grok anything.</h2>
                  <p>Start a conversation here. Connect X later if you want to publish a reply.</p>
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
                        Grok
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
                placeholder={status?.grok ? "Ask Grok" : "Add a Grok key in Account, then ask here"}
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
                Write with Grok
              </h2>
              <p>Grok can draft this without X. Turn on automatic posting only after X is connected.</p>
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
                  Post automatically when Grok finishes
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
                {writing ? "Writing" : publish && status?.xConnected ? "Write and post" : draft.trim() ? "Refine with Grok" : "Write with Grok"}
              </button>
            </aside>
          </section>
        ) : null}

        {view === "account" ? (
          <section className="account">
            <form className="card" onSubmit={saveSettings}>
              <h2>
                <Sparkles size={22} strokeWidth={1.75} />
                Grok
              </h2>
              <p>This key is separate from X. Chat and drafts work as soon as it is saved.</p>
              {status?.grok ? <div className="pill">{status.grokSource === "environment" ? "From environment" : "Key saved"}</div> : null}
              <label htmlFor="xai">xAI API key</label>
              <input
                id="xai"
                className="field"
                type="password"
                autoComplete="off"
                placeholder={status?.grok ? "Leave blank to keep the current key" : "xai-..."}
                value={xaiKey}
                onChange={(event) => setXaiKey(event.target.value)}
              />
              <label htmlFor="model">Model</label>
              <input id="model" className="field" value={model} onChange={(event) => setModel(event.target.value)} />
              <div className="row" style={{ marginTop: 16 }}>
                <button className="primary" type="submit" disabled={saving}>
                  {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} strokeWidth={1.75} />}
                  {saving ? "Saving" : "Save"}
                </button>
                {status?.grokSource === "saved" ? (
                  <button className="texty" type="button" onClick={() => clearKey("xaiApiKey")}>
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
                <p>Sign in with X when you want Kodai to publish. Reading and chatting with Grok stays available either way.</p>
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
                <p>Link Spotify the way Discord does. Kodai then follows the track, artist, art, and progress while you listen.</p>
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
              <p className="note">Redirect URI: {status?.spotifyCallbackUrl || "http://127.0.0.1:3000/api/spotify/callback"}</p>
            </div>

            <div className="card">
              <h2>
                <Link2 size={22} strokeWidth={1.75} />
                Redirect URIs
              </h2>
              <p>
                Register the address in your browser bar, including the host and port. <code>127.0.0.1</code> and <code>localhost</code> are different URIs. Copy the values below into each developer portal before you press Connect or Link.
              </p>
              <p className="uri-label">X callback URI</p>
              <div className="code">
                <code>{status?.callbackUrl || "http://127.0.0.1:3000/api/x/callback"}</code>
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(status?.callbackUrl || "");
                    setCopied("x");
                  }}
                >
                  {copied === "x" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                  {copied === "x" ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="uri-label">Spotify redirect URI</p>
              <div className="code">
                <code>{status?.spotifyCallbackUrl || "http://127.0.0.1:3000/api/spotify/callback"}</code>
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(status?.spotifyCallbackUrl || "");
                    setCopied("spotify");
                  }}
                >
                  {copied === "spotify" ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.75} />}
                  {copied === "spotify" ? "Copied" : "Copy"}
                </button>
              </div>
              <ol className="steps">
                <li>Open Kodai and look at the address bar. If it says 127.0.0.1:3001, every URI you add must use 127.0.0.1 and port 3001.</li>
                <li>On developer.x.com, open your app, then User authentication settings. Set the type to a confidential web app with Read and Write.</li>
                <li>Under Callback URI / Redirect URL, paste the X callback. You can set the website URL to the same host with no path, such as http://127.0.0.1:3001.</li>
                <li>On developer.spotify.com, open the app, then Settings. Under Redirect URIs, add the Spotify URI and save.</li>
                <li>Paste each client ID and secret into the cards above, save, then press Connect X or Link Spotify.</li>
              </ol>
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
                <p>Nothing published from Kodai yet.</p>
              )}
              <p className="note">Keys stay in a local session file for this browser. Run Kodai on your own machine.</p>
            </div>
          </section>
        ) : null}
        <footer className="rights">
          <span>{year ? `© ${year} Kodai` : "© Kodai"}</span>
          <span>All rights reserved</span>
        </footer>
      </main>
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
            {now ? (now.isPlaying ? "Listening to Spotify" : "Paused on Spotify") : "Spotify"}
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
              <h2>Nothing playing</h2>
              <p>Start a song in Spotify and this card will follow it.</p>
            </>
          ) : (
            <>
              <h2>Link Spotify</h2>
              <p>Connect once. Kodai keeps the track, artist, artwork, and progress in sync, the same way Discord shows what you are listening to.</p>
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
          <span>Grok replies</span>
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
        <p>Replies, drafts, and posts from this browser.</p>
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
            <p>No posts from Kodai yet.</p>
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
            <p>{status?.spotifyConnected ? "Spotify has not reported recent tracks yet." : "Link Spotify to see them here."}</p>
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
