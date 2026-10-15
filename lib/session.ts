import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { cookies } from "next/headers";
import type { PublicSession, SessionData } from "./types";
import { emptyStats } from "./stats";

const COOKIE = "kodai_sid";
const DIR = path.join(process.cwd(), "data", "sessions");
const MAGIC = Buffer.from("KD1");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const tails = new Map<string, Promise<unknown>>();
let derived: { secret: string; key: Buffer } | null = null;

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
      maxAge: 60 * 60 * 24 * 30,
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

function secretKey() {
  const secret = env("SESSION_SECRET");
  if (secret.length < 16) {
    throw new Error("Set SESSION_SECRET to at least 16 characters.");
  }
  if (derived?.secret === secret) return derived.key;
  const key = scryptSync(secret, "kodai-x-grok-v1", 32);
  derived = { secret, key };
  return key;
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

function parseSession(raw: string): SessionData {
  try {
    const parsed = JSON.parse(raw, (key, value) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
      return value;
    }) as SessionData;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function seal(data: SessionData) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

function unseal(buf: Buffer): SessionData {
  if (buf.length < MAGIC.length + 12 + 16 || !buf.subarray(0, MAGIC.length).equals(MAGIC)) return {};
  try {
    const iv = buf.subarray(3, 15);
    const tag = buf.subarray(15, 31);
    const body = buf.subarray(31);
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
    return parseSession(json);
  } catch {
    return {};
  }
}

function fileFor(id: string) {
  if (!safeId(id)) throw new Error("Invalid session.");
  return path.join(DIR, `${id}.json`);
}

async function readFile(id: string): Promise<SessionData> {
  try {
    const buf = await fs.readFile(fileFor(id));
    if (buf[0] === 0x7b) return parseSession(buf.toString("utf8"));
    return unseal(buf);
  } catch {
    return {};
  }
}

async function writeFile(id: string, data: SessionData) {
  await fs.mkdir(DIR, { recursive: true, mode: 0o700 });
  await fs.chmod(DIR, 0o700).catch(() => {});
  const file = fileFor(id);
  const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tmp, seal(data), { mode: 0o600 });
  await fs.rename(tmp, file);
  await fs.chmod(file, 0o600).catch(() => {});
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
  const data = await readFile(id);
  return {
    id,
    data,
    save: (next?: SessionData) => writeFile(id, next ?? data),
  };
}

export async function withSession<T>(fn: (session: SessionHandle) => Promise<T>) {
  const session = await getSession();
  return lock(session.id, async () => {
    session.data = await readFile(session.id);
    return fn(session);
  });
}

export async function rotateSession(data: SessionData) {
  const jar = await cookies();
  const current = await readCookieId();
  const nextId = randomBytes(16).toString("hex");
  await writeFile(nextId, data);
  const cookie = sessionCookie(nextId);
  jar.set(cookie.name, cookie.value, cookie.options);
  if (current) await fs.unlink(fileFor(current)).catch(() => {});
  return cookie;
}

export function originFrom(request: Request) {
  const configured = env("APP_URL").replace(/\/$/, "");
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("APP_URL must be http or https.");
    }
    return url.origin;
  }
  const url = new URL(request.url);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("Set APP_URL before connecting accounts on this host.");
  }
  return url.origin;
}
