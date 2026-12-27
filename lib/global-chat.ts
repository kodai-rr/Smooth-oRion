import { stripTracking } from "./safe-link";

export const TOPICS = ["general", "broadcast", "technology", "gaming", "science", "development", "entertainment", "help", "community"] as const;

export type Topic = (typeof TOPICS)[number];

export const TOPIC_LABEL: Record<Topic, string> = {
  general: "General",
  broadcast: "Broadcast",
  technology: "Technology",
  gaming: "Gaming",
  science: "Science",
  development: "Development",
  entertainment: "Entertainment",
  help: "Help and Support",
  community: "Community",
};

export const PUBLIC_WARNING = "Messages sent to Global Chat are public and may be received, stored, copied or redistributed by other participants. Do not share passwords, private keys, financial information or other sensitive personal information.";

const TOPIC_SET = new Set<string>(TOPICS);
const ACK = "smooth-orion-global-ack";
const MUTE = "smooth-orion-global-mute";
const BLOCK = "smooth-orion-global-block";
const SAVE = "smooth-orion-global-saved";
const HIDE = "smooth-orion-global-hide";
const GONE = "smooth-orion-global-gone";
const BIN = "smooth-orion-global-bin";
const TOPIC_MAP = "smooth-orion-global-topic";
const FOLLOW = "smooth-orion-global-follow";
const REPORT = "smooth-orion-global-report";
const PRIVACY = "smooth-orion-global-privacy";
const DISCUSS = "smooth-orion-global-discussions";

export type StrangerMessages = "friends" | "followed" | "everyone" | "none";

export type GlobalPrivacy = {
  presence: boolean;
  strangers: StrangerMessages;
  requests: boolean;
  discover: boolean;
  filter: boolean;
};

export const DEFAULT_PRIVACY: GlobalPrivacy = {
  presence: true,
  strangers: "none",
  requests: true,
  discover: true,
  filter: true,
};

export type Discussion = {
  id: string;
  topic: Topic;
  title: string;
  body: string;
  at: number;
  pinned: boolean;
  nsfw: boolean;
  author: string;
  italic: boolean;
  font: "sans" | "serif" | "mono";
};

function authorOf(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 32) : "";
}

export type GlobalReport = {
  id: string;
  at: number;
  reason: string;
  note: string;
  messageId: string;
  sender: string;
  peerId: string;
  submitted: false;
};

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "");
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function topicOf(value: string): Topic {
  return chosenTopic(value) || "general";
}

/** A topic the writer actually selected. An unknown value stays blank. */
export function chosenTopic(value: string): Topic | "" {
  const id = value.trim().toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  const topic = id === "help-and-support" ? "help" : id;
  return TOPIC_SET.has(topic) ? (topic as Topic) : "";
}

export function globalAcknowledged() {
  return read<boolean>(ACK, false) === true;
}

export function acknowledgeGlobal() {
  write(ACK, true);
}

