export type Leaning = "left" | "lean-left" | "centre" | "lean-right" | "right";

export type Headline = {
  id: string;
  title: string;
  url: string;
  source: string;
  at: number;
  leaning: Leaning;
  summary?: string;
  image?: string;
};

export type NewsSource = {
  id: string;
  name: string;
  leaning: Leaning;
  feed: string;
};

export type StoryCluster = {
  id: string;
  title: string;
  items: Headline[];
};

export const LEANINGS: { id: Leaning; label: string }[] = [
  { id: "left", label: "Left" },
  { id: "lean-left", label: "Lean left" },
  { id: "centre", label: "Centre" },
  { id: "lean-right", label: "Lean right" },
  { id: "right", label: "Right" },
];

/** Outlet leanings follow commonly cited public ratings. They describe the outlet, not a single story. */
export const NEWS_SOURCES: NewsSource[] = [
  { id: "guardian", name: "The Guardian", leaning: "left", feed: "https://www.theguardian.com/world/rss" },
  { id: "npr", name: "NPR", leaning: "lean-left", feed: "https://feeds.npr.org/1001/rss.xml" },
  { id: "nyt", name: "The New York Times", leaning: "lean-left", feed: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml" },
  { id: "bbc", name: "BBC News", leaning: "centre", feed: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { id: "hill", name: "The Hill", leaning: "centre", feed: "https://thehill.com/feed/" },
  { id: "aljazeera", name: "Al Jazeera", leaning: "centre", feed: "https://www.aljazeera.com/xml/rss/all.xml" },
  { id: "examiner", name: "Washington Examiner", leaning: "lean-right", feed: "https://www.washingtonexaminer.com/feed" },
  { id: "nypost", name: "New York Post", leaning: "right", feed: "https://nypost.com/world-news/feed/" },
  { id: "washtimes", name: "The Washington Times", leaning: "right", feed: "https://www.washingtontimes.com/rss/headlines/news/" },
];

const STOP = new Set(["about", "after", "again", "their", "there", "these", "those", "which", "while", "would", "could", "should", "from", "with", "that", "this", "have", "will", "into", "over", "says", "said", "news", "world"]);

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  iexcl: "¡",
  cent: "¢",
  pound: "£",
  yen: "¥",
  copy: "©",
  reg: "®",
  deg: "°",
  plusmn: "±",
  middot: "·",
  frac14: "¼",
  frac12: "½",
  frac34: "¾",
  times: "×",
  divide: "÷",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  sbquo: "‚",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  dagger: "†",
  Dagger: "‡",
  bull: "•",
  hellip: "…",
  prime: "′",
  Prime: "″",
  euro: "€",
  trade: "™",
};

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|lan|home|corp)$/i;
const TRACKING_IMAGE = /(pixel|tracking|beacon|spacer|1x1|transparent|sprite|logo[-_]?rss|rss[-_]?logo)/i;

