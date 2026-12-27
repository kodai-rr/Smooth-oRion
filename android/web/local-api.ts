import { captionFromAudio, captionKeys } from "@/lib/captions";
import { eyePicture } from "@/lib/eye";
import { safetyPicture } from "@/lib/safety-feed";
import { isCatalogId, listChannels, resolveChannel, type CatalogSource } from "@/lib/iptv";
import { completeChat } from "@/lib/llm";
import { modelLabel, modelTier, PROVIDER_IDS, safeModel, safeProvider, type ProviderId } from "@/lib/models";
import { loadHeadlines } from "@/lib/news";
import { cachedUpdateStatus } from "@/lib/update-check";
import { allowedGifUrl, GIF_BYTES } from "@/lib/reaction";
import { skyFeed } from "@/lib/sky";
import { bump, emptyStats } from "@/lib/stats";
import type { SessionData } from "@/lib/types";
import { ADDRESS_SCHEME } from "@/lib/pqc-address";
import { parseReleaseFeed } from "@/lib/release-feed";
import { releaseAsset } from "@/lib/shell-host";
import { UPDATE_REPO, UPDATE_REPO_SLUG } from "@/lib/update-source";

let surface: "android" | "windows" = "android";

function storeName() {
  return surface === "windows" ? "smooth-orion-windows-session" : "smooth-orion-android-session";
}

type Bridge = {
  version?: () => string;
  openUrl?: (url: string) => void;
  beginInstall?: (url: string) => void;
  downloadUpdate?: (tag?: string) => void;
  restartToUpdate?: () => void;
  finishInstall?: () => void;
  platform?: () => string;
  httpGet?: (url: string) => string | Promise<string>;
  httpPost?: (url: string, body: string, contentType: string, authorization: string, apiKey: string) => string | Promise<string>;
  sessionLoad?: () => string | Promise<string>;
  sessionSave?: (body: string) => string | Promise<string>;
  sessionView?: () => string | Promise<string>;
  sessionPatch?: (body: string) => string | Promise<string>;
  modelReply?: (body: string) => string | Promise<string>;
  caption?: (audio: string, mime: string, lang: string) => string | Promise<string>;
  secretLoad?: (name: string) => string | Promise<string>;
  secretSave?: (name: string, body: string) => string | Promise<string>;
};

function bridge(): Bridge | null {
  const host = (window as Window & { SmoothOrion?: Bridge }).SmoothOrion;
  return host && typeof host === "object" ? host : null;
}

async function loadSession(): Promise<SessionData> {
  const host = bridge();
  if (host?.sessionLoad) {
    try {
      const raw = await host.sessionLoad();
      if (raw) {
        const parsed = JSON.parse(raw) as SessionData;
        if (parsed && typeof parsed === "object") return parsed;
      }
      const legacy = window.localStorage.getItem(storeName());
      if (legacy && host.sessionSave && await host.sessionSave(legacy) === "1") {
        window.localStorage.removeItem(storeName());
        return JSON.parse(legacy) as SessionData;
      }
    } catch {
      // The sealed session could not be read. The older copy is tried below.
    }
  }
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storeName()) || "{}") as SessionData;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveSession(data: SessionData) {
  const raw = JSON.stringify(data);
  const host = bridge();
  if (host?.sessionSave && await host.sessionSave(raw) === "1") {
    window.localStorage.removeItem(storeName());
    return;
  }
  window.localStorage.setItem(storeName(), raw);
}

function savedKey(data: SessionData, provider: ProviderId) {
  if (provider === "xai") return data.xaiApiKey?.trim() || "";
  return data.providerKeys?.[provider]?.trim() || "";
}

