export type PublicChannel = {
  id: string;
  title: string;
  group: string;
  country: string;
  logo: string;
  stream: string;
};

const UA = { "User-Agent": "SmoothOrion/1.0 (Live Streams public media)" };
const TTL = 15 * 60 * 1000;
const ARCHIVE_ID = /^[A-Za-z0-9][A-Za-z0-9._@+-]{0,160}$/;
const COMMONS_ID = /^[0-9]{1,16}$/;

type Cache = { at: number; channels: PublicChannel[] };
const cache = new Map<string, Cache>();

const ARCHIVE_LANES: { group: string; query: string; trustCollection?: boolean; rows?: number }[] = [
  { group: "Classic cartoons", query: "collection:classic_cartoons AND mediatype:movies", trustCollection: true, rows: 80 },
  { group: "More cartoons", query: "collection:animationandcartoons AND mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1940]", rows: 72 },
  { group: "Silent films", query: "collection:silent_films AND mediatype:movies AND licenseurl:*publicdomain*", rows: 72 },
  { group: "Feature films", query: "collection:feature_films AND mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1930]", rows: 72 },
  { group: "Comedy", query: "collection:Comedy_Films AND mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1930]", rows: 72 },
  { group: "Film noir", query: "collection:Film_Noir AND mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1930]" },
  { group: "Science fiction and horror", query: "collection:SciFi_Horror AND mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1930]" },
  { group: "Documentaries", query: "collection:prelinger AND mediatype:movies", trustCollection: true, rows: 72 },
  { group: "Government films", query: "collection:FedFlix AND mediatype:movies", trustCollection: true, rows: 72 },
  { group: "NASA films", query: "collection:nasa AND mediatype:movies AND year:[* TO 1995]", trustCollection: true, rows: 48 },
  { group: "Computer Chronicles", query: "collection:computerchronicles AND mediatype:movies", trustCollection: true, rows: 48 },
  { group: "Classic television", query: "collection:classic_tv AND mediatype:movies AND licenseurl:*publicdomain*", rows: 48 },
  { group: "Japanese animation", query: "mediatype:movies AND licenseurl:*publicdomain* AND year:[* TO 1950] AND (title:momotaro OR title:namakura OR title:ofuji OR title:norakuro OR title:urashima OR title:manga)", rows: 36 },
  { group: "Open movies", query: "collection:opensource_movies AND mediatype:movies AND (title:\"big buck bunny\" OR title:sintel OR title:\"elephants dream\" OR title:\"tears of steel\" OR title:caminandes OR title:\"sprite fright\" OR title:\"coffee run\" OR title:\"cosmos laundromat\" OR title:\"agent 327\" OR title:\"glass half\" OR title:\"wing it\" OR (title:charge AND (creator:blender OR creator:\"blender foundation\" OR creator:\"blender institute\")))", rows: 48 },
];

const COMMONS_LANES: { group: string; category?: string; search?: string; japanSearch?: boolean }[] = [
  { group: "Animated shorts", category: "Category:Animated short films" },
  { group: "Japanese animation", category: "Category:Animated films of Japan" },
  { group: "Japanese animation", search: "Momotaro OR Namakura OR Urashima OR Norakuro OR Ofuji filetype:video", japanSearch: true },
];

export function publicLicenseOk(license: string, trustEmpty = false) {
  const value = license.trim().toLowerCase();
  if (!value) return trustEmpty;
  if (/nc|nd|noncommercial|non-commercial|noderiv|no derivatives|all rights reserved|copyright/.test(value) && !/public domain/.test(value)) return false;
  return /public domain|cc0|cc zero|pd-|creativecommons\.org\/(?:licenses\/)?publicdomain|creativecommons\.org\/licenses\/zero|creativecommons\.org\/licenses\/by\/|creativecommons\.org\/licenses\/by-sa\/|^cc by|^cc-by/.test(value);
}

export function isPublicMediaId(value: string) {
  if (value.startsWith("archive:")) return ARCHIVE_ID.test(value.slice("archive:".length));
  if (value.startsWith("commons:")) return COMMONS_ID.test(value.slice("commons:".length));
  return false;
}

