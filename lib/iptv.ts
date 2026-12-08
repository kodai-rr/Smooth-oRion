export type CatalogSource = "free" | "org" | "radio";

export type CatalogChannel = {
  id: string;
  title: string;
  group: string;
  country: string;
  logo: string;
  stream: string;
};

const SOURCES: Record<CatalogSource, string> = {
  free: "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8",
  org: "https://iptv-org.github.io/iptv/index.m3u",
  radio: "https://iptv-org.github.io/iptv/index.m3u",
};

const ID = /^(free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}$/;
const TTL = 15 * 60 * 1000;

type Cache = { at: number; channels: CatalogChannel[] };
const buckets = new Map<CatalogSource, Cache>();

function attr(line: string, name: string) {
  const match = line.match(new RegExp(`${name}="([^"]*)"`));
  return match?.[1]?.trim() ?? "";
}

function blocked(value: string) {
  return /adult|xxx|porn|erotic/i.test(value);
}

export function parsePlaylist(text: string, source: CatalogSource) {
  const lines = text.split(/\r?\n/);
  const channels: CatalogChannel[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith("#EXTINF")) continue;
    let cursor = index + 1;
    while (cursor < lines.length && (lines[cursor].startsWith("#") || !lines[cursor].trim())) cursor += 1;
    const stream = (lines[cursor] || "").trim();
    if (!stream.startsWith("https://")) continue;
    if (/youtube\.com|youtu\.be|twitch\.tv/i.test(stream)) continue;
    const group = (attr(line, "group-title") || "Other").slice(0, 48);
    const title = (line.split(",").slice(1).join(",").trim() || attr(line, "tvg-name") || "Channel").slice(0, 80);
    if (blocked(group) || blocked(title)) continue;
    if (source === "radio" && !/radio/i.test(`${group} ${title}`)) continue;
    const slug = (attr(line, "tvg-id") || title).replace(/[^A-Za-z0-9._@+-]/g, "").slice(0, 80);
    if (!slug) continue;
    const id = `${source}:${slug}`;
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const logo = attr(line, "tvg-logo");
    channels.push({
      id,
      title,
      group,
      country: attr(line, "tvg-country").slice(0, 12),
      logo: logo.startsWith("https://") ? logo : "",
      stream,
    });
  }
  return channels;
}

export function isCatalogId(value: string) {
  return ID.test(value);
}

async function load(source: CatalogSource) {
  const hit = buckets.get(source);
  if (hit && Date.now() - hit.at < TTL) return hit.channels;
  const response = await fetch(SOURCES[source], { cache: "no-store" });
  if (!response.ok) return hit?.channels ?? [];
  const channels = parsePlaylist(await response.text(), source);
  buckets.set(source, { at: Date.now(), channels });
  return channels;
}

function present(item: CatalogChannel) {
  const { stream: _stream, ...rest } = item;
  return rest;
}

export async function listChannels(source: CatalogSource, query: { q?: string; group?: string; offset?: number; limit?: number }) {
  const channels = await load(source);
  const needle = (query.q || "").trim().toLowerCase();
  const group = (query.group || "").trim();
  const matched = channels.filter((item) => {
    if (group && item.group !== group) return false;
    if (!needle) return true;
    return `${item.title} ${item.group} ${item.country}`.toLowerCase().includes(needle);
  });
  const buckets = new Map<string, CatalogChannel[]>();
  const order: string[] = [];
  for (const item of matched) {
    const name = item.group || "Other";
    const bucket = buckets.get(name);
    if (bucket) bucket.push(item);
    else {
      buckets.set(name, [item]);
      order.push(name);
    }
  }
  const offset = Math.max(0, query.offset || 0);
  const groups = order;
  if (group) {
    const items = buckets.get(group) ?? [];
    const limit = Math.min(80, Math.max(1, query.limit || 48));
    return {
      source,
      total: items.length,
      groupTotal: groups.length,
      groups,
      sections: [{ name: group, total: items.length, channels: items.slice(offset, offset + limit).map(present) }],
    };
  }
  const page = order.slice(offset, offset + 12);
  return {
    source,
    total: matched.length,
    groupTotal: groups.length,
    groups,
    sections: page.map((name) => {
      const items = buckets.get(name) ?? [];
      return { name, total: items.length, channels: items.slice(0, 8).map(present) };
    }),
  };
}

export async function resolveChannel(id: string) {
  const source = id.startsWith("free:") ? "free" : id.startsWith("org:") ? "org" : id.startsWith("radio:") ? "radio" : null;
  if (!source || !isCatalogId(id)) return null;
  const channel = (await load(source)).find((item) => item.id === id);
  if (!channel?.stream.startsWith("https://")) return null;
  return { id: channel.id, title: channel.title, group: channel.group, stream: channel.stream, kind: source === "radio" ? "radio" as const : "tv" as const };
}