function fromCode(code: number) {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return "";
  if (code < 32 && code !== 9 && code !== 10 && code !== 13) return "";
  if (code >= 0xd800 && code <= 0xdfff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

export function decodeRssText(value: string) {
  let text = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  for (let pass = 0; pass < 3; pass += 1) {
    const next = text
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => fromCode(Number.parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec: string) => fromCode(Number.parseInt(dec, 10)))
      .replace(/&([a-z][a-z0-9]+);/gi, (all, name: string) => NAMED[name] ?? NAMED[name.toLowerCase()] ?? all);
    if (next === text) break;
    text = next;
  }
  return text.replace(/\s+/g, " ").trim();
}

function plainText(value: string) {
  return decodeRssText(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeRssText(match[1]) : "";
}

function attr(markup: string, name: string) {
  const match = markup.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? decodeRssText(match[2] || match[3] || match[4] || "") : "";
}

function hostOk(host: string) {
  const name = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!name || name.includes(":") || /^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return false;
  if (!name.includes(".") || BLOCKED_HOST.test(name)) return false;
  return true;
}

function upgradeImage(url: URL) {
  if (url.hostname === "i.guim.co.uk") {
    const width = Number(url.searchParams.get("width") || "0");
    if (!width || width < 640) url.searchParams.set("width", "960");
    if (!url.searchParams.get("quality")) url.searchParams.set("quality", "85");
  }
  if (url.hostname === "ichef.bbci.co.uk") {
    url.pathname = url.pathname.replace(/\/(standard|news)\/\d+\//, "/$1/976/");
  }
  return url;
}

export function safeNewsImage(value: string) {
  const trimmed = decodeRssText(value).replace(/&amp;/g, "&").trim();
  if (!trimmed || trimmed.length > 800) return "";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return "";
  }
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:") return "";
  if (url.username || url.password) return "";
  if (url.port && url.port !== "443") return "";
  if (!hostOk(url.hostname)) return "";
  if (TRACKING_IMAGE.test(`${url.pathname} ${url.search}`)) return "";
  url.hash = "";
  return upgradeImage(url).toString();
}

function consider(candidates: { url: string; score: number }[], raw: string, score: number) {
  const url = safeNewsImage(raw);
  if (url) candidates.push({ url, score });
}

function imageFromItem(item: string) {
  const candidates: { url: string; score: number }[] = [];
  for (const match of item.matchAll(/<media:content\b[^>]*\/?>/gi)) {
    const markup = match[0];
    const medium = attr(markup, "medium").toLowerCase();
    const type = attr(markup, "type").toLowerCase();
    if (medium && medium !== "image") continue;
    if (type && !type.startsWith("image/")) continue;
    consider(candidates, attr(markup, "url"), 400 + (Number(attr(markup, "width")) || 0));
  }
  for (const match of item.matchAll(/<media:thumbnail\b[^>]*\/?>/gi)) {
    const markup = match[0];
    consider(candidates, attr(markup, "url"), 280 + (Number(attr(markup, "width")) || 0));
  }
  for (const match of item.matchAll(/<enclosure\b[^>]*\/?>/gi)) {
    const markup = match[0];
    const type = attr(markup, "type").toLowerCase();
    if (type && !type.startsWith("image/")) continue;
    consider(candidates, attr(markup, "url"), 240);
  }
  const html = `${tagKeep(item, "content:encoded")} ${tagKeep(item, "description")}`;
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    consider(candidates, attr(match[0], "src"), 180);
  }
  candidates.sort((left, right) => right.score - left.score);
  return candidates[0]?.url;
}

function tagKeep(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match ? match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : "";
}

function summaryFromItem(item: string) {
  const raw = tagKeep(item, "description") || tagKeep(item, "content:encoded");
  const text = plainText(raw).replace(/\s*Continue reading\.?\.?\.?\s*$/i, "").trim();
  return text.slice(0, 220);
}

export function headlinesFromRss(xml: string, now = Date.now(), source: NewsSource = NEWS_SOURCES[3]): Headline[] {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const seen = new Set<string>();
  const headlines: Headline[] = [];
  for (const item of items) {
    const title = plainText(tagKeep(item, "title")).slice(0, 180);
    const url = tag(item, "link");
    const guid = tag(item, "guid") || url;
    const at = Date.parse(tag(item, "pubDate"));
    if (!title || !url.startsWith("https://") || !Number.isFinite(at) || at > now + 120_000) continue;
    const id = `${source.id}:${guid}`.slice(0, 180);
    if (seen.has(id)) continue;
    seen.add(id);
    const summary = summaryFromItem(item);
    const image = imageFromItem(item);
    headlines.push({
      id,
      title,
      url,
      source: source.name,
      at,
      leaning: source.leaning,
      ...(summary ? { summary } : {}),
      ...(image ? { image } : {}),
    });
  }
  return headlines.sort((left, right) => right.at - left.at).slice(0, 8);
}

export function titleTokens(title: string) {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 3 && !STOP.has(word)),
  );
}

