export type MentionPart = { text: string; mention: boolean };

export type TagNotice = {
  id: string;
  from: string;
  text: string;
  at: number;
  postId: string;
  seen: boolean;
};

const MENTION = /(^|[^A-Za-z0-9._-])@([A-Za-z0-9](?:[A-Za-z0-9._-]{0,30}[A-Za-z0-9])?)/g;
const TAG_KEY = "smooth-orion-global-tags";
const TAG_SEEN_KEY = "smooth-orion-global-tag-seen";

function fold(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function mentionNames(text: string) {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(MENTION)) {
    const name = match[2] || "";
    const key = fold(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function mentionsPerson(text: string, names: string[]) {
  const wanted = new Set(names.map(fold).filter(Boolean));
  if (!wanted.size) return false;
  return mentionNames(text).some((name) => wanted.has(fold(name)));
}

export function splitMentions(text: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of text.matchAll(MENTION)) {
    const at = (match.index || 0) + (match[1] ? match[1].length : 0);
    if (at > last) parts.push({ text: text.slice(last, at), mention: false });
    parts.push({ text: `@${match[2]}`, mention: true });
    last = at + 1 + (match[2]?.length || 0);
  }
  if (last < text.length) parts.push({ text: text.slice(last), mention: false });
  return parts.length ? parts : [{ text, mention: false }];
}

export function mentionQuery(value: string) {
  const match = value.match(/(^|[\s([{])@([A-Za-z0-9._-]{0,32})$/);
  return match ? match[2] : null;
}

export function insertMention(value: string, name: string) {
  return value.replace(/@([A-Za-z0-9._-]{0,32})$/, `@${name} `);
}

export function loadTagNotices(): TagNotice[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TAG_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const notice = item as Partial<TagNotice>;
      if (typeof notice.id !== "string" || typeof notice.from !== "string" || typeof notice.text !== "string" || typeof notice.postId !== "string") return [];
      return [{
        id: notice.id,
        from: notice.from.slice(0, 32),
        text: notice.text.slice(0, 180),
        at: typeof notice.at === "number" && Number.isFinite(notice.at) ? notice.at : Date.now(),
        postId: notice.postId,
        seen: notice.seen === true,
      }];
    }).slice(0, 40);
  } catch {
    return [];
  }
}

export function saveTagNotices(notices: TagNotice[]) {
  window.localStorage.setItem(TAG_KEY, JSON.stringify(notices.slice(0, 40)));
  return notices.slice(0, 40);
}

export function loadTagSeen() {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TAG_SEEN_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && Boolean(id)).slice(-300) : [];
  } catch {
    return [];
  }
}

export function saveTagSeen(ids: string[]) {
  window.localStorage.setItem(TAG_SEEN_KEY, JSON.stringify([...new Set(ids)].slice(-300)));
}
