import { UPDATE_REPO } from "./update-source";

const TAG = /^v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.]+)?$/;

export type FeedRelease = {
  tag: string;
  name: string;
  publishedAt: string;
  notes: string;
  url: string;
};

function decode(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function textOf(value: string, limit: number) {
  return decode(value)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, limit);
}

export function parseReleaseFeed(xml: string): FeedRelease[] {
  return xml.split("<entry>").slice(1).flatMap((entry) => {
    const tag = decode(entry.match(/\/releases\/tag\/([^"<]+)/)?.[1] || "");
    if (!TAG.test(tag)) return [];
    const name = textOf(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || tag, 160);
    const notes = textOf(entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] || "", 4000);
    const publishedAt = entry.match(/<updated>([^<]*)<\/updated>/)?.[1] || "";
    return [{
      tag,
      name: name || tag,
      publishedAt,
      notes,
      url: `${UPDATE_REPO}/releases/tag/${encodeURIComponent(tag)}`,
    }];
  });
}
