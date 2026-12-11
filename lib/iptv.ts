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
  org: "https://iptv-org.github.io/iptv/index.country.m3u",
  radio: "https://iptv-org.github.io/iptv/index.country.m3u",
};

const ID = /^(free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}$/;
const TTL = 15 * 60 * 1000;
const POOL_LANES = [
  {
    url: "https://iptv-org.github.io/iptv/categories/animation.m3u",
    group: "Anime",
    match: /anime|animax|aniplus/i,
  },
  {
    url: "https://iptv-org.github.io/iptv/categories/series.m3u",
    group: "K-drama",
    match: /k-drama|kdrama|korean drama|dramas coreanos|mbc drama usa/i,
  },
  {
    url: "https://iptv-org.github.io/iptv/languages/kor.m3u",
    group: "K-drama",
    match: /k-drama|kdrama|korean drama|mbc drama usa|mbc america/i,
  },
];
const RADIO_API = "https://de1.api.radio-browser.info/json";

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
    if (blocked(group) || blocked(title) || /\[Geo-blocked\]/i.test(title)) continue;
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
      country: (attr(line, "tvg-country") || group).slice(0, 48),
      logo: logo.startsWith("https://") ? logo : "",
      stream,
    });
  }
  return channels;
}

export function isCatalogId(value: string) {
  return ID.test(value);
}

function relayed(stream: string) {
  try {
    const host = new URL(stream).hostname;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
    return /(^|\.)jmp2\.uk$|freem3u|dothome/i.test(host);
  } catch {
    return true;
  }
}

async function liveStream(stream: string) {
  try {
    const response = await fetch(stream, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok || !response.body) return false;
    const reader = response.body.getReader();
    const { value } = await reader.read();
    await reader.cancel();
    return new TextDecoder().decode(value || new Uint8Array()).includes("#EXTM3U");
  } catch {
    return false;
  }
}

async function poolChannels() {
  const found: CatalogChannel[] = [];
  const seen = new Set<string>();
  for (const lane of POOL_LANES) {
    try {
      const response = await fetch(lane.url, { cache: "no-store" });
      if (!response.ok) continue;
      for (const item of parsePlaylist(await response.text(), "org")) {
        if (!lane.match.test(`${item.title} ${item.id}`)) continue;
        if (relayed(item.stream) || seen.has(item.stream)) continue;
        const slug = `pool${lane.group === "Anime" ? "Anime" : "Kdrama"}${item.id.slice("org:".length)}`.replace(/[^A-Za-z0-9._@+-]/g, "").slice(0, 80);
        const id = `org:${slug}`;
        if (!ID.test(id)) continue;
        seen.add(item.stream);
        found.push({ ...item, id, group: lane.group, country: lane.group });
      }
    } catch {
      continue;
    }
  }
  const checked = await Promise.all(found.map(async (item) => (await liveStream(item.stream)) ? item : null));
  return checked.filter((item): item is CatalogChannel => Boolean(item));
}

async function load(source: CatalogSource) {
  const hit = buckets.get(source);
  if (hit && Date.now() - hit.at < TTL) return hit.channels;
  const response = await fetch(SOURCES[source], { cache: "no-store" });
  if (!response.ok) return hit?.channels ?? [];
  const channels = parsePlaylist(await response.text(), source);
  if (source === "org") {
    const extra = await poolChannels();
    const ids = new Set(channels.map((item) => item.id));
    const front = extra.filter((item) => !ids.has(item.id));
    channels.unshift(...front);
  }
  buckets.set(source, { at: Date.now(), channels });
  return channels;
}

type RadioCountry = { name: string; code: string };
let radioCountryCache: { at: number; rows: RadioCountry[] } | null = null;
const radioStationCache = new Map<string, { at: number; channels: CatalogChannel[] }>();

async function radioGet(path: string) {
  const response = await fetch(`${RADIO_API}${path}`, { headers: { "User-Agent": "SmoothOrion/1.0" } });
  if (!response.ok) return [];
  const body = await response.json();
  return Array.isArray(body) ? body as Record<string, unknown>[] : [];
}

function radioChannel(row: Record<string, unknown>): CatalogChannel | null {
  const uuid = typeof row.stationuuid === "string" ? row.stationuuid : "";
  const stream = typeof row.url_resolved === "string" ? row.url_resolved : "";
  const id = `radio:${uuid}`;
  if (!uuid || !isCatalogId(id) || !stream.startsWith("https://")) return null;
  const country = (typeof row.country === "string" && row.country.trim() ? row.country : "Radio").slice(0, 48);
  const logo = typeof row.favicon === "string" && row.favicon.startsWith("https://") ? row.favicon : "";
  return {
    id,
    title: (typeof row.name === "string" && row.name.trim() ? row.name : "Radio").slice(0, 80),
    group: country,
    country,
    logo,
    stream,
  };
}

async function loadRadioCountries() {
  if (radioCountryCache && Date.now() - radioCountryCache.at < TTL) return radioCountryCache.rows;
  const rows = await radioGet("/countries");
  const next = rows
    .map((row) => ({
      name: typeof row.name === "string" ? row.name.trim() : "",
      code: typeof row.iso_3166_1 === "string" ? row.iso_3166_1.trim() : "",
      count: typeof row.stationcount === "number" ? row.stationcount : 0,
    }))
    .filter((row) => row.name && row.code && row.count > 0)
    .map(({ name, code }) => ({ name, code }))
    .sort((a, b) => a.name.localeCompare(b.name));
  radioCountryCache = { at: Date.now(), rows: next };
  return next;
}

