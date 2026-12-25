export const REACTION_GIFS = [
  { id: "clap", label: "Clap" },
  { id: "fire", label: "Fire" },
  { id: "laugh", label: "Laugh" },
  { id: "heart", label: "Heart" },
  { id: "wow", label: "Wow" },
  { id: "party", label: "Party" },
  { id: "cry", label: "Cry" },
  { id: "yes", label: "Yes" },
  { id: "star", label: "Star" },
  { id: "wave", label: "Wave" },
  { id: "boom", label: "Boom" },
  { id: "cool", label: "Cool" },
] as const;

export const QUICK_REACTS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
export const MORE_REACTS = ["🔥", "🎉", "👏", "💯", "✅", "👀", "🤝", "😍", "🤔", "😎", "🥳", "😡"] as const;

export function allowedReact(emoji: string) {
  return (QUICK_REACTS as readonly string[]).includes(emoji) || (MORE_REACTS as readonly string[]).includes(emoji);
}

export const TEXT_LIMIT = 400;
export const GIF_BYTES = 96_000;
export const GIF_EDGE = 96;

const BUILTIN = /^\/reactions\/[a-z0-9-]{1,40}\.gif$/;
const BLOB = /^[a-f0-9]{16}$/;

export type ReactionGif = { kind: "builtin" | "remote" | "blob"; src: string };

function gifHost(host: string) {
  const name = host.toLowerCase();
  if (name === "upload.wikimedia.org" || name === "i.imgur.com" || name === "i.redd.it") return true;
  if (name === "i.gifer.com" || name === "media.gifer.com" || name === "media.klipy.com" || name === "static.klipy.com") return true;
  if (name === "c.tenor.com" || name === "media.tenor.com" || /^media\d\.tenor\.com$/.test(name)) return true;
  if (name === "i.giphy.com" || name === "media.giphy.com" || /^media\d\.giphy\.com$/.test(name)) return true;
  return false;
}

export function allowedGifUrl(value: string) {
  if (value.length > 460) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !gifHost(url.hostname)) return null;
    if (!/\.(gif|webp)$/i.test(url.pathname)) return null;
    const kept = [...url.searchParams.keys()].filter((key) => !key.toLowerCase().startsWith("utm_"));
    const next = new URL(url.origin + url.pathname);
    for (const key of kept) next.searchParams.set(key, url.searchParams.get(key) || "");
    return next.toString();
  } catch {
    return null;
  }
}

export function reactionGif(text: string): ReactionGif | null {
  const raw = text.trim();
  if (!raw.startsWith("gif:")) return null;
  const body = raw.slice(4).trim();
  if (BUILTIN.test(body)) return { kind: "builtin", src: body };
  if (BLOB.test(body)) return { kind: "blob", src: body };
  const src = allowedGifUrl(body);
  return src ? { kind: "remote", src } : null;
}

export function isReaction(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("gif:")) return true;
  return !/[A-Za-z0-9]/.test(trimmed);
}

export function reactionText(text: string) {
  const visual = reactionGif(text);
  if (visual) return `gif:${visual.src}`;
  return text.replace(/\s+/g, " ").trim().slice(0, TEXT_LIMIT);
}

export function gifEdge(bytes: Uint8Array) {
  if (bytes.length < 10) return null;
  const width = bytes[6] + (bytes[7] << 8);
  const height = bytes[8] + (bytes[9] << 8);
  if (!width || !height || width > GIF_EDGE || height > GIF_EDGE) return null;
  return { width, height };
}