export function loadMutes(): Record<string, number> {
  const parsed = read<Record<string, number>>(MUTE, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

export function mutePeer(id: string, until: number) {
  const next = loadMutes();
  next[id] = until;
  write(MUTE, next);
  return next;
}

export function unmutePeer(id: string) {
  const next = loadMutes();
  delete next[id];
  write(MUTE, next);
  return next;
}

export function muteActive(until: number, now = Date.now()) {
  return until < 0 || until > now;
}

export function loadBlocks(): string[] {
  const parsed = read<string[]>(BLOCK, []);
  return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
}

export function blockPeerLocal(id: string) {
  const next = [...new Set([...loadBlocks(), id])];
  write(BLOCK, next);
  return next;
}

export function unblockPeerLocal(id: string) {
  const next = loadBlocks().filter((item) => item !== id);
  write(BLOCK, next);
  return next;
}

export function loadSaved(): string[] {
  const parsed = read<string[]>(SAVE, []);
  return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
}

export function toggleSaved(id: string) {
  const current = loadSaved();
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-200);
  write(SAVE, next);
  return next;
}

export function loadHidden(): string[] {
  const parsed = read<string[]>(HIDE, []);
  return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
}

export function hideMessage(id: string) {
  return hideMessages([id]);
}

export function hideMessages(ids: string[]) {
  const next = [...new Set([...loadHidden(), ...ids.filter((id) => typeof id === "string" && id)])].slice(-800);
  write(HIDE, next);
  return next;
}

export function unhideMessage(id: string) {
  if (loadGone().includes(id)) return loadHidden();
  const next = loadHidden().filter((item) => item !== id);
  write(HIDE, next);
  return next;
}

export function loadBin(): Record<string, string[]> {
  const parsed = read<Record<string, string[]>>(BIN, {});
  if (!parsed || typeof parsed !== "object") return {};
  const next: Record<string, string[]> = {};
  for (const [id, ids] of Object.entries(parsed)) {
    if (typeof id === "string" && Array.isArray(ids)) next[id] = ids.filter((item) => typeof item === "string");
  }
  return next;
}

export function archivePost(postId: string, threadIds: string[]) {
  const ids = [...new Set([postId, ...threadIds.filter((id) => typeof id === "string" && id)])];
  const bin = loadBin();
  bin[postId] = ids;
  write(BIN, bin);
  return hideMessages(ids);
}

export function restoreArchived(postId: string) {
  if (loadGone().includes(postId)) return loadHidden();
  const bin = loadBin();
  const ids = new Set(bin[postId] || [postId]);
  const hidden = loadHidden().filter((id) => !ids.has(id));
  write(HIDE, hidden);
  delete bin[postId];
  write(BIN, bin);
  return hidden;
}

export function dropArchived(postId: string) {
  const bin = loadBin();
  delete bin[postId];
  write(BIN, bin);
}

export function forgetDiscussion(postId: string) {
  const ids = new Set(loadBin()[postId] || [postId]);
  const next = loadDiscussions().filter((item) => !ids.has(item.id));
  write(DISCUSS, next);
  write(HIDE, loadHidden().filter((id) => !ids.has(id)));
  dropArchived(postId);
  return next;
}

export function loadGone(): string[] {
  const parsed = read<string[]>(GONE, []);
  return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
}

export function markGone(id: string) {
  const next = [...new Set([...loadGone(), id])].slice(-400);
  write(GONE, next);
  hideMessage(id);
  return next;
}

export function goneToken(text: string) {
  const match = text.trim().match(/^gone:([0-9a-f-]{8,80})$/i);
  return match ? match[1] : "";
}

export function loadTopics(): Record<string, Topic> {
  const parsed = read<Record<string, string>>(TOPIC_MAP, {});
  const next: Record<string, Topic> = {};
  if (!parsed || typeof parsed !== "object") return next;
  for (const [id, topic] of Object.entries(parsed)) next[id] = topicOf(topic);
  return next;
}

export function rememberTopic(id: string, topic: Topic) {
  const next = { ...loadTopics(), [id]: topicOf(topic) };
  const ids = Object.keys(next).slice(-400);
  const trimmed = Object.fromEntries(ids.map((key) => [key, next[key]]));
  write(TOPIC_MAP, trimmed);
  return trimmed;
}

const BOARD = "smooth-orion-global-board";

export type BoardPost = {
  id: string;
  name: string;
  text: string;
  at: number;
  topic: Topic;
  self?: boolean;
  reply?: string;
  replyName?: string;
  replyText?: string;
};

function asBoard(value: unknown): BoardPost[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const post = item as Partial<BoardPost>;
    const id = typeof post.id === "string" && /^[0-9a-f-]{8,80}$/i.test(post.id) ? post.id : "";
    const text = typeof post.text === "string" ? post.text.replace(/\s+/g, " ").trim().slice(0, 500) : "";
    const topic = chosenTopic(typeof post.topic === "string" ? post.topic : "");
    if (!id || !text || !topic) return [];
    return [{
      id,
      name: typeof post.name === "string" ? post.name.replace(/\s+/g, " ").trim().slice(0, 32) : "smon",
      text,
      at: typeof post.at === "number" && Number.isFinite(post.at) ? post.at : Date.now(),
      topic,
      self: post.self === true,
      reply: typeof post.reply === "string" && /^[0-9a-f-]{8,80}$/i.test(post.reply) ? post.reply : "",
      replyName: typeof post.replyName === "string" ? post.replyName.slice(0, 32) : "",
      replyText: typeof post.replyText === "string" ? post.replyText.slice(0, 120) : "",
    }];
  }).slice(-120);
}

export function loadBoard(): BoardPost[] {
  return asBoard(read<unknown>(BOARD, []));
}

export function saveBoard(posts: BoardPost[]) {
  const next = asBoard(posts);
  write(BOARD, next);
  return next;
}

export function mergeBoard(posts: BoardPost[]) {
  const byId = new Map(loadBoard().map((post) => [post.id, post]));
  for (const post of asBoard(posts)) {
    const prior = byId.get(post.id);
    byId.set(post.id, prior && prior.topic !== "general" && post.topic === "general" ? { ...post, topic: prior.topic } : post);
  }
  return saveBoard([...byId.values()].sort((left, right) => left.at - right.at));
}

export function packBoard(posts: BoardPost[]) {
  let next = asBoard(posts);
  let packed = JSON.stringify(next);
  while (packed.length > 24000 && next.length > 1) {
    next = next.slice(1);
    packed = JSON.stringify(next);
  }
  return packed;
}