async function loadRadioStations(code: string) {
  const hit = radioStationCache.get(code);
  if (hit && Date.now() - hit.at < TTL) return hit.channels;
  const rows = await radioGet(`/stations/search?countrycode=${encodeURIComponent(code)}&hidebroken=true&order=votes&reverse=true&limit=24`);
  const channels = rows.map(radioChannel).filter((item): item is CatalogChannel => Boolean(item));
  radioStationCache.set(code, { at: Date.now(), channels });
  return channels;
}

async function listRadio(query: { q?: string; group?: string; offset?: number; limit?: number }) {
  const countries = await loadRadioCountries();
  const needle = (query.q || "").trim().toLowerCase();
  const group = (query.group || "").trim();
  const offset = Math.max(0, query.offset || 0);
  const names = countries.map((item) => item.name);
  if (group) {
    const country = countries.find((item) => item.name === group);
    const items = country ? await loadRadioStations(country.code) : [];
    const matched = items.filter((item) => !needle || `${item.title} ${item.country}`.toLowerCase().includes(needle));
    const limit = Math.min(80, Math.max(1, query.limit || 48));
    return {
      source: "radio" as const,
      total: matched.length,
      groupTotal: names.length,
      groups: names,
      sections: [{ name: group, total: matched.length, channels: matched.slice(offset, offset + limit).map(present) }],
    };
  }
  if (needle) {
    const rows = await radioGet(`/stations/search?name=${encodeURIComponent(needle)}&hidebroken=true&order=votes&reverse=true&limit=80`);
    const matched = rows.map(radioChannel).filter((item): item is CatalogChannel => Boolean(item));
    const limit = Math.min(80, Math.max(1, query.limit || 48));
    return {
      source: "radio" as const,
      total: matched.length,
      groupTotal: names.length,
      groups: names,
      sections: [{ name: "Results", total: matched.length, channels: matched.slice(offset, offset + limit).map(present) }],
    };
  }
  const page = countries.slice(offset, offset + 12);
  const sections = await Promise.all(page.map(async (country) => {
    const items = await loadRadioStations(country.code);
    return { name: country.name, total: items.length, channels: items.slice(0, 8).map(present) };
  }));
  return {
    source: "radio" as const,
    total: countries.length,
    groupTotal: countries.length,
    groups: names,
    sections,
  };
}

function present(item: CatalogChannel) {
  const { stream: _stream, ...rest } = item;
  return rest;
}

async function catalogChannels(source: CatalogSource) {
  const channels = await load(source);
  if (source !== "free") return channels;
  const org = await load("org");
  const seen = new Set(channels.map((item) => item.stream));
  const lanes = org.filter((item) => (item.group === "Anime" || item.group === "K-drama") && !seen.has(item.stream));
  for (const item of lanes) seen.add(item.stream);
  const philippines = org.filter((item) => (item.group === "Philippines" || item.country === "Philippines") && item.stream.startsWith("https://") && !seen.has(item.stream));
  return [...lanes, ...philippines, ...channels];
}

function countryOrder(names: string[]) {
  const front = ["Anime", "K-drama", "Philippines"].filter((name) => names.includes(name));
  return [...front, ...names.filter((name) => !front.includes(name))];
}

export async function listChannels(source: CatalogSource, query: { q?: string; group?: string; offset?: number; limit?: number }) {
  if (source === "radio") return listRadio(query);
  const channels = await catalogChannels(source);
  const needle = (query.q || "").trim().toLowerCase();
  const group = (query.group || "").trim();
  const allNames: string[] = [];
  const seenNames = new Set<string>();
  for (const item of channels) {
    const name = item.group || "Other";
    if (seenNames.has(name)) continue;
    seenNames.add(name);
    allNames.push(name);
  }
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
  const groups = allNames;
  if (needle) {
    const limit = Math.min(80, Math.max(1, query.limit || 48));
    return {
      source,
      total: matched.length,
      groupTotal: groups.length,
      groups,
      sections: [{ name: "Results", total: matched.length, channels: matched.slice(offset, offset + limit).map(present) }],
    };
  }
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
  const page = countryOrder(order).slice(offset, offset + 12);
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
  if (source === "radio") {
    const rows = await radioGet(`/stations/byuuid/${id.slice("radio:".length)}`);
    const channel = rows.map(radioChannel).find((item) => item?.id === id) ?? null;
    if (!channel?.stream.startsWith("https://")) return null;
    return { id: channel.id, title: channel.title, group: channel.group, stream: channel.stream, kind: "radio" as const };
  }
  const channel = (await load(source)).find((item) => item.id === id);
  if (!channel?.stream.startsWith("https://")) return null;
  const audio = /\.(mp3|aac|ogg|m4a)(\?|$)/i.test(channel.stream);
  return { id: channel.id, title: channel.title, group: channel.group, stream: channel.stream, kind: audio ? "radio" as const : "tv" as const };
}