function cleanTitle(value: string) {
  return value.replace(/^File:/, "").replace(/\.(webm|ogv|ogg|mp4)$/i, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function skipTitle(value: string) {
  return /dvdrip|webrip|hdrip|x264|drive.?in|camrip|hdcam|\bdvd\b|\bmkv\b|bluray|blu-ray|legendado|\.zip\b|interview|quran|قرآن|pbs kids|playlist|love songs/i.test(value);
}

const OPEN_MOVIE_TITLE = /big buck bunny|elephants dream|\bsintel\b|tears of steel|caminandes|sprite fright|coffee run|cosmos laundromat|agent 327|glass half|wing it/i;

/** Keep Open movies to freely licensed Blender and related open films. Archive public-domain marks on this collection are often wrong. */
export function openMovieOk(title: string, creator = "") {
  const value = `${title} ${creator}`;
  if (/precure|thomas(?: and friends)?|duel masters|transfer charge|phone to phone|this charge to be provided/i.test(value)) return false;
  if (OPEN_MOVIE_TITLE.test(title)) return true;
  return /\bcharge\b/i.test(title) && /blender/i.test(creator);
}

async function getJson(url: string) {
  const response = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!response.ok) return null;
  return response.json();
}

function commonsUrl(url: string) {
  try {
    const next = new URL(url);
    next.search = "";
    return next.toString();
  } catch {
    return "";
  }
}

function commonsLicense(meta: Record<string, { value?: string }> | undefined) {
  const shortName = meta?.LicenseShortName?.value || "";
  const licenseUrl = meta?.LicenseUrl?.value || "";
  return `${shortName} ${licenseUrl}`.trim();
}

async function commonsPages(params: Record<string, string>) {
  const pages: Record<string, unknown>[] = [];
  let cont: Record<string, string> = {};
  for (let hop = 0; hop < 6; hop += 1) {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.search = new URLSearchParams({
      action: "query",
      format: "json",
      origin: "*",
      prop: "imageinfo",
      iiprop: "url|mime|size|extmetadata",
      iiextmetadatafilter: "LicenseShortName|LicenseUrl",
      ...params,
      ...cont,
    }).toString();
    const body = await getJson(url.toString()) as { query?: { pages?: Record<string, Record<string, unknown>> }; continue?: Record<string, string> } | null;
    const batch = Object.values(body?.query?.pages || {});
    pages.push(...batch);
    if (!body?.continue) break;
    cont = body.continue;
  }
  return pages;
}

function commonsChannel(page: Record<string, unknown>, group: string, japanSearch = false): PublicChannel | null {
  const pageid = typeof page.pageid === "number" ? String(page.pageid) : "";
  const title = typeof page.title === "string" ? page.title : "";
  const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] as Record<string, unknown> : null;
  const mime = typeof info?.mime === "string" ? info.mime : "";
  const stream = commonsUrl(typeof info?.url === "string" ? info.url : "");
  const license = commonsLicense(info?.extmetadata as Record<string, { value?: string }> | undefined);
  const videoFile = /^video\//.test(mime) || mime === "application/ogg" || /\.(webm|ogv|ogg|mp4)(\?|$)/i.test(stream);
  if (!COMMONS_ID.test(pageid) || !videoFile || !stream.startsWith("https://upload.wikimedia.org/")) return null;
  if (!publicLicenseOk(license)) return null;
  if (skipTitle(title)) return null;
  if (japanSearch && !/japan|momotar|namakura|urashima|norakuro|ofuji|murata|k[oō]uchi|anime|tanuki|yamamoto|ogino/i.test(title)) return null;
  return {
    id: `commons:${pageid}`,
    title: cleanTitle(title) || "Animated short",
    group,
    country: "Wikimedia Commons",
    logo: "",
    stream,
  };
}

async function commonsSubcats(category: string) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    list: "categorymembers",
    cmtitle: category,
    cmtype: "subcat",
    cmlimit: "50",
  }).toString();
  const body = await getJson(url.toString()) as { query?: { categorymembers?: { title?: string }[] } } | null;
  return (body?.query?.categorymembers || []).map((item) => item.title || "").filter((title) => title.startsWith("Category:"));
}

async function commonsTree(root: string) {
  const pages: Record<string, unknown>[] = [];
  const queue = [root];
  const seen = new Set<string>();
  while (queue.length && seen.size < 36) {
    const category = queue.shift() || "";
    if (!category || seen.has(category)) continue;
    seen.add(category);
    pages.push(...await commonsPages({ generator: "categorymembers", gcmtitle: category, gcmtype: "file", gcmlimit: "50" }));
    if (/japan|anime films/i.test(category)) {
      for (const sub of await commonsSubcats(category)) {
        if (!seen.has(sub)) queue.push(sub);
      }
    }
  }
  return pages;
}

async function loadCommons() {
  const hit = cache.get("commons");
  if (hit && Date.now() - hit.at < TTL) return hit.channels;
  const seen = new Set<string>();
  const channels: PublicChannel[] = [];
  for (const lane of COMMONS_LANES) {
    const pages = lane.category
      ? (lane.group === "Japanese animation" ? await commonsTree(lane.category) : await commonsPages({ generator: "categorymembers", gcmtitle: lane.category, gcmtype: "file", gcmlimit: "50" }))
      : await commonsPages({ generator: "search", gsrsearch: lane.search || "", gsrnamespace: "6", gsrlimit: "20" });
    for (const page of pages) {
      const channel = commonsChannel(page, lane.group, Boolean(lane.japanSearch));
      if (!channel || seen.has(channel.id)) continue;
      seen.add(channel.id);
      channels.push(channel);
    }
  }
  cache.set("commons", { at: Date.now(), channels });
  return channels;
}

