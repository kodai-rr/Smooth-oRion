"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Captions, Check, ChevronLeft, CircleAlert, CircleDot, Clock, Globe, Heart, LoaderCircle, Lock, Maximize2, MessageSquare, Minimize2, PanelRightClose, PanelRightOpen, Pause, PictureInPicture2, Pin, Play, Radio, RectangleHorizontal, Share2, Star, Tv, Volume2, VolumeX, X } from "lucide-react";
import { BROADCASTS, isStationRef, stationById, type FeedKind } from "@/lib/broadcast";
import { CAPTION_LANGS } from "@/lib/captions";
import { isTranslateLang, nllbCode, stationSpeech, translateLabel } from "@/lib/live-translation/languages";
import { LiveTranslationController } from "@/lib/live-translation/controller";
import { shellPhone } from "@/lib/shell-host";
import { dragPane, keepPane, readPane } from "@/lib/pane-resize";
import OrionMark from "@/components/orion-mark";
import { GIF_BYTES, GIF_EDGE, REACTION_GIFS, TEXT_LIMIT, gifEdge, reactionGif } from "@/lib/reaction";
import { LANG_EVENT, preferredLang } from "@/lib/app-lang";
import { sourceForTranslate } from "@/lib/guess-lang";
import { translateRoomText } from "@/lib/live-translation/engines";
import { insertMention, mentionQuery, splitMentions } from "@/lib/mentions";
import { loadTranslatePrefs, saveTranslatePrefs, TRANSLATE_EVENT } from "@/lib/dm-translate";

const KINDS: { id: FeedKind; label: string }[] = [
  { id: "tv", label: "TV" },
  { id: "radio", label: "Radio" },
  { id: "camera", label: "Cameras" },
];

const WASH: Record<string, string> = {
  "nasa-tv": "linear-gradient(145deg, #1a4d66 0%, #0b1c2c 58%, #12324a 100%)",
  dw: "linear-gradient(145deg, #243056 0%, #0b1220 55%, #1a2744 100%)",
  npr: "linear-gradient(145deg, #2a3a48 0%, #101820 58%, #1c2430 100%)",
  soma: "linear-gradient(145deg, #1d4a3c 0%, #0c1a16 58%, #12332c 100%)",
  fip: "linear-gradient(145deg, #3a2a4a 0%, #140e1c 55%, #2a2038 100%)",
};

type Guide = {
  id: string;
  kind: "tv" | "radio";
  title: string;
  detail: string;
  stream: string;
  credit: string;
};

type Card = { id: string; title: string; group: string; country: string; logo: string };
type Section = { name: string; total: number; channels: Card[] };
type Saved = Card & { kind: "tv" | "radio" };
type Lane = "all" | "fav" | "recent";
function fullscreenNode() {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement || doc.webkitFullscreenElement || null;
}

const FAV_KEY = "smooth-orion-favs";
const RECENT_KEY = "smooth-orion-recent";
const CHAT_KEY = "smooth-orion-stream-chat";
const DEFAULT_TV_KEY = "smooth-orion-default-tv";
const VOLUME_KEY = "smooth-orion-volume";
const SUB_KEY = "smooth-orion-subs";
const SUB_LANG_KEY = "smooth-orion-sub-lang";

function readVolume() {
  if (typeof window === "undefined") return 1;
  const value = Number(window.localStorage.getItem(VOLUME_KEY));
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 1;
}

function blockedDefault(id: string, title: string) {
  const name = title.trim().toLowerCase();
  return id === "nasa-tv" || name === "nasa" || name === "nasa tv";
}

function readDefaultTv(): Saved | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DEFAULT_TV_KEY) || "null");
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.title !== "string") return null;
    if (parsed.kind !== "tv" || blockedDefault(parsed.id, parsed.title)) return null;
    return {
      id: parsed.id,
      title: parsed.title,
      group: typeof parsed.group === "string" ? parsed.group : "",
      country: typeof parsed.country === "string" ? parsed.country : "",
      logo: typeof parsed.logo === "string" ? parsed.logo : "",
      kind: "tv",
    };
  } catch {
    return null;
  }
}

const QUICK = ["🔥", "👏", "😂", "♥", "😮"];
const EMOTES = ["😭", "😍", "🤣", "👍", "👎", "🎉", "💯", "🙏", "😎", "🤯", "😴", "😬", "🤝", "👀", "💪", "✨", "💀", "🥳", "😢", "😡", "🤔", "🙌", "💖", "⭐", "🚀", "🎵", "👋", "😅", "🫶", "🫡"];