function present(data: SessionData) {
  const provider = safeProvider(data.provider);
  const model = safeModel(data.model, provider);
  const key = savedKey(data, provider);
  const keys = Object.fromEntries(PROVIDER_IDS.map((id) => [id, Boolean(savedKey(data, id))]));
  return {
    grok: Boolean(data.xaiApiKey?.trim()),
    grokSource: data.xaiApiKey?.trim() ? "saved" : null,
    provider,
    model,
    modelLabel: modelLabel(provider, model),
    tier: modelTier(provider, model),
    llm: Boolean(key),
    llmSource: key ? "saved" : null,
    keys,
    savedKeys: keys,
    xConfigured: Boolean(data.xClientId?.trim()),
    xSource: data.xClientId?.trim() ? "saved" : null,
    xConnected: Boolean(data.x?.accessToken && data.x.user),
    spotifyConfigured: Boolean(data.spotifyClientId?.trim() && data.spotifyClientSecret?.trim()),
    spotifySource: data.spotifyClientId?.trim() ? "saved" : null,
    spotifyConnected: Boolean(data.spotify?.accessToken && data.spotify.user),
    spotifyUser: data.spotify?.user ?? null,
    googleConnected: Boolean(data.google?.sub && data.google.email),
    googleUser: data.google
      ? {
          sub: data.google.sub,
          email: data.google.email,
          name: data.google.name,
          picture: data.google.picture,
          linkedAt: data.google.linkedAt,
        }
      : null,
    user: data.x?.user ?? null,
    posts: data.posts ?? [],
    stats: data.stats ?? emptyStats(),
    callbackUrl: `${location.origin}/api/x/callback`,
    spotifyCallbackUrl: `${location.origin}/api/spotify/callback`,
    googleCallbackUrl: `${location.origin}/api/google/callback`,
    grokBotConfigured: Boolean(data.grokWebhookUrl && data.grokWebhookToken),
    mcpEnabled: Boolean(data.mcpEnabled && data.mcpToken),
    mcpUrl: `${location.origin}/api/mcp`,
    notes: data.notes ?? [],
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function secret(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  const next = value.trim();
  if (next.length < 6 || next.length > max) return "";
  return next;
}

function sourceOf(value: string | null): CatalogSource {
  if (value === "org" || value === "radio" || value === "archive" || value === "commons") return value;
  return "free";
}

async function playlistOk(stream: string) {
  try {
    const response = await fetch(stream, { headers: { Range: "bytes=0-512" } });
    if (!response.ok && response.status !== 206) return false;
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type.startsWith("video/") || type.startsWith("audio/") || type.includes("mp4") || type.includes("webm") || type.includes("ogg")) return true;
    return (await response.text()).slice(0, 512).includes("#EXTM3U");
  } catch {
    return false;
  }
}

function newer(tag: string, current: string) {
  const rank = (value: string) => {
    const raw = value.replace(/^v/i, "");
    const dash = raw.indexOf("-");
    return {
      parts: (dash < 0 ? raw : raw.slice(0, dash)).split(".").map((part) => Number(part) || 0),
      pre: dash < 0 ? "" : raw.slice(dash + 1),
    };
  };
  const left = rank(tag);
  const right = rank(current);
  if (left.pre && !right.pre) return false;
  for (let index = 0; index < 3; index += 1) {
    if ((left.parts[index] ?? 0) !== (right.parts[index] ?? 0)) return (left.parts[index] ?? 0) > (right.parts[index] ?? 0);
  }
  if (!left.pre && right.pre) return true;
  return left.pre > right.pre;
}

async function releases() {
  const address = `${UPDATE_REPO}/releases.atom`;
  const host = bridge();
  const response = host && typeof host.httpGet === "function"
    ? unpack(await host.httpGet(address))
    : await fetch(address, { headers: { Accept: "application/atom+xml" } });
  if (!response.ok) throw new Error(response.status === 502 ? "Could not reach GitHub" : `GitHub returned ${response.status}`);
  return parseReleaseFeed(await response.text());
}

function sealedPhone() {
  const host = bridge();
  return surface === "android" && host?.sessionView ? host : null;
}

async function phoneView() {
  const host = sealedPhone();
  if (!host?.sessionView) return present({});
  try {
    const parsed = JSON.parse(await host.sessionView()) as ReturnType<typeof present>;
    return parsed && typeof parsed === "object" ? parsed : present({});
  } catch {
    return present({});
  }
}

async function phonePatch(body: string) {
  const host = sealedPhone();
  if (!host?.sessionPatch) return present({});
  try {
    const parsed = JSON.parse(await host.sessionPatch(body)) as ReturnType<typeof present>;
    return parsed && typeof parsed === "object" ? parsed : present({});
  } catch {
    return present({});
  }
}

async function handleApi(url: URL, init?: RequestInit) {
  const path = url.pathname;
  const method = (init?.method || "GET").toUpperCase();
  const phone = Boolean(sealedPhone());
  const data = phone ? {} : await loadSession();

  if (path === "/api/session" && method === "GET") return json(phone ? await phoneView() : present(data));
  if (path === "/api/spotify/now") {
    if (phone) {
      const view = await phoneView();
      return json({ connected: Boolean(view.spotifyConnected), playing: null, recent: [] });
    }
    return json({ connected: Boolean(data.spotify?.accessToken), playing: null, recent: [] });
  }
  if (path === "/api/x/logout" || path === "/api/spotify/logout" || path === "/api/google/logout") {
    const which = path.startsWith("/api/x") ? "x" : path.startsWith("/api/google") ? "google" : "spotify";
    if (phone) return json(await phonePatch(JSON.stringify({ logout: which })));
    if (which === "x") delete data.x;
    else if (which === "google") delete data.google;
    else delete data.spotify;
    await saveSession(data);
    return json(present(data));
  }
  if (path === "/api/settings" && method === "POST") {
    const body = await readJson(init);
    if (phone) return json(await phonePatch(JSON.stringify(body)));
    applySettings(data, body);
    await saveSession(data);
    return json(present(data));
  }
  if (path === "/api/news") {
    try {
      return json(await loadHeadlines());
    } catch {
      return json({ headlines: [], clusters: [], balance: [], sources: [] });
    }
  }
  if (path === "/api/stations") {
    const id = (url.searchParams.get("id") || "").trim();
    if (id) {
      if (!isCatalogId(id)) return json({ error: "Unknown channel." }, 404);
      const channel = await resolveChannel(id);
      if (!channel) return json({ error: "That channel is not in the public list." }, 404);
      if (url.searchParams.get("check") === "1") return json({ ...channel, playable: await playlistOk(channel.stream) });
      return json(channel);
    }
    const list = await listChannels(sourceOf(url.searchParams.get("source")), {
      q: url.searchParams.get("q") || "",
      group: url.searchParams.get("group") || "",
      offset: Number(url.searchParams.get("offset") || "0"),
      limit: Number(url.searchParams.get("limit") || "48"),
    });
    return json(list);
  }
  if (path === "/api/sky") {
    try { return json(await skyFeed()); } catch (error) { return json({ error: error instanceof Error ? error.message : "Sky is unavailable." }, 502); }
  }
  if (path === "/api/eye") {
    try { return json(await eyePicture(url.searchParams.get("box"))); } catch (error) { return json({ error: error instanceof Error ? error.message : "The eye is unavailable." }, 502); }
  }
  if (path === "/api/safety") {
    try { return json(await safetyPicture(false)); } catch { return json(await safetyPicture(true)); }
  }
  if (path === "/api/place") return json({ places: await places(url.searchParams.get("q") || "") });
  if (path === "/api/street") return json(await street(url));
  if (path === "/api/reactions") return json({ gifs: await gifs(url.searchParams.get("q") || "reaction") });
  if (path === "/api/tile") return tile(url);
  if (path === "/api/update" && method === "GET") {
    const force = url.searchParams.get("force") === "1";
    return json(await cachedUpdateStatus(() => updateStatus(), force));
  }
  if (path === "/api/update" && method === "POST") return installUpdate(init);
  if (path === "/api/grok" && method === "POST") return grok(data, init);
  if (path === "/api/captions" && method === "POST") return captions(data, init);
  if (path === "/api/x/connect" || path === "/api/spotify/connect" || path === "/api/google/connect") return signInPage();
  return json({ error: surface === "windows" ? "That action is not available in this app." : "That action is not available on this phone." }, 404);
}

function signInPage() {
  const where = surface === "windows" ? "on this computer" : "on this phone";
  const html = `<!DOCTYPE html><html><body style="background:#07131c;color:#e7f4fb;font-family:sans-serif;padding:24px"><p>X and Spotify sign-in call back to a registered studio address. Save the keys in Preferences. Rooms, live streams, sky, news, and the model work ${where}.</p></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html" } });
}

async function readJson(init?: RequestInit) {
  try {
    return JSON.parse(String(init?.body ?? "")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function applySettings(data: SessionData, body: Record<string, unknown>) {
  const provider = safeProvider(typeof body.provider === "string" ? body.provider : data.provider) as ProviderId;
  data.provider = provider;
  if (typeof body.model === "string") data.model = safeModel(body.model, provider);
  if (body.providerKey === null) {
    if (provider === "xai") delete data.xaiApiKey;
    else if (data.providerKeys) delete data.providerKeys[provider];
  } else if (typeof body.providerKey === "string") {
    const key = secret(body.providerKey, 400);
    if (key) {
      if (provider === "xai") data.xaiApiKey = key;
      else data.providerKeys = { ...data.providerKeys, [provider]: key };
    }
  }
  if (body.xClientId === null) delete data.xClientId;
  else if (typeof body.xClientId === "string" && secret(body.xClientId, 200)) data.xClientId = secret(body.xClientId, 200);
  if (body.xClientSecret === null) delete data.xClientSecret;
  else if (typeof body.xClientSecret === "string" && secret(body.xClientSecret, 300)) data.xClientSecret = secret(body.xClientSecret, 300);
  if (body.spotifyClientId === null) delete data.spotifyClientId;
  else if (typeof body.spotifyClientId === "string" && secret(body.spotifyClientId, 200)) data.spotifyClientId = secret(body.spotifyClientId, 200);
  if (body.spotifyClientSecret === null) delete data.spotifyClientSecret;
  else if (typeof body.spotifyClientSecret === "string" && secret(body.spotifyClientSecret, 300)) data.spotifyClientSecret = secret(body.spotifyClientSecret, 300);
}

async function updateStatus() {
  const host = bridge();
  const current = host && typeof host.version === "function" ? host.version() : "1.0.5";
  try {
    const list = await releases();
    const latest = list.find((item) => newer(item.tag, current)) ?? null;
    return { current, latest, releases: list.slice(0, 5), updateAvailable: Boolean(latest), repo: UPDATE_REPO, scheme: ADDRESS_SCHEME };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "";
    const message = !raw || raw === "fetch failed" || raw === "Failed to fetch" ? "Could not reach GitHub" : raw;
    return { current, latest: null, releases: [], updateAvailable: false, error: message, repo: UPDATE_REPO, scheme: ADDRESS_SCHEME };
  }
}

async function installUpdate(init?: RequestInit) {
  const body = await readJson(init);
  const action = body.action === "restart" ? "restart" : "download";
  const tag = typeof body.tag === "string" ? body.tag : "";
  const host = bridge();
  if (surface === "windows") {
    const platform = host && typeof host.platform === "function" ? host.platform() : "";
    if (platform !== "windows") return json({ error: "This install is for Windows only." }, 400);
    if (action === "restart") {
      if (host && typeof host.restartToUpdate === "function") {
        host.restartToUpdate();
        return json({ started: true, log: "Closing Smooth Orion to install the update. It will open again." });
      }
      return json({ error: "This install cannot apply updates itself." }, 400);
    }
    if (host && typeof host.downloadUpdate === "function") {
      host.downloadUpdate(tag);
      return json({ started: true, log: tag ? `Downloading ${tag}.` : "Downloading the update." });
    }
    return json({ error: "This install cannot apply updates itself." }, 400);
  }
  const platform = "android";
  if (action === "restart") {
    if (host && typeof host.finishInstall === "function") {
      host.finishInstall();
      return json({ started: true, log: "Android will ask you to allow the install." });
    }
    return json({ error: "This install cannot apply updates itself." }, 400);
  }
  const version = tag.replace(/^v/, "");
  const file = /^v\d+\.\d+\.\d+$/.test(tag) ? releaseAsset(platform, version) : "";
  const url = file ? `${UPDATE_REPO}/releases/download/${tag}/${file}` : "";
  if (!url) return json({ error: "That release has no package for this system." }, 400);
  if (!host || typeof host.beginInstall !== "function") {
    if (host && typeof host.openUrl === "function") host.openUrl(url);
    return json({ error: "This install cannot apply updates itself. The package download was opened instead." }, 400);
  }
  try {
    host.beginInstall(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The update did not apply.";
    return json({ error: message }, 500);
  }
  return json({ started: true, log: "Downloading the update." });
}

async function captions(data: SessionData, init?: RequestInit) {
  const body = init?.body;
  if (sealedPhone()) {
    if (!(body instanceof FormData)) return json({ error: "That clip is the wrong size." }, 400);
    const file = body.get("audio");
    const lang = String(body.get("lang") || "orig");
    if (!(file instanceof Blob) || file.size < 800 || file.size > 500_000) return json({ error: "That clip is the wrong size." }, 400);
    const host = bridge();
    if (!host?.caption) return json({ error: "Captions need a Groq, OpenAI, or Gemini key in Preferences." }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    try {
      const parsed = JSON.parse(await host.caption(btoa(binary), file.type || "audio/webm", lang)) as { error?: string; status?: number; text?: string; heard?: string };
      if (parsed.error) return json({ error: parsed.error }, parsed.status || 502);
      return json(parsed);
    } catch {
      return json({ error: "Captions failed." }, 502);
    }
  }
  if (!(body instanceof FormData)) return json({ error: "That clip is the wrong size." }, 400);
  const file = body.get("audio");
  const lang = String(body.get("lang") || "orig");
  if (!(file instanceof Blob) || file.size < 800 || file.size > 500_000) return json({ error: "That clip is the wrong size." }, 400);
  try {
    const line = await captionFromAudio(captionKeys(data, () => ""), new Uint8Array(await file.arrayBuffer()), file.type || "audio/webm", lang);
    return json(line);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Captions failed.";
    return json({ error: message }, message.includes("key in Preferences") ? 400 : 502);
  }
}

async function grok(data: SessionData, init?: RequestInit) {
  const body = await readJson(init);
  if (sealedPhone()) {
    const host = bridge();
    if (!host?.modelReply) return json({ error: "That model action is not available on this phone." }, 400);
    try {
      const parsed = JSON.parse(await host.modelReply(JSON.stringify(body))) as { error?: string; status?: number; text?: string };
      if (parsed.error) return json({ error: parsed.error }, parsed.status || 502);
      return json({ text: parsed.text || "" });
    } catch {
      return json({ error: "The model failed." }, 502);
    }
  }
  const provider = safeProvider(data.provider);
  const call = { provider, apiKey: savedKey(data, provider), model: safeModel(data.model, provider) };
  if (!call.apiKey) return json({ error: "Add an API key for this model in Preferences. X does not need to be connected." }, 400);
  if (body.mode !== "standin") return json({ error: surface === "windows" ? "That model action is not available in this app." : "That model action is not available on this phone." }, 400);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 24) : "";
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const turns = messages.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const role = (item as { role?: string }).role;
    const content = (item as { content?: string }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return [];
    return [{ role, content: content.trim() }];
  });
  if (!name || !turns.length) return json({ error: "Send the chat so far before asking for a reply." }, 400);
  try {
    const text = (await completeChat(call, [
      { role: "system", content: `You are ${name} in a live chat. Write the next message as ${name} only. First person, one short reply, plain text.` },
      ...turns,
    ])).replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) return json({ error: "The model returned an empty reply." }, 502);
    bump(data, "replies");
    await saveSession(data);
    return json({ text });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "The model failed." }, 502);
  }
}

async function places(query: string) {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`);
  if (!response.ok) return [];
  const payload = await response.json() as { features?: { geometry?: { coordinates?: number[] }; properties?: { name?: string; city?: string; state?: string; country?: string } }[] };
  return (payload.features ?? []).flatMap((feature) => {
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    const props = feature.properties ?? {};
    const detail = [props.city, props.state, props.country].filter((part) => part && part !== props.name).join(", ");
    if (!props.name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [{ name: props.name, detail: detail || props.name, lat, lon }];
  });
}

async function street(url: URL) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: "soon" };
  const host = bridge();
  if (!host || typeof host.httpPost !== "function") return { status: "soon" };
  const packed = await host.httpPost(
    "https://api.kartaview.org/1.0/list/nearby-photos/",
    `lat=${lat.toFixed(5)}&lng=${lon.toFixed(5)}&radius=400&page=1&ipp=3`,
    "application/x-www-form-urlencoded",
    "",
    "",
  );
  const response = unpack(packed);
  if (!response.ok) return { status: "soon" };
  const payload = await response.json() as { currentPageItems?: { lth_name?: string; shot_date?: string; lat?: string; lng?: string }[] };
  const item = payload.currentPageItems?.[0];
  const name = item?.lth_name || "";
  const slash = name.indexOf("/");
  if (!item || slash < 1) return { status: "soon" };
  return {
    status: "ready",
    image: `https://${name.slice(0, slash)}.openstreetcam.org/${name.slice(slash + 1)}`,
    shot: item.shot_date || "",
    lat: Number(item.lat),
    lon: Number(item.lng),
    credit: "KartaView contributors, CC BY-SA",
  };
}