export function unpackBoard(text: string) {
  try {
    return asBoard(JSON.parse(text) as unknown);
  } catch {
    return [];
  }
}

export function loadFollowed(): Topic[] {
  const parsed = read<string[]>(FOLLOW, []);
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.map((item) => topicOf(String(item))))];
}

export function toggleFollow(topic: Topic) {
  const current = loadFollowed();
  const next = current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic];
  write(FOLLOW, next);
  return next;
}

export function loadReports(): GlobalReport[] {
  const parsed = read<GlobalReport[]>(REPORT, []);
  return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && item.submitted === false) : [];
}

export function saveReport(report: GlobalReport) {
  const next = [...loadReports(), report].slice(-100);
  write(REPORT, next);
  return next;
}

export function loadPrivacy(): GlobalPrivacy {
  const parsed = read<Partial<GlobalPrivacy>>(PRIVACY, {});
  const strangers = parsed.strangers;
  return {
    presence: parsed.presence !== false,
    strangers: strangers === "everyone" || strangers === "followed" || strangers === "none" || strangers === "friends" ? strangers : "none",
    requests: parsed.requests !== false,
    discover: parsed.discover !== false,
    filter: parsed.filter !== false,
  };
}

export function loadDiscussions(): Discussion[] {
  const parsed = read<Discussion[]>(DISCUSS, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item) => item && typeof item.id === "string" && typeof item.title === "string").map((item) => ({
    id: item.id,
    topic: topicOf(item.topic),
    title: item.title.slice(0, 120),
    body: typeof item.body === "string" ? item.body.slice(0, 500) : "",
    at: typeof item.at === "number" ? item.at : Date.now(),
    pinned: item.pinned === true,
    nsfw: item.nsfw === true,
    author: authorOf(item.author),
    italic: item.italic === true,
    font: item.font === "serif" || item.font === "mono" ? item.font : "sans",
  }));
}

const LOOKALIKE: Record<string, string> = {
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ѕ": "s", "һ": "h", "ј": "j", "ӏ": "l", "ԁ": "d", "ɡ": "g", "ѵ": "v",
  "α": "a", "ο": "o", "ρ": "p", "ε": "e", "τ": "t", "ι": "i", "κ": "k", "ν": "v",
  "ａ": "a", "ｅ": "e", "ｏ": "o", "ｐ": "p", "ｒ": "r", "ｎ": "n", "ｓ": "s", "ｘ": "x",
};

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "!": "i", "€": "e",
};

const ADULT_TERM = /nsfw|p+o+r+n+|h+e+n+t+a+i+|onlyfans|e+r+o+t+i+c+|n+u+d+e+|n+u+d+i+t+y|n+a+k+e+d+|b+l+o+w+j+o+b+|h+a+n+d+j+o+b+|d+e+e+p+t+h+r+o+a+t+|d+i+l+d+o+|v+i+b+r+a+t+o+r+|o+r+g+a+s+m+|m+a+s+t+u+r+b+a+t+|f+e+t+i+s+h+|p+e+n+i+s+|v+a+g+i+n+a+|b+o+o+b+|n+i+p+p+l+e+|h+o+r+n+y+|cumshot|creampie|threesome|b+d+s+m+|camgirl|rule34|sextape|sexchat|s+e+x+|a+n+a+l+/;

const ADULT_TOKEN = /^(?:pron|prn|xxx+)$/;

const ADULT_PHRASE = /only[^a-z]{0,3}fans|blow[^a-z]{0,3}job|hand[^a-z]{0,3}job|deep[^a-z]{0,3}throat|cum[^a-z]{0,3}shot|cream[^a-z]{0,3}pie|sex[^a-z]{0,3}tape|x{3,}/;

const SAFE_WORD = /\b(?:analy(?:sis|st|sts|tical)|analog(?:ue)?s?|analogy|canals?|banal|peninsulas?|peninsular|asexual|essex|sussex|middlesex|unisex|sextants?|sextets?|sexton|documents?|documentary|cucumber|circumstance|accumulate|titles?|constitution|titanic|quantitative|peacock|cockpit|cocktails?|cockatoo|denude)\b/g;