function chatWhen(at: number) {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function MentionText({ text }: { text: string }) {
  return <>{splitMentions(text).map((part, index) => part.mention ? <span key={`${part.text}-${index}`} className="air-mention">{part.text}</span> : part.text)}</>;
}

function LiveChat({
  title,
  draft,
  onDraft,
  chat,
  log,
}: {
  title: string;
  draft: string;
  onDraft: (value: string) => void;
  chat: {
    lines: { id: string; name: string; text: string; self: boolean; at: number }[];
    ready: boolean;
    held: boolean;
    gifs: Record<string, string>;
  };
  log: { current: HTMLDivElement | null };
}) {
  const ready = chat.ready && !chat.held;
  const file = useRef<HTMLInputElement>(null);
  const [tray, setTray] = useState<"emotes" | "gifs" | null>(null);
  const [gifNote, setGifNote] = useState("");
  const [gifLink, setGifLink] = useState("");
  const [gifQuery, setGifQuery] = useState("");
  const [openGifs, setOpenGifs] = useState<{ url: string; label: string; source: string }[]>([]);
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [translateFrom, setTranslateFrom] = useState("en");
  const [targetLang, setTargetLang] = useState("en");
  const [gloss, setGloss] = useState<Record<string, { text: string; source: string; target: string }>>({});
  const [glossBusy, setGlossBusy] = useState("");
  const translateSeen = useRef(new Set<string>());
  const translateQueue = useRef(Promise.resolve());
  const people = [...new Set(chat.lines.map((line) => line.name).filter(Boolean))];
  useEffect(() => {
    const node = log.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chat.lines, gloss, log]);
  useEffect(() => {
    const sync = () => {
      const prefs = loadTranslatePrefs();
      setAutoTranslate(prefs.auto);
      setTranslateFrom(prefs.from);
      setTargetLang(preferredLang());
      translateSeen.current.clear();
    };
    sync();
    window.addEventListener(LANG_EVENT, sync);
    window.addEventListener(TRANSLATE_EVENT, sync);
    return () => {
      window.removeEventListener(LANG_EVENT, sync);
      window.removeEventListener(TRANSLATE_EVENT, sync);
    };
  }, []);
  useEffect(() => {
    if (!autoTranslate) return;
    for (const line of chat.lines) {
      if (reactionGif(line.text)) continue;
      const source = sourceForTranslate(line.text, isTranslateLang(translateFrom) ? translateFrom : "en", isTranslateLang(targetLang) ? targetLang : "en");
      if (!source || source === targetLang) continue;
      if (gloss[line.id]?.target === targetLang) continue;
      const key = `${line.id}:${source}:${targetLang}`;
      if (translateSeen.current.has(key)) continue;
      translateSeen.current.add(key);
      translateQueue.current = translateQueue.current.then(async () => {
        const from = nllbCode(source);
        const to = nllbCode(targetLang);
        if (!from || !to || from === to) return;
        setGlossBusy(line.id);
        try {
          const translated = await translateRoomText(line.text, from, to, () => {});
          if (translated.trim()) setGloss((current) => ({ ...current, [line.id]: { text: translated, target: targetLang, source } }));
        } finally {
          setGlossBusy("");
        }
      }).catch(() => {
        translateSeen.current.delete(key);
      });
    }
  }, [autoTranslate, chat.lines, gloss, targetLang, translateFrom]);
  function tagChoices(value: string) {
    const query = mentionQuery(value);
    if (query == null) return [];
    const needle = query.toLowerCase();
    return people.filter((name) => name.toLowerCase().includes(needle)).slice(0, 6);
  }
  async function translateLine(line: { id: string; text: string }) {
    const source = sourceForTranslate(line.text, isTranslateLang(translateFrom) ? translateFrom : "en", isTranslateLang(targetLang) ? targetLang : "en");
    const from = nllbCode(source);
    const to = nllbCode(targetLang);
    if (!from || !to) return;
    setGlossBusy(line.id);
    try {
      const translated = await translateRoomText(line.text, from, to, () => {});
      if (translated.trim()) setGloss((current) => ({ ...current, [line.id]: { text: translated, target: targetLang, source } }));
    } finally {
      setGlossBusy("");
    }
  }
  useEffect(() => {
    if (tray !== "gifs") return;
    const query = gifQuery.trim() || "reaction";
    const timer = window.setTimeout(() => {
      void fetch(`/api/reactions?q=${encodeURIComponent(query)}`)
        .then((response) => response.ok ? response.json() : { gifs: [] })
        .then((body) => setOpenGifs(Array.isArray(body?.gifs) ? body.gifs : []))
        .catch(() => setOpenGifs([]));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [tray, gifQuery]);
  function say(text: string) {
    const visual = reactionGif(text);
    const clean = visual ? `gif:${visual.src}` : text.replace(/\s+/g, " ").trim().slice(0, TEXT_LIMIT);
    if (!clean || !ready) return;
    window.dispatchEvent(new CustomEvent("orion-stream-say", { detail: { text: clean } }));
    onDraft("");
    setGifLink("");
    setGifNote("");
  }
  return (
    <section className="air-chat" aria-label="Stream chat">
      <header>
        <strong>Chat</strong>
        <span>{chat.ready ? title : "This stream"}</span>
        <button type="button" data-active={autoTranslate} aria-pressed={autoTranslate} onClick={() => {
          const next = saveTranslatePrefs({ ...loadTranslatePrefs(), auto: !autoTranslate });
          setAutoTranslate(next.auto);
        }}>
          Auto translate {autoTranslate ? "on" : "off"}
        </button>
      </header>
      <div className="air-chat-log" ref={log}>
        {chat.lines.length === 0 ? (
          <p>{chat.held ? <>Verify your display name in <button type="button" className="air-pref-link" onClick={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "preferences" }))}>Preferences</button> before chatting.</> : chat.ready ? "Say something, or send a reaction." : "Connect to talk with people watching this live stream."}</p>
        ) : (
          chat.lines.map((line) => {
            const visual = reactionGif(line.text);
            const src = visual?.kind === "blob" ? chat.gifs[visual.src] : visual?.src;
            return (
              <article key={line.id} data-self={line.self ? "true" : "false"}>
                <p className="air-chat-meta">
                  <strong>{line.self ? "You" : line.name}</strong>
                  <time dateTime={new Date(line.at).toISOString()}>{chatWhen(line.at)}</time>
                </p>
                {visual && src ? <img className="air-gif" src={src} alt="GIF reaction" referrerPolicy="no-referrer" /> : <p>{visual ? "GIF" : <MentionText text={line.text} />}</p>}
                {autoTranslate && gloss[line.id]?.target === targetLang ? <p className="air-gloss"><span>{translateLabel(gloss[line.id].source)} to {translateLabel(gloss[line.id].target)}</span>{gloss[line.id].text}</p> : null}
                {glossBusy === line.id ? <p className="air-gloss">Translating on this device…</p> : null}
                {!visual ? <button type="button" className="air-translate" onClick={() => void translateLine(line)}>Translate this message</button> : null}
              </article>
            );
          })
        )}
      </div>
      <div className="air-react" role="group" aria-label="Quick reactions">
        {QUICK.map((mark) => (
          <button key={mark} type="button" disabled={!ready} onClick={() => say(mark)}>{mark}</button>
        ))}
        <button type="button" data-active={tray === "emotes"} disabled={!ready} onClick={() => setTray((current) => current === "emotes" ? null : "emotes")}>Emotes</button>
        <button type="button" data-active={tray === "gifs"} disabled={!ready} onClick={() => setTray((current) => current === "gifs" ? null : "gifs")}>GIFs</button>
      </div>
      {tray === "emotes" ? (
        <div className="air-emotes" role="group" aria-label="More emotes">
          {EMOTES.map((mark) => (
            <button key={mark} type="button" onClick={() => say(mark)}>{mark}</button>
          ))}
        </div>
      ) : null}
      {tray === "gifs" ? (
        <div className="air-gif-tray">
          <input
            value={gifQuery}
            placeholder="Search open GIFs"
            aria-label="Search open GIFs"
            onChange={(event) => setGifQuery(event.target.value.slice(0, 40))}
          />
          <div className="air-gif-grid" role="group" aria-label="Reaction GIFs">
            {REACTION_GIFS.map((item) => (
              <button key={item.id} type="button" aria-label={item.label} onClick={() => say(`gif:/reactions/${item.id}.gif`)}>
                <img src={`/reactions/${item.id}.gif`} alt="" />
              </button>
            ))}
            {openGifs.map((item) => (
              <button key={item.url} type="button" title={`${item.label} · ${item.source}`} aria-label={item.label} onClick={() => say(`gif:${item.url}`)}>
                <img src={item.url} alt="" referrerPolicy="no-referrer" />
              </button>
            ))}
          </div>
          <div className="air-gif-share">
            <input
              value={gifLink}
              placeholder="Paste a GIF link"
              aria-label="GIF link"
              onChange={(event) => { setGifLink(event.target.value); setGifNote(""); }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                const visual = reactionGif(`gif:${gifLink.trim()}`);
                if (!visual || visual.kind === "blob") { setGifNote("Use a GIF link from Wikimedia, Tenor, Giphy, Imgur, or Gifer."); return; }
                say(`gif:${visual.src}`);
              }}
            />
            <button type="button" onClick={() => file.current?.click()}>Share GIF</button>
            <input
              ref={file}
              type="file"
              accept="image/gif,.gif"
              hidden
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (!picked) return;
                if (picked.size > GIF_BYTES) { setGifNote("GIFs need to be under 96KB."); return; }
                void picked.arrayBuffer().then((buffer) => {
                  const bytes = new Uint8Array(buffer);
                  const head = String.fromCharCode(...bytes.subarray(0, 6));
                  if (head !== "GIF87a" && head !== "GIF89a" || !gifEdge(bytes)) { setGifNote(`Use a GIF up to ${GIF_EDGE}px and 96KB.`); return; }
                  window.dispatchEvent(new CustomEvent("orion-stream-gif", { detail: { bytes } }));
                  setGifNote("");
                });
              }}
            />
          </div>
          {gifNote ? <p>{gifNote}</p> : null}
        </div>
      ) : null}
      {tagChoices(draft).length ? (
        <div className="air-tag-pick" role="listbox" aria-label="Tag a person">
          {tagChoices(draft).map((name) => (
            <button key={name} type="button" role="option" onClick={() => onDraft(insertMention(draft, name))}>@{name}</button>
          ))}
        </div>
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!chat.ready) {
            window.dispatchEvent(new Event("orion-stream-connect"));
            return;
          }
          say(draft);
        }}
      >
        <input
          value={draft}
          maxLength={TEXT_LIMIT}
          placeholder={chat.ready ? "Message" : "Connect to chat"}
          aria-label="Stream message"
          disabled={chat.ready && !ready}
          onChange={(event) => onDraft(event.target.value.slice(0, TEXT_LIMIT))}
        />
        <button type="submit" disabled={chat.ready && (!ready || !draft.trim())}>{chat.ready ? "Send" : "Connect"}</button>
      </form>
    </section>
  );
}

function StudioMark() {
  return (
    <div className="air-logo" aria-hidden="true">
      <i className="air-logo-grid" />
      <span className="air-logo-ring" data-spin="a" />
      <span className="air-logo-ring" data-spin="b" />
      <span className="air-logo-ring" data-spin="c" />
      <span className="air-logo-core air-logo-planet">
        <OrionMark className="air-mark-logo" />
      </span>
    </div>
  );
}