async function archiveSearch(query: string, rows = 36) {
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(query)}&fl[]=identifier&fl[]=title&fl[]=licenseurl&fl[]=year&fl[]=creator&rows=${rows}&page=1&output=json`;
  const body = await getJson(url) as { response?: { docs?: { identifier?: string; title?: string; licenseurl?: string; year?: string | number; creator?: string | string[] }[] } } | null;
  return Array.isArray(body?.response?.docs) ? body.response.docs : [];
}

function creatorOf(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.join(" ") : String(value || "");
}

async function loadArchive() {
  const hit = cache.get("archive");
  if (hit && Date.now() - hit.at < TTL) return hit.channels;
  const seen = new Set<string>();
  const channels: PublicChannel[] = [];
  for (const lane of ARCHIVE_LANES) {
    const docs = await archiveSearch(lane.query, lane.rows || 36);
    for (const doc of docs) {
      const identifier = typeof doc.identifier === "string" ? doc.identifier : "";
      const title = typeof doc.title === "string" ? doc.title : identifier;
      const license = typeof doc.licenseurl === "string" ? doc.licenseurl : "";
      if (!ARCHIVE_ID.test(identifier) || seen.has(identifier) || skipTitle(`${identifier} ${title}`)) continue;
      if (!publicLicenseOk(license, Boolean(lane.trustCollection))) continue;
      if (lane.group === "Open movies" && !openMovieOk(title, creatorOf(doc.creator))) continue;
      const year = Number(doc.year);
      if (lane.group === "Silent films" && Number.isFinite(year) && year > 1930) continue;
      if ((lane.group === "Feature films" || lane.group === "Comedy" || lane.group === "Film noir" || lane.group === "Science fiction and horror") && (!Number.isFinite(year) || year > 1930)) continue;
      if (lane.group === "Open movies" && !(await resolveArchiveStream(identifier))) continue;
      seen.add(identifier);
      channels.push({
        id: `archive:${identifier}`,
        title: cleanTitle(title) || identifier,
        group: lane.group,
        country: "Internet Archive",
        logo: "",
        stream: "",
      });
    }
  }
  cache.set("archive", { at: Date.now(), channels });
  return channels;
}

function pickArchiveFile(files: { name?: string; format?: string; size?: string }[]) {
  const playable = files.filter((file) => /\.(mp4|webm|ogv)$/i.test(file.name || ""));
  const ranked = playable.sort((a, b) => {
    const score = (file: { name?: string; format?: string; size?: string }) => {
      const name = `${file.name || ""} ${file.format || ""}`.toLowerCase();
      const size = Number(file.size) || 0;
      let value = 0;
      if (name.includes("512kb") || name.includes("h.264") || name.includes("mpeg4")) value += 40;
      if (name.endsWith(".mp4") || name.includes(".mp4")) value += 20;
      if (size > 0 && size < 400_000_000) value += 10;
      if (name.includes("512kb")) value += 8;
      return value;
    };
    return score(b) - score(a);
  });
  return ranked[0]?.name || "";
}

export async function resolveArchiveStream(identifier: string) {
  if (!ARCHIVE_ID.test(identifier)) return "";
  const body = await getJson(`https://archive.org/metadata/${encodeURIComponent(identifier)}`) as {
    metadata?: { licenseurl?: string; collection?: string | string[] };
    files?: { name?: string; format?: string; size?: string }[];
  } | null;
  if (!body) return "";
  const collections = Array.isArray(body.metadata?.collection) ? body.metadata?.collection.join(" ") : String(body.metadata?.collection || "");
  const trusted = /classic_cartoons|prelinger|FedFlix|nasa|computerchronicles/i.test(collections);
  if (!publicLicenseOk(String(body.metadata?.licenseurl || ""), trusted)) return "";
  const name = pickArchiveFile(Array.isArray(body.files) ? body.files : []);
  if (!name) return "";
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${name.split("/").map(encodeURIComponent).join("/")}`;
}

export async function listPublicMedia(source: "archive" | "commons") {
  return source === "archive" ? loadArchive() : loadCommons();
}

export async function resolvePublicMedia(id: string) {
  if (!isPublicMediaId(id)) return null;
  if (id.startsWith("commons:")) {
    const channel = (await loadCommons()).find((item) => item.id === id);
    if (!channel?.stream.startsWith("https://")) return null;
    return { id: channel.id, title: channel.title, group: channel.group, stream: channel.stream, kind: "tv" as const };
  }
  const identifier = id.slice("archive:".length);
  const listed = (await loadArchive()).find((item) => item.id === id);
  const stream = await resolveArchiveStream(identifier);
  if (!stream.startsWith("https://")) return null;
  return {
    id,
    title: listed?.title || identifier,
    group: listed?.group || "Internet Archive",
    stream,
    kind: "tv" as const,
  };
}

export async function publicStreamOk(stream: string) {
  try {
    const response = await fetch(stream, {
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: { Range: "bytes=0-64", ...UA },
    });
    if (!response.ok && response.status !== 206) return false;
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type.includes("mpegurl") || type.includes("text/plain") || type.includes("application/vnd.apple.mpegurl")) {
      return (await response.text()).includes("#EXTM3U");
    }
    return type.startsWith("video/") || type.startsWith("audio/") || type.includes("octet-stream") || type.includes("mp4") || type.includes("webm");
  } catch {
    return false;
  }
}
