export type Headline = { id: string; title: string; url: string; source: string; at: number };

const FEED = "https://feeds.bbci.co.uk/news/world/rss.xml";

function decode(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decode(match[1]) : "";
}

export function headlinesFromRss(xml: string, now = Date.now()): Headline[] {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const seen = new Set<string>();
  const headlines: Headline[] = [];
  for (const item of items) {
    const title = tag(item, "title").slice(0, 180);
    const url = tag(item, "link");
    const guid = tag(item, "guid") || url;
    const at = Date.parse(tag(item, "pubDate"));
    if (!title || !url.startsWith("https://") || !Number.isFinite(at) || at > now + 120_000) continue;
    const id = guid.slice(0, 180);
    if (seen.has(id)) continue;
    seen.add(id);
    headlines.push({ id, title, url, source: "BBC News", at });
  }
  return headlines.sort((left, right) => right.at - left.at).slice(0, 12);
}

export async function loadHeadlines(now = Date.now()) {
  const response = await fetch(FEED, { headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
  if (!response.ok) return [];
  return headlinesFromRss(await response.text(), now);
}
