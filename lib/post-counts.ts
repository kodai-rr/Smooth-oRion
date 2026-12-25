import { addDiscussion, adultContent, chosenTopic, loadDiscussions, loadGone, loadHidden, loadTopics, readNsfw, topicOf, type Topic } from "./global-chat";
import { fileCaption, readFileToken } from "./room-media";
import { readStationToken, stationCaption } from "./station-post";
import { readPostStyle, type PostFont } from "./post-style";

type SyncLine = {
  id: string;
  text: string;
  at: number;
  name?: string;
  self?: boolean;
  topic?: string;
  quote?: { id: string; name: string; text: string };
};

export const POST_SEEN_KEY = "smooth-orion-global-seen";
export const POST_NOTIFY_KEY = "smooth-orion-post-notify";
export const POST_COUNT_EVENT = "orion-post-counts";
export const DM_COUNT_EVENT = "orion-dm-unread";

function readSeen(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(POST_SEEN_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && Boolean(id)).slice(-200) : [];
  } catch {
    return [];
  }
}

function writeSeen(ids: string[]) {
  window.localStorage.setItem(POST_SEEN_KEY, JSON.stringify([...new Set(ids)].slice(-200)));
}

export function seedSeenPosts() {
  if (typeof window === "undefined") return;
  if (window.localStorage.getItem(POST_SEEN_KEY) != null) return;
  writeSeen(loadDiscussions().map((item) => item.id));
}

export function markPostsSeen(ids: string[]) {
  if (!ids.length) return;
  writeSeen([...readSeen(), ...ids]);
  window.dispatchEvent(new Event(POST_COUNT_EVENT));
}

export function visibleDiscussions() {
  const hidden = new Set(loadHidden());
  const gone = new Set(loadGone());
  return loadDiscussions().filter((item) => !hidden.has(item.id) && !gone.has(item.id));
}

export function markAllPostsSeen() {
  markPostsSeen(visibleDiscussions().map((item) => item.id));
}

export function postCounts() {
  seedSeenPosts();
  const posts = visibleDiscussions();
  const seen = new Set(readSeen());
  return {
    total: posts.length,
    unread: posts.filter((item) => !seen.has(item.id)).length,
  };
}

export function loadPostNotify() {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(POST_NOTIFY_KEY) === "on";
}

export function savePostNotify(on: boolean) {
  window.localStorage.setItem(POST_NOTIFY_KEY, on ? "on" : "off");
  window.dispatchEvent(new Event(POST_COUNT_EVENT));
  return on;
}

export function announcePostCounts() {
  window.dispatchEvent(new Event(POST_COUNT_EVENT));
}

export function announceDmUnread(count: number) {
  window.dispatchEvent(new CustomEvent(DM_COUNT_EVENT, { detail: count }));
}

export function syncDiscussionsFromLines(lines: SyncLine[]) {
  let next = loadDiscussions();
  const topics = loadTopics();
  const picked = (line: SyncLine) => {
    if (line.topic && line.topic !== "general") return topicOf(line.topic);
    const quoted = line.quote?.id ? topics[line.quote.id] : undefined;
    if (quoted && quoted !== "general") return quoted;
    return topics[line.id] || topicOf(line.topic || "general");
  };
  const take = (id: string, topic: Topic, title: string, body: string, at: number, nsfw: boolean, author: string, italic = false, font: PostFont = "sans") => {
    next = addDiscussion({ id, topic, title, body, at, nsfw, author, italic, font });
  };
  const authorOf = (line: SyncLine) => (line.self ? line.name || "You" : line.name || "");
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
  announcePostCounts();
  return next;
}
