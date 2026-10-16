import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { readSession, removeSession, writeSession } from "./store";
import type { PublicSession, SessionData } from "./types";
import { emptyStats } from "./stats";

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
  model: string;
};

export type SessionHandle = {
  id: string;
  data: SessionData;
  save: (next?: SessionData) => Promise<void>;
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function safeModel(value: string) {
  return /^[A-Za-z0-9._:-]{1,64}$/.test(value) ? value : "grok-4.7";
}

export function credentials(data: SessionData): Creds {
  const savedKey = data.xaiApiKey?.trim() || "";
  const savedId = data.xClientId?.trim() || "";
  const savedSecret = data.xClientSecret?.trim() || "";
  const savedSpotify = data.spotifyClientId?.trim() || "";
  const savedSpotifySecret = data.spotifyClientSecret?.trim() || "";
  return {
    xaiApiKey: savedKey || env("XAI_API_KEY"),
    xClientId: savedId || env("X_CLIENT_ID"),
    xClientSecret: savedSecret || env("X_CLIENT_SECRET"),
    spotifyClientId: savedSpotify || env("SPOTIFY_CLIENT_ID"),
    spotifyClientSecret: savedSpotifySecret || env("SPOTIFY_CLIENT_SECRET"),
    model: safeModel(data.model?.trim() || env("GROK_MODEL") || "grok-4.7"),
  };
}

export function present(data: SessionData, origin: string): PublicSession {
  const creds = credentials(data);
  const savedKey = Boolean(data.xaiApiKey?.trim());
  const savedId = Boolean(data.xClientId?.trim());
  const savedSpotify = Boolean(data.spotifyClientId?.trim());
  return {
    grok: Boolean(creds.xaiApiKey),
    grokSource: savedKey ? "saved" : creds.xaiApiKey ? "environment" : null,
    xConfigured: Boolean(creds.xClientId),
    xSource: savedId ? "saved" : creds.xClientId ? "environment" : null,
    xConnected: Boolean(data.x?.accessToken && data.x.user),
    spotifyConfigured: Boolean(creds.spotifyClientId && creds.spotifyClientSecret),
    spotifySource: savedSpotify ? "saved" : creds.spotifyClientId ? "environment" : null,
    spotifyConnected: Boolean(data.spotify?.accessToken && data.spotify.user),
    spotifyUser: data.spotify?.user ?? null,
    user: data.x?.user ?? null,
    posts: data.posts ?? [],
    stats: data.stats ?? emptyStats(),
    model: creds.model,
    callbackUrl: `${origin}/api/x/callback`,
    spotifyCallbackUrl: `${origin}/api/spotify/callback`,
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
