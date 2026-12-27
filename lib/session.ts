import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { readSession, removeSession, writeSession } from "./store";
import type { GoogleAccount, PublicSession, SessionData } from "./types";
import { googleCallbackPath } from "./google-oauth";
import { emptyStats } from "./stats";
import { envKeyName, modelLabel, modelTier, PROVIDER_IDS, safeModel, safeProvider, type ProviderId } from "./models";
import { rememberClient } from "./pqc-keyring";

const COOKIE = "kodai_sid";
const MAX_AGE = 60 * 60 * 24 * 30;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const tails = new Map<string, Promise<unknown>>();

export function sessionCookie(id: string) {
  const secure = process.env.NODE_ENV === "production";
  return {
    name: secure ? `__Host-${COOKIE}` : COOKIE,
    value: id,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure,
      path: "/",
      maxAge: MAX_AGE,
    },
  };
}

export type Creds = {
  xaiApiKey: string;
  xClientId: string;
  xClientSecret: string;
  spotifyClientId: string;
  spotifyClientSecret: string;
  provider: ProviderId;
  model: string;
  apiKey: string;
  secrets: string[];
};

export type SessionHandle = {
  id: string;
  data: SessionData;
  save: (next?: SessionData) => Promise<void>;
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function savedProviderKey(data: SessionData, provider: ProviderId) {
  if (provider === "xai") return data.xaiApiKey?.trim() || "";
  return data.providerKeys?.[provider]?.trim() || "";
}

export function credentials(data: SessionData): Creds {
  const provider = safeProvider(data.provider);
  const savedKey = savedProviderKey(data, provider);
  const savedId = data.xClientId?.trim() || "";
  const savedSecret = data.xClientSecret?.trim() || "";
  const savedSpotify = data.spotifyClientId?.trim() || "";
  const savedSpotifySecret = data.spotifyClientSecret?.trim() || "";
  const xaiApiKey = data.xaiApiKey?.trim() || env("XAI_API_KEY");
  const apiKey = savedKey || env(envKeyName(provider));
  const secrets = [xaiApiKey, apiKey, ...PROVIDER_IDS.map((id) => savedProviderKey(data, id) || env(envKeyName(id)))].filter(
    (value, index, all) => value.length >= 6 && all.indexOf(value) === index,
  );
  return {
    xaiApiKey,
    xClientId: savedId || env("X_CLIENT_ID"),
    xClientSecret: savedSecret || env("X_CLIENT_SECRET"),
    spotifyClientId: savedSpotify || env("SPOTIFY_CLIENT_ID"),
    spotifyClientSecret: savedSpotifySecret || env("SPOTIFY_CLIENT_SECRET"),
    provider,
    model: safeModel(data.model, provider),
    apiKey,
    secrets,
  };
}

export function present(data: SessionData, origin: string): PublicSession {
  const creds = credentials(data);
  const savedKey = Boolean(savedProviderKey(data, creds.provider));
  const savedId = Boolean(data.xClientId?.trim());
  const savedSpotify = Boolean(data.spotifyClientId?.trim());
  const keys = Object.fromEntries(
    PROVIDER_IDS.map((id) => [id, Boolean(savedProviderKey(data, id) || env(envKeyName(id)))]),
  );
  return {
    grok: Boolean(creds.xaiApiKey),
    grokSource: data.xaiApiKey?.trim() ? "saved" : creds.xaiApiKey ? "environment" : null,
    provider: creds.provider,
    model: creds.model,
    modelLabel: modelLabel(creds.provider, creds.model),
    tier: modelTier(creds.provider, creds.model),
    llm: Boolean(creds.apiKey),
    llmSource: savedKey ? "saved" : creds.apiKey ? "environment" : null,
    keys,
    savedKeys: Object.fromEntries(PROVIDER_IDS.map((id) => [id, Boolean(savedProviderKey(data, id))])),
    xConfigured: Boolean(creds.xClientId),
    xSource: savedId ? "saved" : creds.xClientId ? "environment" : null,
    xConnected: Boolean(data.x?.accessToken && data.x.user),
    spotifyConfigured: Boolean(creds.spotifyClientId && creds.spotifyClientSecret),
    spotifySource: savedSpotify ? "saved" : creds.spotifyClientId ? "environment" : null,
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
        } satisfies GoogleAccount
      : null,
    user: data.x?.user ?? null,
    posts: data.posts ?? [],
    stats: data.stats ?? emptyStats(),
    callbackUrl: `${origin}/api/x/callback`,
    spotifyCallbackUrl: `${origin}/api/spotify/callback`,
    googleCallbackUrl: `${origin}${googleCallbackPath()}`,
    grokBotConfigured: Boolean(data.grokWebhookUrl && data.grokWebhookToken),
    mcpEnabled: Boolean(data.mcpEnabled && data.mcpToken),
    mcpUrl: `${origin}/api/mcp`,
    notes: data.notes ?? [],
  };
}

function safeId(value: string | undefined) {
  return value && /^[a-f0-9]{32}$/.test(value) ? value : null;
}

function lock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(id, settled);
  return run.finally(() => {
    if (tails.get(id) === settled) tails.delete(id);
  });
}

async function readCookieId() {
  const jar = await cookies();
  return safeId(jar.get(COOKIE)?.value) || safeId(jar.get(`__Host-${COOKIE}`)?.value);
}

export async function getSession(): Promise<SessionHandle> {
  const jar = await cookies();
  let id = await readCookieId();
  if (!id) {
    id = randomBytes(16).toString("hex");
    const cookie = sessionCookie(id);
    jar.set(cookie.name, cookie.value, cookie.options);
  }
  const data = (await readSession(id)) ?? {};
  const handle: SessionHandle = {
    id,
    data,
    save: (next?: SessionData) => writeSession(id, next ?? handle.data),
  };
  return handle;
}

export async function withSession<T>(fn: (session: SessionHandle) => Promise<T>) {
  const session = await getSession();
  return lock(session.id, async () => {
    session.data = (await readSession(session.id)) ?? {};
    return fn(session);
  });
}

export async function rotateSession(data: SessionData) {
  const jar = await cookies();
  const current = await readCookieId();
  const nextId = randomBytes(16).toString("hex");
  await writeSession(nextId, data);
  const cookie = sessionCookie(nextId);
  jar.set(cookie.name, cookie.value, cookie.options);
  if (current && current !== nextId) await removeSession(current);
  return cookie;
}

function localOrigin(request: Request) {
  const requestUrl = new URL(request.url);
  const candidates = [request.headers.get("host")?.trim(), requestUrl.host];
  for (const host of candidates) {
    if (!host) continue;
    try {
      const parsed = new URL(`${requestUrl.protocol}//${host}`);
      if (!LOCAL_HOSTS.has(parsed.hostname)) continue;
      const protocol = requestUrl.protocol === "https:" ? "https:" : "http:";
      return `${protocol}//${parsed.host}`;
    } catch {
      continue;
    }
  }
  return null;
}

export function originFrom(request: Request) {
  rememberClient(request);
  // Stay on the host and port that set the session cookie. APP_URL can point at
  // a different local server, which drops the cookie and renders a broken page.
  const local = localOrigin(request);
  if (local) return local;

  const configured = env("APP_URL").replace(/\/$/, "");
  if (!configured) throw new Error("Set APP_URL before connecting accounts on this host.");
  const url = new URL(configured);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("APP_URL must be http or https.");
  }
  return url.origin;
}