export function clusterHeadlines(headlines: Headline[]): StoryCluster[] {
  const clusters: { tokens: Set<string>; items: Headline[] }[] = [];
  for (const item of headlines) {
    const tokens = titleTokens(item.title);
    const match = clusters.find((cluster) => overlap(cluster.tokens, tokens) >= 3);
    if (match) {
      match.items.push(item);
      for (const token of tokens) match.tokens.add(token);
    } else {
      clusters.push({ tokens, items: [item] });
    }
  }
  return clusters
    .filter((cluster) => new Set(cluster.items.map((item) => item.source)).size >= 2)
    .map((cluster, index) => ({
      id: `story-${index}-${cluster.items[0]?.id || index}`,
      title: cluster.items.slice().sort((left, right) => right.at - left.at)[0]?.title || "Shared story",
      items: cluster.items.slice().sort((left, right) => left.leaning.localeCompare(right.leaning) || right.at - left.at),
    }))
    .slice(0, 6);
}

export function coverageBalance(headlines: Headline[]) {
  const counts = Object.fromEntries(LEANINGS.map((item) => [item.id, 0])) as Record<Leaning, number>;
  for (const item of headlines) counts[item.leaning] += 1;
  const total = headlines.length || 1;
  return LEANINGS.map((item) => ({
    ...item,
    count: counts[item.id],
    share: counts[item.id] / total,
  }));
}

export function imageFromHtml(html: string) {
  const patterns = [
    /<meta\b[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["'][^>]*>/i,
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:image["'][^>]*>/i,
    /<meta\b[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["'][^>]*>/i,
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*name=["']twitter:image["'][^>]*>/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    const image = match ? safeNewsImage(match[1]) : "";
    if (image) return image;
  }
  return "";
}

async function imageFromArticle(url: string) {
  if (!url.startsWith("https://")) return "";
  try {
    const parsed = new URL(url);
    if (!hostOk(parsed.hostname) || parsed.username || parsed.password) return "";
    const response = await fetch(url, {
      headers: { Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(4000),
      redirect: "follow",
    });
    if (!response.ok) return "";
    const type = response.headers.get("content-type") || "";
    if (type && !/html|xml/i.test(type)) return "";
    return imageFromHtml(await response.text());
  } catch {
    return "";
  }
}

async function fillMissingImages(headlines: Headline[]) {
  const missing = headlines.filter((item) => !item.image).slice(0, 10);
  await Promise.all(missing.map(async (item) => {
    const image = await imageFromArticle(item.url);
    if (image) item.image = image;
  }));
  return headlines;
}

export async function loadHeadlines(now = Date.now()) {
  const { publicFeeds } = await import("./feed-engine");
  const batches = await Promise.all(NEWS_SOURCES.map(async (source) => {
    try {
      const xml = await publicFeeds.readText({
        id: `news:${source.id}`,
        url: source.feed,
        timeoutMs: 8000,
        ttlMs: 60_000,
        staleMs: 5 * 60_000,
        headers: { Accept: "application/rss+xml, application/xml, text/xml" },
      });
      return headlinesFromRss(xml, now, source);
    } catch {
      return [] as Headline[];
    }
  }));
  const headlines = await fillMissingImages(batches.flat().sort((left, right) => right.at - left.at).slice(0, 36));
  return {
    headlines,
    clusters: clusterHeadlines(headlines),
    balance: coverageBalance(headlines),
    sources: NEWS_SOURCES.map((source) => ({
      id: source.id,
      name: source.name,
      leaning: source.leaning,
      count: headlines.filter((item) => item.source === source.name).length,
    })),
  };
}

function overlap(left: Set<string>, right: Set<string>) {
  let count = 0;
  for (const token of left) if (right.has(token)) count += 1;
  return count;
}