function adultFold(input: string) {
  const folded = input.normalize("NFKC").replace(/\p{M}/gu, "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]/g, "").toLowerCase();
  let text = "";
  for (const char of folded) text += LOOKALIKE[char] || LEET[char] || char;
  return text.replace(SAFE_WORD, " ");
}

function adultTokens(folded: string) {
  const tightened = folded.replace(/([a-z0-9])[^a-z0-9\s]+(?=[a-z0-9])/g, "$1");
  const parts = tightened.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  let singles = "";
  for (const part of parts) {
    if (part.length === 1) {
      singles += part;
      continue;
    }
    if (singles && part.length <= 3) {
      tokens.push(singles + part);
      singles = "";
      continue;
    }
    if (singles) tokens.push(singles);
    singles = "";
    tokens.push(part);
  }
  if (singles) tokens.push(singles);
  return tokens;
}

/** True when text is adult content, including spaced, leet, repeated, and lookalike spellings. */
export function adultContent(input: string) {
  const folded = adultFold(input);
  if (ADULT_PHRASE.test(folded)) return true;
  return adultTokens(folded).some((token) => ADULT_TERM.test(token) || ADULT_TOKEN.test(token));
}

export function addDiscussion(input: { id?: string; topic: Topic; title: string; body: string; at?: number; nsfw?: boolean; author?: string; italic?: boolean; font?: "sans" | "serif" | "mono" }): Discussion[] {
  const title = input.title.slice(0, 120);
  const current = loadDiscussions();
  const nsfw = input.nsfw === true || adultContent(`${title} ${input.body}`);
  const author = authorOf(input.author);
  const italic = input.italic === true;
  const font: Discussion["font"] = input.font === "serif" || input.font === "mono" ? input.font : "sans";
  const found = input.id ? current.find((item) => item.id === input.id) : current.find((item) => item.title === title);
  if (found) {
    const incoming = chosenTopic(input.topic);
    const topic = incoming && (incoming !== "general" || found.topic === "general") ? incoming : found.topic;
    const marked = found.nsfw || nsfw;
    const body = input.body.slice(0, 500);
    const nextAuthor = author || found.author;
    const nextItalic = input.italic === undefined ? found.italic : input.italic === true;
    const nextFont = input.font === "serif" || input.font === "mono" || input.font === "sans" ? input.font : found.font;
    if (topic === found.topic && marked === found.nsfw && found.title === title && found.body === body && nextAuthor === found.author && nextItalic === found.italic && nextFont === found.font) return current;
    const next: Discussion[] = current.map((item) => item.id === found.id ? { ...item, topic, nsfw: marked, title, body, author: nextAuthor, italic: nextItalic, font: nextFont } : item);
    write(DISCUSS, next);
    return next;
  }
  const next: Discussion[] = [{ id: input.id || crypto.randomUUID(), topic: topicOf(input.topic), title, body: input.body.slice(0, 500), at: input.at || Date.now(), pinned: false, nsfw, author, italic, font }, ...current].slice(0, 80);
  write(DISCUSS, next);
  return next;
}

export function togglePinned(id: string) {
  const next = loadDiscussions().map((item) => item.id === id ? { ...item, pinned: !item.pinned } : item);
  write(DISCUSS, next);
  return next;
}

export function savePrivacy(next: GlobalPrivacy) {
  write(PRIVACY, next);
  return next;
}

const pace = new Map<string, number[]>();
const recent = new Map<string, { text: string; at: number }>();

/** Per-peer limit: 8 accepted messages in 30 seconds, and the same text within 15 seconds is dropped. */
export function rejectPublicBurst(peerId: string, text: string) {
  const now = Date.now();
  const stamps = (pace.get(peerId) || []).filter((at) => now - at < 30_000);
  const prior = recent.get(peerId);
  if (prior && prior.text === text && now - prior.at < 15_000) return "duplicate" as const;
  if (stamps.length >= 8) return "rate" as const;
  stamps.push(now);
  pace.set(peerId, stamps);
  recent.set(peerId, { text, at: now });
  return null;
}

export function postedWhen(at: number, now = Date.now()) {
  const elapsed = Math.max(0, now - at);
  if (elapsed < 60_000) return "just now";
  if (elapsed < 3_600_000) return `${Math.max(1, Math.round(elapsed / 60_000))}m ago`;
  if (elapsed < 86_400_000) return `${Math.max(1, Math.round(elapsed / 3_600_000))}h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function readNsfw(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  const marked = /^\[NSFW\]\s+/i.test(clean);
  return { marked, text: marked ? clean.replace(/^\[NSFW\]\s+/i, "") : clean };
}

export function quoteParts(replyText: string) {
  const split = replyText.indexOf(": ");
  if (split < 0) return { name: "", text: replyText };
  return { name: replyText.slice(0, split), text: replyText.slice(split + 2) };
}

export function publicLinks(text: string) {
  const found: { href: string; domain: string }[] = [];
  const pattern = /https?:\/\/[^\s<>"']+/gi;
  for (const match of text.match(pattern) || []) {
    try {
      const raw = match.replace(/[),.;]+$/, "");
      const href = stripTracking(raw) || raw;
      const url = new URL(href);
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      found.push({ href: url.toString(), domain: url.hostname });
    } catch {
      /* skip malformed links */
    }
  }
  return found.slice(0, 3);
}