async function gifs(query: string) {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 40) || "reaction";
  const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrnamespace", "6");
  endpoint.searchParams.set("gsrsearch", `${q} filemime:image/gif`);
  endpoint.searchParams.set("gsrlimit", "12");
  endpoint.searchParams.set("prop", "imageinfo");
  endpoint.searchParams.set("iiprop", "url|mime|size");
  endpoint.searchParams.set("format", "json");
  const response = await fetch(endpoint);
  if (!response.ok) return [];
  const payload = await response.json() as { query?: { pages?: Record<string, { title?: string; imageinfo?: { url?: string; mime?: string; size?: number }[] }> } };
  return Object.values(payload.query?.pages ?? {}).flatMap((page) => {
    const info = page.imageinfo?.[0];
    if (!info?.url || info.mime !== "image/gif" || (info.size || 0) > GIF_BYTES) return [];
    const clean = allowedGifUrl(info.url.split("?")[0]);
    return clean ? [{ url: clean, label: (page.title || "GIF").replace(/^File:/, "").slice(0, 60), source: "Wikimedia" }] : [];
  }).slice(0, 18);
}

async function tile(url: URL) {
  const kind = url.searchParams.get("kind");
  const z = Number(url.searchParams.get("z"));
  const x = Number(url.searchParams.get("x"));
  const y = Number(url.searchParams.get("y"));
  const span = 2 ** z;
  if ((kind !== "street" && kind !== "satellite") || !Number.isInteger(z) || z < 0 || z > 18 || x < 0 || y < 0 || x >= span || y >= span) {
    return new Response(null, { status: 400 });
  }
  const primary = kind === "street"
    ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`
    : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const response = await fetch(primary);
  if (response.ok) return response;
  return fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
}

function unpack(packed: string) {
  const first = packed.indexOf("\n");
  const second = packed.indexOf("\n", first + 1);
  const status = Number(packed.slice(0, first)) || 502;
  const type = packed.slice(first + 1, second) || "application/octet-stream";
  const binary = Uint8Array.from(atob(packed.slice(second + 1)), (char) => char.charCodeAt(0));
  return new Response(binary, { status, headers: { "Content-Type": type } });
}

async function posted(url: string, init?: RequestInit) {
  const host = bridge();
  if (!host || typeof host.httpPost !== "function") return fetch(url, init);
  const headers = new Headers(init?.headers);
  const body = typeof init?.body === "string" ? init.body : "";
  const phone = surface === "android";
  return unpack(await host.httpPost(url, body, headers.get("content-type") || "application/json", phone ? "" : headers.get("authorization") || "", phone ? "" : headers.get("x-api-key") || ""));
}

export function installLocalApi(next: "android" | "windows" = "android") {
  surface = next;
  const native = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, location.origin);
    if (url.origin === location.origin && url.pathname.startsWith("/api/")) return handleApi(url, init);
    const method = (init?.method || "GET").toUpperCase();
    if (url.protocol === "https:" && method === "POST") return posted(url.href, init);
    return native(input, init);
  };
}