function StationIcon({ logo, kind }: { logo: string; kind: "tv" | "radio" }) {
  const [failed, setFailed] = useState(false);
  const Icon = kind === "radio" ? Radio : Tv;
  if (!logo || failed) {
    return (
      <span className="air-mark" aria-hidden="true">
        <Icon size={22} strokeWidth={1.75} />
      </span>
    );
  }
  return <img src={logo} alt="" onError={() => setFailed(true)} />;
}

function readSaved(key: string): Saved[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === "string" && typeof item.title === "string");
  } catch {
    return [];
  }
}

export default function Broadcast({
  kinds = ["tv", "radio", "camera"],
  liveId = "",
  playToken = 0,
  livePlay = null,
  rooms = { public: false, private: false },
  liveChat = { lines: [], ready: false, held: false, gifs: {} },
  onTogether,
  floating = false,
  onFloat,
  onAir,
  onOpenStations,
}: {
  kinds?: FeedKind[];
  liveId?: string;
  playToken?: number;
  livePlay?: { stream: string; title: string; kind: "tv" | "radio"; group: string } | null;
  rooms?: { public: boolean; private: boolean };
  liveChat?: {
    lines: { id: string; name: string; text: string; self: boolean; at: number }[];
    ready: boolean;
    held: boolean;
    gifs: Record<string, string>;
  };
  onTogether?: (id: string, where: "public" | "private") => void;
  floating?: boolean;
  onFloat?: (on: boolean) => void;
  onAir?: (on: boolean) => void;
  onOpenStations?: () => void;
}) {
  const available = KINDS.filter((item) => kinds.includes(item.id));
  const [kind, setKind] = useState<FeedKind>(available[0]?.id ?? "tv");
  const [id, setId] = useState(liveId || "dw");
  const [defaultTv, setDefaultTv] = useState<Saved | null>(null);
  const [stamp, setStamp] = useState(0);
  const [phase, setPhase] = useState<"idle" | "opening" | "live" | "paused" | "error">("idle");
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [behind, setBehind] = useState(false);
  const [shared, setShared] = useState<"" | "public" | "private">("");
  const [guide, setGuide] = useState<Guide | null>(null);
  const [catalogSource, setCatalogSource] = useState<"free" | "org" | "archive" | "commons">("org");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [groupTotal, setGroupTotal] = useState(0);
  const [matchTotal, setMatchTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [catalogNote, setCatalogNote] = useState("");
  const [lane, setLane] = useState<Lane>("all");
  const [sidebar, setSidebar] = useState(true);
  const [sideWidth, setSideWidth] = useState(320);
  const [chatOn, setChatOn] = useState(true);
  const [theatre, setTheatre] = useState(false);
  const [controlsOn, setControlsOn] = useState(false);
  const [favs, setFavs] = useState<Saved[]>(() => readSaved(FAV_KEY));
  const [recent, setRecent] = useState<Saved[]>(() => readSaved(RECENT_KEY));
  const [before, setBefore] = useState<Saved | null>(null);
  const [volume, setVolume] = useState(readVolume);
  const [muted, setMuted] = useState(() => readVolume() === 0);
  const [subsOn, setSubsOn] = useState(false);
  const [subLang, setSubLang] = useState("orig");
  const [caption, setCaption] = useState("");
  const [captionNote, setCaptionNote] = useState("");
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const heard = useRef(readVolume() > 0 ? readVolume() : 0.8);
  const [full, setFull] = useState(false);
  const [pipAt, setPipAt] = useState<{ x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState(0);
  const [chatDraft, setChatDraft] = useState("");
  const shell = useRef<HTMLDivElement>(null);
  const controlsTimer = useRef(0);
  const screenRef = useRef<HTMLElement>(null);
  const chatLog = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const hlsRef = useRef<{ destroy: () => void; startLoad: (startPosition?: number) => void; readonly liveSyncPosition: number | null } | null>(null);
  const wantPlay = useRef(false);
  const subsOnRef = useRef(false);
  const subLangRef = useRef("orig");
  const speechHintRef = useRef("");
  const mutedRef = useRef(muted);
  subsOnRef.current = subsOn;
  subLangRef.current = subLang;
  mutedRef.current = muted;
  const sharedTimer = useRef(0);
  const feed = useMemo(() => {
    if (guide) return { ...guide, still: undefined as string | undefined };
    return BROADCASTS.find((item) => item.id === id) ?? {
      id: "",
      kind: "tv" as const,
      title: "Choose a channel",
      detail: "Pick a default TV channel",
      stream: undefined,
      credit: "Live Streams",
      still: undefined as string | undefined,
    };
  }, [guide, id]);
  speechHintRef.current = stationSpeech(`${feed.credit} ${feed.title} ${feed.detail || ""}`);
  const choices = BROADCASTS.filter((item) => item.kind === kind && kinds.includes(item.kind));

  useEffect(() => {
    const saved = window.localStorage.getItem(CHAT_KEY);
    if (saved === "on" || saved === "off") {
      setChatOn(saved === "on");
      return;
    }
    setChatOn(!shellPhone());
  }, []);

  const kindKey = kinds.join(",");
  useEffect(() => {
    if (!liveId) return;
    const station = stationById(liveId);
    if (station && kindKey.split(",").includes(station.kind)) {
      setGuide(null);
      setKind(station.kind);
      setId(station.id);
      wantPlay.current = playToken > 0;
      return;
    }
    if (livePlay?.stream?.startsWith("https://") && (livePlay.kind === "tv" || livePlay.kind === "radio")) {
      setGuide({
        id: liveId,
        kind: livePlay.kind,
        title: livePlay.title || "Channel",
        detail: livePlay.group || "Public stream",
        stream: livePlay.stream,
        credit: livePlay.group || "Public list",
      });
      setKind(livePlay.kind);
      wantPlay.current = playToken > 0;
    }
  }, [liveId, playToken, kindKey, livePlay]);

  useEffect(() => {
    if (kind !== "camera") return;
    const timer = window.setInterval(() => setStamp(Date.now()), 20000);
    return () => window.clearInterval(timer);
  }, [kind, id]);

  useEffect(() => () => {
    window.clearTimeout(sharedTimer.current);
  }, []);

  useEffect(() => {
    setFavs(readSaved(FAV_KEY));
    setRecent(readSaved(RECENT_KEY));
    setDefaultTv(readDefaultTv());
  }, []);

  useEffect(() => {
    const onFull = () => setFull(fullscreenNode() === screenRef.current || document.documentElement.dataset.wide === "on");
    document.addEventListener("fullscreenchange", onFull);
    document.addEventListener("webkitfullscreenchange", onFull);
    const page = window as Window & { smoothOrionWide?: (on: boolean) => void };
    page.smoothOrionWide = (on) => {
      if (!on) document.documentElement.dataset.wide = "off";
      setFull(on);
    };
    return () => {
      document.removeEventListener("fullscreenchange", onFull);
      document.removeEventListener("webkitfullscreenchange", onFull);
      delete page.smoothOrionWide;
    };
  }, []);

  useEffect(() => {
    if (floating) setTheatre(false);
  }, [floating]);

  useEffect(() => {
    if (!floating) return;
    setPipAt((current) => {
      if (current) return current;
      const width = Math.min(320, window.innerWidth - 32);
      const height = width * 9 / 16;
      return { x: Math.max(0, window.innerWidth - width - 16), y: Math.max(0, window.innerHeight - height - 16) };
    });
    const clamp = () => {
      const node = screenRef.current;
      const width = node?.offsetWidth ?? 320;
      const height = node?.offsetHeight ?? 180;
      setPipAt((current) => current && {
        x: Math.min(Math.max(0, window.innerWidth - width), Math.max(0, current.x)),
        y: Math.min(Math.max(0, window.innerHeight - height), Math.max(0, current.y)),
      });
    };
    window.addEventListener("resize", clamp);
    return () => window.removeEventListener("resize", clamp);
  }, [floating]);

  function onPipPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!floating || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    const node = screenRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const originX = pipAt?.x ?? rect.left;
    const originY = pipAt?.y ?? rect.top;
    const startX = event.clientX;
    const startY = event.clientY;
    node.setPointerCapture(event.pointerId);
    const move = (ev: PointerEvent) => {
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      setPipAt({
        x: Math.min(Math.max(0, window.innerWidth - width), Math.max(0, originX + ev.clientX - startX)),
        y: Math.min(Math.max(0, window.innerHeight - height), Math.max(0, originY + ev.clientY - startY)),
      });
    };
    const up = () => {
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", up);
    };
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", up);
  }

  useEffect(() => {
    if (!theatre) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) setTheatre(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theatre]);

  useEffect(() => {
    if (kind === "camera") {
      setSections([]);
      setGroups([]);
      setCatalogNote("");
      return;
    }
    if (!onTogether || (kind !== "tv" && kind !== "radio")) return;
    const src = kind === "radio" ? "radio" : catalogSource;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ source: src, q: query, group, offset: String(offset), limit: "48" });
      fetch(`/api/stations?${params}`)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error("list"))))
        .then((body: { groups?: string[]; genres?: string[]; groupTotal?: number; total?: number; sections?: Section[] }) => {
          if (cancelled) return;
          setGroups(Array.isArray(body.groups) ? body.groups : []);
          setGenres(Array.isArray(body.genres) ? body.genres : []);
          setGroupTotal(Number(body.groupTotal) || 0);
          setMatchTotal(Number(body.total) || 0);
          const next = Array.isArray(body.sections) ? body.sections : [];
          setSections((current) => {
            if (offset === 0) return next;
            if (next[0] && current[0] && current[0].name === next[0].name && (group || next[0].name === "Results")) {
              return [{ ...current[0], channels: [...current[0].channels, ...next[0].channels], total: next[0].total }];
            }
            return [...current, ...next];
          });
          setCatalogNote("");
        })
        .catch(() => {
          if (cancelled) return;
          if (offset === 0) setSections([]);
          setCatalogNote("The public list did not load.");
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [onTogether, kind, catalogSource, query, group, offset]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  useEffect(() => {
    const node = feed.kind === "tv" ? video.current : feed.kind === "radio" ? audio.current : null;
    if (!node) return;
    const opening = () => {
      if (!node.paused && node.readyState >= 3) return;
      setPhase((current) => (current === "live" || current === "paused" || current === "error" ? current : "opening"));
    };
    const live = () => setPhase("live");
    const paused = () => {
      if (wantPlay.current) return;
      setPhase((current) => (current === "error" ? current : "paused"));
    };
    const failed = () => {
      if (wantPlay.current) setPhase("error");
    };
    const tick = () => {
      if (!node.paused && node.readyState >= 3) setPhase((current) => (current === "opening" ? "live" : current));
      const edge = liveEdge(node);
      const next = edge != null && Number.isFinite(node.currentTime) && edge - node.currentTime > 3;
      setBehind((current) => (current === next ? current : next));
    };
    node.addEventListener("waiting", opening);
    node.addEventListener("playing", live);
    node.addEventListener("pause", paused);
    node.addEventListener("error", failed);
    node.addEventListener("timeupdate", tick);
    node.volume = volume === 0 ? heard.current : volume;
    node.muted = muted || volume === 0;
    return () => {
      node.removeEventListener("waiting", opening);
      node.removeEventListener("playing", live);
      node.removeEventListener("pause", paused);
      node.removeEventListener("error", failed);
      node.removeEventListener("timeupdate", tick);
    };
  }, [feed, muted, volume]);

  useEffect(() => {
    const node = video.current;
    if (!node || feed.kind !== "tv" || !feed.stream) return;
    const stream = feed.stream;
    let player: { destroy: () => void } | null = null;
    let cancelled = false;
    hlsRef.current = null;
    const start = () => {
      if (!wantPlay.current) return;
      setPhase("opening");
      void node.play().catch(() => setPhase("error"));
    };
    node.pause();
    const livePlaylist = /\.m3u8(\?|$)/i.test(stream) || /mpegurl/i.test(stream);
    if (!livePlaylist) {
      node.src = stream;
      node.onloadedmetadata = start;
      return () => {
        cancelled = true;
        node.onloadedmetadata = null;
        node.removeAttribute("src");
        node.load();
      };
    }
    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled || !node) return;
      if (Hls.isSupported()) {
        const onPhone = shellPhone();
        const next = new Hls(onPhone
          ? { enableWorker: false, capLevelToPlayerSize: true, maxBufferLength: 20, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 3, renderTextTracksNatively: false, enableWebVTT: false, enableIMSC1: false, enableCEA708Captions: false }
          : { enableWorker: true, manifestLoadingMaxRetry: 0, levelLoadingMaxRetry: 0, renderTextTracksNatively: false, enableWebVTT: false, enableIMSC1: false, enableCEA708Captions: false });
        next.loadSource(stream);
        next.attachMedia(node);
        next.on(Hls.Events.MANIFEST_PARSED, start);
        next.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) setPhase("error");
        });
        player = next;
        hlsRef.current = next;
        return;
      }
      if (node.canPlayType("application/vnd.apple.mpegurl")) {
        node.src = stream;
        node.onloadedmetadata = start;
      }
    });
    return () => {
      cancelled = true;
      if (hlsRef.current === player) hlsRef.current = null;
      player?.destroy();
      node.onloadedmetadata = null;
      node.removeAttribute("src");
      node.load();
    };
  }, [feed]);

  useEffect(() => {
    const pauseHidden = () => {
      const node = feed.kind === "tv" ? video.current : feed.kind === "radio" ? audio.current : null;
      if (!node) return;
      if (document.hidden) {
        node.pause();
        return;
      }
      if (wantPlay.current) void node.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", pauseHidden);
    return () => document.removeEventListener("visibilitychange", pauseHidden);
  }, [feed]);

  useEffect(() => {
    if (feed.kind !== "radio" || !wantPlay.current || !feed.stream) return;
    const node = audio.current;
    if (!node) return;
    if (node.src !== feed.stream) node.src = feed.stream;
    setPhase("opening");
    void node.play().catch(() => setPhase("error"));
  }, [feed]);

  useEffect(() => {
    const saved = window.localStorage.getItem(SUB_KEY);
    const lang = window.localStorage.getItem(SUB_LANG_KEY) || "orig";
    if (saved === "on") setSubsOn(true);
    if (lang === "orig" || CAPTION_LANGS.some(([id]) => id === lang)) setSubLang(lang);
  }, []);

  useEffect(() => {
    setCaption("");
    setCaptionNote("");
    setLoadProgress(null);
  }, [feed.id]);

  useEffect(() => {
    if (!subsOn || (feed.kind !== "tv" && feed.kind !== "radio")) return;
    const node = feed.kind === "tv" ? video.current : audio.current;
    if (!node) {
      setCaptionNote("Subtitles cannot hear this stream.");
      return;
    }
    const hideEmbedded = () => {
      const tracks = node.textTracks;
      for (let index = 0; index < tracks.length; index += 1) tracks[index].mode = "disabled";
    };
    hideEmbedded();
    node.textTracks.addEventListener("addtrack", hideEmbedded);
    const controller = new LiveTranslationController(node, () => subLangRef.current, (status) => {
      setLoadProgress(status.progress);
      setCaptionNote(status.note);
      if (status.caption === "clear") setCaption("");
      else if (status.line) setCaption(status.line);
    }, () => {
      if (mutedRef.current) return "muted";
      if (document.hidden || node.paused || node.readyState < 2) return "wait";
      return "";
    }, () => speechHintRef.current);
    void controller.start();
    return () => {
      node.textTracks.removeEventListener("addtrack", hideEmbedded);
      controller.stop();
    };
  }, [subsOn, feed.kind, feed.id, feed.stream]);

  function openStation(nextId: string) {
    const station = BROADCASTS.find((item) => item.id === nextId);
    if (!station) return;
    setGuide(null);
    setKind(station.kind);
    setId(station.id);
    if (station.kind === "camera") {
      wantPlay.current = false;
      setPhase("idle");
      return;
    }
    const node = station.kind === "radio" ? audio.current : video.current;
    if (station.id === id && node) {
      if (!node.paused) {
        setPhase("live");
        return;
      }
      setPhase("paused");
      return;
    }
    wantPlay.current = true;
    setPhase("opening");
    setBehind(false);
    if (station.kind === "radio" && station.stream && node && id === station.id) {
      if (node.src !== station.stream) node.src = station.stream;
      void node.play().catch(() => setPhase("error"));
    }
    if (station.kind === "tv" && node && id === station.id) {
      void node.play().catch(() => setPhase("error"));
    }
  }

  function mediaNode() {
    if (feed.kind === "tv") return video.current;
    if (feed.kind === "radio") return audio.current;
    return null;
  }

  function liveEdge(node: HTMLMediaElement) {
    const sync = hlsRef.current?.liveSyncPosition;
    if (typeof sync === "number" && Number.isFinite(sync)) return sync;
    try {
      if (node.seekable.length > 0) {
        const end = node.seekable.end(node.seekable.length - 1);
        if (Number.isFinite(end)) return end;
      }
    } catch {
      return null;
    }
    return null;
  }

  function playFrom(where: "here" | "live") {
    if (feed.kind !== "tv" && feed.kind !== "radio") return;
    const node = mediaNode();
    if (!node) {
      openStation(feed.id);
      return;
    }
    const already = !node.paused && node.readyState >= 2;
    wantPlay.current = true;
    if (!already) setPhase("opening");
    if (where === "live") {
      const edge = liveEdge(node);
      const late = edge != null && Number.isFinite(node.currentTime) && edge - node.currentTime > 1;
      if (late && edge != null) {
        try {
          node.currentTime = edge;
        } catch {
          hlsRef.current?.startLoad(-1);
        }
      }
      if (hlsRef.current && (late || edge == null)) hlsRef.current.startLoad(-1);
      else if (!hlsRef.current && !late && feed.stream) {
        node.src = feed.stream;
        node.load();
      }
      setBehind(false);
      if (already) setPhase("live");
    } else if (feed.kind === "radio" && feed.stream && node.src !== feed.stream) {
      node.src = feed.stream;
    }
    void node.play().catch(() => setPhase("error"));
  }

  function togglePlayback() {
    const node = mediaNode();
    if (!node || node.paused) {
      playFrom("here");
      return;
    }
    wantPlay.current = false;
    node.pause();
  }

  function moveStation(step: number) {
    const index = choices.findIndex((item) => item.id === feed.id);
    const next = choices[(index + step + choices.length) % choices.length];
    if (next) openStation(next.id);
  }

  async function openCatalog(card: Card, play = true) {
    if (card.id === feed.id) {
      const node = mediaNode();
      if (node && !node.paused) {
        setPhase("live");
        return;
      }
      if (node?.paused) {
        setPhase("paused");
        return;
      }
    }
    setCatalogNote("");
    setBehind(false);
    wantPlay.current = play;
    setPhase(play ? "opening" : "idle");
    const response = await fetch(`/api/stations?id=${encodeURIComponent(card.id)}`);
    const body = response.ok ? await response.json().catch(() => null) : null;
    if (!body?.stream?.startsWith("https://")) {
      setPhase("error");
      setCatalogNote("That channel is not in the public list.");
      return;
    }
    const nextKind = body.kind === "radio" ? "radio" : "tv";
    setKind(nextKind);
    setGuide({
      id: body.id,
      kind: nextKind,
      title: body.title || card.title,
      detail: card.group || "Public stream",
      stream: body.stream,
      credit: card.group || "Public list",
    });
    wantPlay.current = play;
    if (play) setPhase("opening");
  }

  function saveDefault(row: Saved) {
    if (row.kind !== "tv" || blockedDefault(row.id, row.title)) return;
    window.localStorage.setItem(DEFAULT_TV_KEY, JSON.stringify(row));
    setDefaultTv(row);
  }

  const openQuietRef = useRef<(card: Card) => void>(() => {});
  openQuietRef.current = (card) => { void openCatalog(card, false); };
  useEffect(() => {
    if (liveId) return;
    let cancelled = false;
    const plays = async (id: string) => {
      const response = await fetch(`/api/stations?id=${encodeURIComponent(id)}&check=1`);
      const body = response.ok ? await response.json().catch(() => null) : null;
      return Boolean(body?.playable && typeof body.stream === "string" && body.stream.startsWith("https://"));
    };
    void (async () => {
      const saved = readDefaultTv();
      if (!saved || saved.id === "dw") return;
      if (await plays(saved.id) && !cancelled) openQuietRef.current(saved);
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [liveId]);

  function asSaved(row: { id: string; title: string; group?: string; country?: string; logo?: string; kind?: "tv" | "radio" }): Saved {
    return {
      id: row.id,
      title: row.title,
      group: row.group || "",
      country: row.country || "",
      logo: row.logo || "",
      kind: row.kind === "radio" ? "radio" : "tv",
    };
  }

  function toggleFav(row: Saved, event?: { stopPropagation: () => void }) {
    event?.stopPropagation();
    setFavs((current) => {
      const next = current.some((item) => item.id === row.id) ? current.filter((item) => item.id !== row.id) : [row, ...current];
      window.localStorage.setItem(FAV_KEY, JSON.stringify(next));
      return next;
    });
  }

  function choose(row: Saved) {
    if (row.id !== feed.id) {
      setBefore(asSaved({ id: feed.id, title: feed.title, group: feed.credit, kind: feed.kind === "radio" ? "radio" : "tv" }));
    }
    setRecent((current) => {
      const next = [row, ...current.filter((item) => item.id !== row.id)].slice(0, 12);
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
    if (BROADCASTS.some((item) => item.id === row.id)) openStation(row.id);
    else void openCatalog(row);
  }

  function goBack() {
    if (!before) return;
    const prior = before;
    setBefore(asSaved({ id: feed.id, title: feed.title, group: feed.credit, kind: feed.kind === "radio" ? "radio" : "tv" }));
    if (BROADCASTS.some((item) => item.id === prior.id)) openStation(prior.id);
    else void openCatalog(prior);
  }

  function toggleSubs() {
    setSubsOn((open) => {
      const next = !open;
      window.localStorage.setItem(SUB_KEY, next ? "on" : "off");
      if (!next) {
        setCaption("");
        setCaptionNote("");
        setLoadProgress(null);
      }
      return next;
    });
  }

  function chooseSubLang(lang: string) {
    const next = lang === "orig" || CAPTION_LANGS.some(([id]) => id === lang) ? lang : "orig";
    subLangRef.current = next;
    setSubLang(next);
    setCaption("");
    window.localStorage.setItem(SUB_LANG_KEY, next);
  }

  function applyLevel(level: number) {
    const next = Math.min(1, Math.max(0, level));
    if (next > 0) heard.current = next;
    setVolume(next);
    setMuted(next === 0);
    const node = feed.kind === "radio" ? audio.current : video.current;
    if (node) {
      node.volume = next === 0 ? heard.current : next;
      node.muted = next === 0;
    }
    window.localStorage.setItem(VOLUME_KEY, String(next));
  }

  function toggleMute() {
    applyLevel(muted || volume === 0 ? heard.current || 0.8 : 0);
  }

  function revealControls(hideAfter: number) {
    setControlsOn(true);
    window.clearTimeout(controlsTimer.current);
    if (hideAfter <= 0) return;
    controlsTimer.current = window.setTimeout(() => setControlsOn(false), hideAfter);
  }

  useEffect(() => () => window.clearTimeout(controlsTimer.current), []);

  useEffect(() => {
    if (phase !== "live") return;
    revealControls(700);
  }, [phase, feed.id]);

  function toggleTheatre() {
    setTheatre((on) => {
      if (!on && floating) onFloat?.(false);
      return !on;
    });
  }

  function phoneWide(on: boolean) {
    const host = (window as Window & { SmoothOrion?: { setWide?: (wide: boolean) => void } }).SmoothOrion;
    if (shellPhone() && host && typeof host.setWide === "function") host.setWide(on);
    const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void>; unlock?: () => void };
    if (!on) {
      try { orientation.unlock?.(); } catch { /* the browser keeps its own orientation */ }
    }
  }

  function toggleFull() {
    const node = screenRef.current;
    if (!node) return;
    const phone = shellPhone();
    const wide = phone ? document.documentElement.dataset.wide === "on" : fullscreenNode() === node;
    if (wide) {
      document.documentElement.dataset.wide = "off";
      setFull(false);
      phoneWide(false);
      if (fullscreenNode()) void document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (floating) onFloat?.(false);
    revealControls(3200);
    if (phone) {
      document.documentElement.dataset.wide = "on";
      setFull(true);
      phoneWide(true);
      return;
    }
    const screenNode = node as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    const request = screenNode.requestFullscreen?.bind(screenNode) || screenNode.webkitRequestFullscreen?.bind(screenNode);
    if (!request) return;
    void Promise.resolve(request()).catch(() => setFull(false));
  }

  function markShared(where: "public" | "private") {
    onTogether?.(feed.id, where);
    setShared(where);
    window.clearTimeout(sharedTimer.current);
    sharedTimer.current = window.setTimeout(() => setShared(""), 1600);
  }

  const phaseLabel = phase === "live" ? "Playing" : phase === "opening" ? "Opening" : phase === "paused" ? "Paused" : phase === "error" ? "This stream did not open" : "Ready";

  const cinematic = Boolean(onTogether);
  const onAirRef = useRef(onAir);
  onAirRef.current = onAir;
  useEffect(() => {
    onAirRef.current?.(feed.kind === "tv" && (phase === "live" || phase === "paused" || phase === "opening"));
  }, [feed.kind, phase]);
  useEffect(() => {
    if (!cinematic || !isStationRef(feed.id)) return;
    window.dispatchEvent(new CustomEvent("orion-stream-watch", { detail: { id: feed.id } }));
  }, [cinematic, feed.id]);
  useEffect(() => {
    setSideWidth(readPane("smooth-orion-station-side", 240, 480, 320));
  }, []);
  const canShare = cinematic && (feed.kind === "tv" || feed.kind === "radio" || feed.kind === "camera");
  const playing = phase === "live";
  const shownCards = sections.flatMap((section) => section.channels);
  const activeSection = group ? sections.find((section) => section.name === group) ?? null : null;

  function onListKey(event: KeyboardEvent) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      moveStation(1);
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      moveStation(-1);
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      togglePlayback();
    }
  }

  const list = (
    <div className="air-list" role="listbox" aria-label="Live Streams" tabIndex={0} onKeyDownCapture={onListKey}>
      {choices.map((item) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={item.id === feed.id}
          data-active={item.id === feed.id}
          data-playing={item.id === feed.id && playing}
          style={{ "--wash": WASH[item.id] ?? "linear-gradient(145deg, #1a3344, #071018)" } as CSSProperties}
          onClick={() => openStation(item.id)}
        >
          <strong>{item.title}</strong>
          <span>{item.id === feed.id && item.kind !== "camera" ? phaseLabel : item.detail}</span>
        </button>
      ))}
    </div>
  );

  const player = (
    <>
      {feed.kind === "tv" ? <video ref={video} controls={!cinematic} playsInline disablePictureInPicture={!onFloat} /> : null}
      {feed.kind === "radio" && feed.stream ? <audio ref={audio} controls src={feed.stream} preload="none" /> : null}
      {feed.kind === "camera" && feed.still ? <img src={stamp ? `${feed.still}?t=${stamp}` : feed.still} alt={feed.title} /> : null}
      {subsOn && (feed.kind === "tv" || feed.kind === "radio") ? (
        <p className={feed.kind === "tv" ? "air-subs" : "air-subs air-subs-radio"} role="status" aria-live="polite">
          {caption ? (
            <span className="air-sub-line">{caption}</span>
          ) : loadProgress != null ? (
            <span className="air-sub-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={loadProgress}>
              <i style={{ width: `${loadProgress}%` }} />
            </span>
          ) : (
            <em>{captionNote || (phase === "live" ? "Listening…" : "Play the stream to start subtitles.")}</em>
          )}
        </p>
      ) : null}
    </>
  );

  const share = canShare ? (
    <div className="air-share" role="group" aria-label="Share to">
      {rooms.public || rooms.private ? (
        <>
          <button type="button" className="ghost icon" disabled={!rooms.public} aria-label={shared === "public" ? "Shared to global chat" : "Share to global chat"} onClick={() => markShared("public")}>
            {shared === "public" ? <Check size={18} strokeWidth={1.75} /> : <Globe size={18} strokeWidth={1.75} />}
          </button>
          <button type="button" className="ghost icon" disabled={!rooms.private} aria-label={shared === "private" ? "Shared to the private room" : "Share to the private room"} onClick={() => markShared("private")}>
            {shared === "private" ? <Check size={18} strokeWidth={1.75} /> : <Lock size={18} strokeWidth={1.75} />}
          </button>
        </>
      ) : (
        <button type="button" className="ghost icon" aria-label="Connect in Chat to share" onClick={() => onTogether?.(feed.id, "public")}>
          <Share2 size={18} strokeWidth={1.75} />
        </button>
      )}
    </div>
  ) : null;

  if (!cinematic) {
    return (
      <div className="air">
        <div className="air-kinds">
          {available.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ghost"
              data-active={kind === item.id}
              onClick={() => {
                const first = BROADCASTS.find((entry) => entry.kind === item.id);
                if (first) openStation(first.id);
                else setKind(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        {list}
        <div className="air-play">
          {player}
          {feed.kind === "tv" || feed.kind === "radio" ? (
            <div className="air-sub-row">
              <button type="button" className="ghost" aria-pressed={subsOn} onClick={toggleSubs}>Subtitles</button>
              {subsOn ? (
                <>
                  <select className="air-sub-lang" aria-label="Subtitle language" value={subLang} onChange={(event) => chooseSubLang(event.target.value)}>
                    <option value="orig">Original</option>
                    {CAPTION_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <p className="note">{feed.credit}</p>
      </div>
    );
  }

  const studioRows: Saved[] = choices.map((item) => asSaved({
    id: item.id,
    title: item.title,
    group: item.detail,
    kind: item.kind === "radio" ? "radio" : "tv",
  }));
  const catalogRows: Saved[] = shownCards.map((card) => asSaved({ ...card, kind: kind === "radio" ? "radio" : "tv" }));
  const library = lane === "fav" ? favs : lane === "recent" ? recent : [];
  const rows = lane === "all"
    ? ((group || query) ? catalogRows : (catalogRows.length ? catalogRows : studioRows.filter((item) => !blockedDefault(item.id, item.title))))
    : library.filter((item) => !query || `${item.title} ${item.group} ${item.country}`.toLowerCase().includes(query.toLowerCase()));
  const topicNames = genres.length ? genres : ["Anime", "K-drama", "News", "Sports", "Movies", "Entertainment"].filter((name) => genres.some((item) => item.toLowerCase() === name.toLowerCase()));

  function onGuideKey(event: KeyboardEvent) {
    if (!rows.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((current) => Math.min(rows.length - 1, current + 1));
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((current) => Math.max(0, current - 1));
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[Math.min(cursor, rows.length - 1)];
      if (row) choose(row);
    }
  }

  function resizeStations(event: ReactPointerEvent<HTMLDivElement>) {
    dragPane(event, sideWidth, 240, 480, "grow-left", (next) => {
      setSideWidth(next);
      keepPane("smooth-orion-station-side", next);
    });
  }

  return (
    <div className="air air-cinematic" data-sidebar={sidebar ? "open" : "closed"} data-chat={chatOn ? "on" : "off"} data-theatre={theatre ? "on" : "off"} ref={shell} style={{ "--station-chat": `${sideWidth}px` } as CSSProperties}>
      {chatOn ? (
        <div className="pane-resize station-chat-resize" style={{ right: sideWidth }} role="separator" aria-orientation="vertical" aria-label="Resize live chat" aria-valuemin={240} aria-valuemax={480} aria-valuenow={sideWidth} tabIndex={0} onPointerDown={resizeStations} onKeyDown={(event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; event.preventDefault(); const next = Math.min(480, Math.max(240, sideWidth + (event.key === "ArrowLeft" ? 24 : -24))); setSideWidth(next); keepPane("smooth-orion-station-side", next); }} />
      ) : null}
      <div className="air-feature">
        <div className="air-stage-fit">
          <article
            ref={screenRef}
            className="air-screen"
            data-controls={controlsOn ? "on" : "off"}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") revealControls(0); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") revealControls(700); }}
            style={{
              "--wash": WASH[feed.id] ?? "linear-gradient(145deg, #1a3344, #071018)",
              ...(floating && pipAt ? { left: pipAt.x, top: pipAt.y, right: "auto", bottom: "auto" } : {}),
            } as CSSProperties}
            onPointerDown={(event) => { revealControls(event.pointerType === "mouse" ? 0 : 2600); onPipPointerDown(event); }}
          >
            {(!online || phase === "idle" || phase === "error") && feed.kind !== "camera" ? <StudioMark /> : null}
            {feed.kind === "radio" ? (
              <div className="air-bars" data-live={playing ? "true" : "false"} aria-hidden="true">
                <i /><i /><i /><i /><i />
              </div>
            ) : null}
            {player}
            {feed.kind === "tv" || feed.kind === "radio" ? (
              <span className="air-live-badge" data-phase={phase} role="status" aria-label={phaseLabel}>
                <i className="air-live" data-phase={phase} />
              </span>
            ) : null}
            <button type="button" className="air-exit-wide" aria-label="Exit full screen" onPointerDown={(event) => event.stopPropagation()} onClick={toggleFull}>
              <Minimize2 size={16} strokeWidth={1.75} />
            </button>
            {floating ? null : (
              <div className="air-overlay air-hero-actions" onPointerDown={(event) => event.stopPropagation()}>
                <div className="air-hero-scroll">
                <button type="button" className="ghost icon" aria-label="Previous channel" disabled={!before} onClick={goBack}>
                  <ChevronLeft size={18} strokeWidth={1.75} />
                </button>
                {feed.kind === "tv" || feed.kind === "radio" ? (
                  phase === "paused" ? (
                    <button type="button" className="primary icon" aria-label="Resume" onClick={() => playFrom("here")}>
                      <Play size={18} strokeWidth={1.75} />
                    </button>
                  ) : (
                    <button type="button" className="primary icon" aria-label={playing ? "Pause" : "Play"} onClick={togglePlayback}>
                      {playing ? <Pause size={18} strokeWidth={1.75} /> : <Play size={18} strokeWidth={1.75} />}
                    </button>
                  )
                ) : null}
                {behind || phase === "paused" ? (
                  <button type="button" className="ghost icon" aria-label="Back to live" onClick={() => playFrom("live")}>
                    <CircleDot size={18} strokeWidth={1.75} />
                  </button>
                ) : null}
                {feed.kind === "tv" || feed.kind === "radio" ? (
                  <button type="button" className="ghost icon" aria-label={theatre ? "Exit theatre" : "Theatre"} aria-pressed={theatre} onClick={toggleTheatre}>
                    <RectangleHorizontal size={18} strokeWidth={1.75} />
                  </button>
                ) : null}
                {feed.kind === "tv" && feed.id && !blockedDefault(feed.id, feed.title) ? (
                  <button
                    type="button"
                    className="ghost icon"
                    aria-pressed={defaultTv?.id === feed.id}
                    aria-label={defaultTv?.id === feed.id ? "Default channel" : "Set as default"}
                    onClick={() => saveDefault(asSaved({ id: feed.id, title: feed.title, group: feed.credit, kind: "tv" }))}
                  >
                    <Pin size={18} strokeWidth={1.75} />
                  </button>
                ) : null}
                {feed.kind === "tv" || feed.kind === "radio" ? (
                  <button type="button" className="ghost icon" aria-pressed={subsOn} aria-label="Subtitles" title="Subtitles" onClick={toggleSubs}>
                    <Captions size={18} strokeWidth={1.75} />
                  </button>
                ) : null}
                {subsOn && (feed.kind === "tv" || feed.kind === "radio") ? (
                  <select className="air-sub-lang" aria-label="Subtitle language" value={subLang} onChange={(event) => chooseSubLang(event.target.value)}>
                    <option value="orig">Original</option>
                    {CAPTION_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                ) : null}
                <button type="button" className="ghost icon" aria-label={muted || volume === 0 ? "Unmute" : "Mute"} aria-pressed={muted || volume === 0} onClick={toggleMute}>
                  {muted || volume === 0 ? <VolumeX size={18} strokeWidth={1.75} /> : <Volume2 size={18} strokeWidth={1.75} />}
                </button>
                <label className="air-volume">
                  <span className="sr">Volume</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    aria-label="Volume"
                    onChange={(event) => applyLevel(Number(event.target.value))}
                  />
                </label>
                {onFloat && feed.kind === "tv" && phase !== "idle" && phase !== "error" ? (
                  <button type="button" className="ghost icon" aria-label="Picture in picture" aria-pressed={floating} onClick={() => onFloat(!floating)}>
                    <PictureInPicture2 size={18} strokeWidth={1.75} />
                  </button>
                ) : null}
                <button type="button" className="ghost icon" aria-label={sidebar ? "Hide channels" : "Show channels"} aria-pressed={sidebar} onClick={() => setSidebar((open) => !open)}>
                  {sidebar ? <PanelRightClose size={18} strokeWidth={1.75} /> : <PanelRightOpen size={18} strokeWidth={1.75} />}
                </button>
                <button
                  type="button"
                  className="ghost icon"
                  aria-label={chatOn ? "Hide stream chat" : "Show stream chat"}
                  aria-pressed={chatOn}
                  onClick={() => setChatOn((open) => {
                    const next = !open;
                    window.localStorage.setItem(CHAT_KEY, next ? "on" : "off");
                    return next;
                  })}
                >
                  <MessageSquare size={18} strokeWidth={1.75} />
                </button>
                {share}
                <span className="air-phase" role="status" aria-label={phaseLabel} title={phaseLabel}>
                  {phase === "live" ? <Play size={18} strokeWidth={1.75} /> : phase === "opening" ? <LoaderCircle size={18} strokeWidth={1.75} /> : phase === "paused" ? <Pause size={18} strokeWidth={1.75} /> : phase === "error" ? <CircleAlert size={18} strokeWidth={1.75} /> : <Radio size={18} strokeWidth={1.75} />}
                </span>
                </div>
                <button type="button" className="ghost icon air-full" aria-pressed={full} aria-label={full ? "Exit full screen" : "Full screen"} onClick={toggleFull}>
                  {full ? <Minimize2 size={18} strokeWidth={1.75} /> : <Maximize2 size={18} strokeWidth={1.75} />}
                </button>
              </div>
            )}
            {floating && feed.kind === "tv" ? (
              <div className="air-pip">
                <strong>{feed.title}</strong>
                <div>
                  {phase === "paused" ? (
                    <button type="button" aria-label="Resume" onClick={() => playFrom("here")}><Play size={14} strokeWidth={1.75} /></button>
                  ) : (
                    <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={togglePlayback}>{playing ? <Pause size={14} strokeWidth={1.75} /> : <Play size={14} strokeWidth={1.75} />}</button>
                  )}
                  <button type="button" aria-label="Live Streams" onClick={() => onOpenStations?.()}><Tv size={14} strokeWidth={1.75} /></button>
                  <button type="button" aria-label="Close picture in picture" onClick={() => { wantPlay.current = false; video.current?.pause(); onFloat?.(false); }}>
                    <X size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ) : null}
          </article>
        </div>
        <div className="air-dock">
          <div className="air-dock-copy">
            <p className="eyebrow">Now playing · {feed.credit}</p>
            <h2>{feed.title}</h2>
          </div>
        </div>
        {cinematic ? (
          <LiveChat
            title={feed.title}
            draft={chatDraft}
            onDraft={setChatDraft}
            chat={liveChat}
            log={chatLog}
          />
        ) : null}
      </div>
      <aside className="air-side">
        <div className="air-side-tools">
        <div className="air-library">
          <button type="button" data-active={lane === "recent"} onClick={() => { setLane("recent"); setGroup(""); setOffset(0); }}>
            <Clock size={18} strokeWidth={1.75} />
            <strong>Recent</strong>
            <em>{recent.length}</em>
          </button>
          <button type="button" data-active={lane === "fav"} onClick={() => { setLane("fav"); setGroup(""); setOffset(0); }}>
            <Heart size={18} strokeWidth={1.75} />
            <strong>Favourites</strong>
            <em>{favs.length}</em>
          </button>
          {available.map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={lane === "all" && kind === item.id && !group}
              onClick={() => {
                setLane("all");
                setGroup("");
                setQuery("");
                setOffset(0);
                const first = BROADCASTS.find((entry) => entry.kind === item.id);
                if (first) openStation(first.id);
                else setKind(item.id);
              }}
            >
              {item.id === "radio" ? <Radio size={18} strokeWidth={1.75} /> : <Tv size={18} strokeWidth={1.75} />}
              <strong>{item.label}</strong>
            </button>
          ))}
        </div>
        <div className="air-side-head">
          <h3>Channels</h3>
          {defaultTv ? <span>Default · {defaultTv.title}</span> : null}
          <button type="button" className="ghost icon" aria-label="Hide channels" onClick={() => setSidebar(false)}>
            <PanelRightClose size={16} strokeWidth={1.75} />
          </button>
        </div>
        <div className="air-guide-tools">
          {available.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ghost"
              data-active={kind === item.id}
              onClick={() => {
                setLane("all");
                setGroup("");
                setQuery("");
                setOffset(0);
                const first = BROADCASTS.find((entry) => entry.kind === item.id);
                if (first) openStation(first.id);
                else setKind(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          {kind === "tv" ? (
            <>
              <button type="button" className="ghost" data-active={catalogSource === "free"} onClick={() => { setCatalogSource("free"); setLane("all"); setGroup(""); setOffset(0); }}>Free-TV</button>
              <button type="button" className="ghost" data-active={catalogSource === "org"} onClick={() => { setCatalogSource("org"); setLane("all"); setGroup(""); setOffset(0); }}>Countries</button>
              <button type="button" className="ghost" data-active={catalogSource === "archive"} onClick={() => { setCatalogSource("archive"); setLane("all"); setGroup(""); setOffset(0); }}>Archive</button>
              <button type="button" className="ghost" data-active={catalogSource === "commons"} onClick={() => { setCatalogSource("commons"); setLane("all"); setGroup(""); setOffset(0); }}>Commons</button>
            </>
          ) : null}
          {kind === "camera" ? null : <label className="air-filter">
            {catalogSource === "archive" || catalogSource === "commons" ? "Category" : "Country"}
            <select
              aria-label={catalogSource === "archive" || catalogSource === "commons" ? "Filter by category" : "Filter by country"}
              value={groups.includes(group) ? group : ""}
              onChange={(event) => { setLane("all"); setGroup(event.target.value); setOffset(0); }}
            >
              <option value="">{catalogSource === "archive" || catalogSource === "commons" ? "All categories" : "All countries"}</option>
              {groups.map((name) => (
                <option key={name} value={name}>{name.replace(/;/g, " · ")}</option>
              ))}
            </select>
          </label>}
          {group || query.trim() ? (
            <button type="button" className="ghost" onClick={() => { setGroup(""); setQuery(""); setOffset(0); }}>Clear</button>
          ) : null}
        </div>
        <input
          value={query}
          placeholder="Search channels"
          aria-label="Search channels"
          onChange={(event) => {
            setQuery(event.target.value);
            setOffset(0);
          }}
        />
        <div className="air-chips" role="tablist" aria-label="Channel categories">
          <button type="button" className="air-lane-skip" role="tab" data-active={lane === "all" && !group} onClick={() => { setLane("all"); setGroup(""); setQuery(""); setOffset(0); }}>All</button>
          <button type="button" className="air-lane-skip" role="tab" data-active={lane === "fav"} onClick={() => { setLane("fav"); setGroup(""); setOffset(0); }}>Favourites</button>
          <button type="button" className="air-lane-skip" role="tab" data-active={lane === "recent"} onClick={() => { setLane("recent"); setGroup(""); setOffset(0); }}>Recent</button>
          {topicNames.map((name) => (
            <button key={name} type="button" role="tab" data-active={lane === "all" && group === name} onClick={() => { setLane("all"); setGroup(name); setQuery(""); setOffset(0); }}>{name}</button>
          ))}
        </div>
        {query.trim() ? <p className="note">{matchTotal ? `${matchTotal} live streams` : "No live streams match"}{group ? ` in ${group}` : ""}</p> : null}
        {catalogNote ? <p className="note">{catalogNote}</p> : null}
        </div>
        <div className="air-side-scroll">
        {lane === "all" && !query.trim() && sections.length ? (
          <div className="air-rows">
            {sections.map((section) => (
              <section key={section.name} className="air-row">
                <h3>{section.name}</h3>
                <div className="air-posters">
                  {section.channels.map((card) => (
                    <button key={card.id} type="button" className="air-poster" data-playing={feed.id === card.id} onClick={() => choose(asSaved({ ...card, kind: kind === "radio" ? "radio" : "tv" }))}>
                      <span className="air-poster-art" aria-hidden="true">
                        <StationIcon logo={card.logo} kind={kind === "radio" ? "radio" : "tv"} />
                      </span>
                      <strong>{card.title}</strong>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : null}
        <div className="air-lineup-list" role="listbox" aria-label="Channels" tabIndex={0} onKeyDown={onGuideKey}>
          {rows.map((row, index) => (
            <div
              key={row.id}
              className="air-channel"
              role="option"
              aria-selected={index === cursor}
              data-active={index === cursor}
              data-playing={row.id === feed.id}
              onMouseEnter={() => setCursor(index)}
            >
              <button type="button" className="air-channel-main" onClick={() => choose(row)}>
                <StationIcon logo={row.logo} kind={row.kind} />
                <span>
                  <strong>{row.title}</strong>
                  <span>{row.id === feed.id ? phaseLabel : row.group && row.country && row.group !== row.country ? `${row.group} · ${row.country}` : row.group || row.country || "Live"}</span>
                </span>
              </button>
              <span className="air-row-meta">
                {row.id === feed.id ? <i className="air-live" data-phase={phase} /> : null}
                {row.kind === "tv" && !blockedDefault(row.id, row.title) ? (
                  <button
                    type="button"
                    aria-label={defaultTv?.id === row.id ? "Default channel" : "Set as default channel"}
                    aria-pressed={defaultTv?.id === row.id}
                    onClick={(event) => { event.stopPropagation(); saveDefault(row); }}
                  >
                    <Pin size={15} strokeWidth={1.75} />
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={favs.some((item) => item.id === row.id) ? "Remove favourite" : "Add favourite"}
                  aria-pressed={favs.some((item) => item.id === row.id)}
                  onClick={(event) => toggleFav(row, event)}
                >
                  <Star size={15} strokeWidth={1.75} fill={favs.some((item) => item.id === row.id) ? "currentColor" : "none"} />
                </button>
              </span>
            </div>
          ))}
          {lane === "all" && activeSection && activeSection.channels.length < activeSection.total ? (
            <button type="button" className="ghost" onClick={() => setOffset(activeSection.channels.length)}>Show more</button>
          ) : null}
          {lane === "all" && query.trim() && rows.length < matchTotal ? (
            <button type="button" className="ghost" onClick={() => setOffset(rows.length)}>More results</button>
          ) : null}
          {lane === "all" && !query.trim() && !group && sections.length < groupTotal ? (
            <button type="button" className="ghost" onClick={() => setOffset(sections.length)}>More countries</button>
          ) : null}
        </div>
        </div>
      </aside>
    </div>
  );
}