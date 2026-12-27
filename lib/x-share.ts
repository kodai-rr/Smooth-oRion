const STATUS = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})(?:[/?#].*)?$/i;

export type XPreview = {
  url: string;
  authorName: string;
  authorUrl: string;
  text: string;
};

export function postStatusUrl(value: string) {
  const trimmed = value.trim();
  const match = STATUS.exec(trimmed);
  if (!match) return null;
  return `https://x.com/${match[1]}/status/${match[2]}`;
}

export function shareIntentUrl(text: string) {
  const body = text.replace(/\s+/g, " ").trim().slice(0, 25000);
  const url = new URL("https://x.com/intent/post");
  if (body) url.searchParams.set("text", body);
  return url.toString();
}

export function oembedUrl(postUrl: string) {
  const canonical = postStatusUrl(postUrl);
  if (!canonical) return null;
  const url = new URL("https://publish.x.com/oembed");
  url.searchParams.set("url", canonical);
  url.searchParams.set("omit_script", "true");
  url.searchParams.set("dnt", "true");
  url.searchParams.set("theme", "dark");
  return url.toString();
}

export function previewFromOembed(payload: unknown, fallbackUrl: string): XPreview | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as { html?: unknown; author_name?: unknown; author_url?: unknown; url?: unknown };
  const html = typeof record.html === "string" ? record.html : "";
  const text = textFromEmbed(html);
  const authorName = typeof record.author_name === "string" ? record.author_name.trim() : "";
  const authorUrl = safeAuthorUrl(record.author_url);
  const url = typeof record.url === "string" && postStatusUrl(record.url) ? postStatusUrl(record.url)! : fallbackUrl;
  if (!text && !authorName) return null;
  return { url, authorName: authorName || "X", authorUrl, text };
}

function textFromEmbed(html: string) {
  const paragraph = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  const raw = paragraph?.[1] || "";
  return decode(raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/\s+\n/g, "\n").trim();
}

function safeAuthorUrl(value: unknown) {
  if (typeof value !== "string") return "https://x.com";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "https://x.com";
    if (url.hostname !== "x.com" && url.hostname !== "twitter.com" && url.hostname !== "www.x.com" && url.hostname !== "www.twitter.com") {
      return "https://x.com";
    }
    return url.toString();
  } catch {
    return "https://x.com";
  }
}

function decode(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}
