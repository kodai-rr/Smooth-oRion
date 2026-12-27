import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import type { SessionData } from "./types";
import { openServerText, sealServerText } from "./pqc-keyring";

const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;
const LEGACY_DIR = path.join(process.cwd(), "data", "sessions");
const LEGACY_MAGIC = Buffer.from("KD1");

const SECRET_NAMES = [
  "xaiApiKey",
  "xClientSecret",
  "spotifyClientSecret",
  "oauth.verifier",
  "x.accessToken",
  "x.refreshToken",
  "spotify.accessToken",
  "spotify.refreshToken",
  "googleOauth.verifier",
  "googleOauth.nonce",
  "google.accessToken",
  "providerKeys",
  "grokWebhookToken",
  "mcpToken",
] as const;

type SecretName = (typeof SECRET_NAMES)[number];

let database: DatabaseSync | null = null;
let opening: Promise<void> | null = null;
let derived: { secret: string; key: Buffer } | null = null;

function databasePath() {
  return process.env.DATABASE_PATH?.trim() || path.join(process.cwd(), "data", "kodai.sqlite");
}

function secretKey() {
  const secret = process.env.SESSION_SECRET?.trim() || "";
  if (secret.length < 16) {
    throw new Error("Set SESSION_SECRET to at least 16 characters.");
  }
  if (derived?.secret === secret) return derived.key;
  const key = scryptSync(secret, "kodai-x-grok-v1", 32);
  derived = { secret, key };
  return key;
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

function sealValue(sessionId: string, name: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  cipher.setAAD(Buffer.from(`${sessionId}\0${name}`, "utf8"));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

function openValue(sessionId: string, name: string, cipher: Uint8Array) {
  try {
    const iv = cipher.subarray(0, 12);
    const tag = cipher.subarray(12, 28);
    const body = cipher.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAAD(Buffer.from(`${sessionId}\0${name}`, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function openLegacy(buf: Buffer): SessionData | null {
  if (buf.length < LEGACY_MAGIC.length + 12 + 16 || !buf.subarray(0, 3).equals(LEGACY_MAGIC)) return null;
  try {
    const iv = buf.subarray(3, 15);
    const tag = buf.subarray(15, 31);
    const body = buf.subarray(31);
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
    return parseSession(json);
  } catch {
    return null;
  }
}

function detach(data: SessionData) {
  const payload: SessionData = { ...data };
  const secrets = new Map<SecretName, string>();
  const keep = (name: SecretName, value: string | undefined) => {
    const trimmed = value?.trim();
    if (trimmed) secrets.set(name, trimmed);
  };

  keep("xaiApiKey", payload.xaiApiKey);
  keep("xClientSecret", payload.xClientSecret);
  keep("spotifyClientSecret", payload.spotifyClientSecret);
  keep("grokWebhookToken", payload.grokWebhookToken);
  keep("mcpToken", payload.mcpToken);
  if (payload.providerKeys && Object.keys(payload.providerKeys).length) {
    keep("providerKeys", JSON.stringify(payload.providerKeys));
  }
  delete payload.xaiApiKey;
  delete payload.xClientSecret;
  delete payload.spotifyClientSecret;
  delete payload.grokWebhookToken;
  delete payload.mcpToken;
  delete payload.providerKeys;

  if (payload.oauth) {
    keep("oauth.verifier", payload.oauth.verifier);
    payload.oauth = { state: payload.oauth.state, verifier: "" };
  }
  if (payload.x) {
    keep("x.accessToken", payload.x.accessToken);
    keep("x.refreshToken", payload.x.refreshToken);
    payload.x = { ...payload.x, accessToken: "", refreshToken: undefined };
  }
  if (payload.spotify) {
    keep("spotify.accessToken", payload.spotify.accessToken);
    keep("spotify.refreshToken", payload.spotify.refreshToken);
    payload.spotify = { ...payload.spotify, accessToken: "", refreshToken: undefined };
  }
  if (payload.googleOauth) {
    keep("googleOauth.verifier", payload.googleOauth.verifier);
    keep("googleOauth.nonce", payload.googleOauth.nonce);
    payload.googleOauth = { state: payload.googleOauth.state, verifier: "", nonce: "" };
  }
  if (payload.google) {
    keep("google.accessToken", payload.google.accessToken);
    payload.google = { ...payload.google, accessToken: undefined };
  }

  const encoded = JSON.stringify(payload);
  for (const value of secrets.values()) {
    if (value.length >= 8 && encoded.includes(value)) {
      throw new Error("Refusing to store a secret outside the encrypted table.");
    }
  }
  return { payload, secrets, encoded };
}

function attach(payload: SessionData, secrets: Map<string, string>): SessionData {
  const data: SessionData = { ...payload };
  const take = (name: SecretName) => secrets.get(name);
  const xaiApiKey = take("xaiApiKey");
  const xClientSecret = take("xClientSecret");
  const spotifyClientSecret = take("spotifyClientSecret");
  if (xaiApiKey) data.xaiApiKey = xaiApiKey;
  if (xClientSecret) data.xClientSecret = xClientSecret;
  if (spotifyClientSecret) data.spotifyClientSecret = spotifyClientSecret;
  const grokWebhookToken = take("grokWebhookToken");
  const mcpToken = take("mcpToken");
  if (grokWebhookToken) data.grokWebhookToken = grokWebhookToken;
  if (mcpToken) data.mcpToken = mcpToken;
  const providerKeys = take("providerKeys");
  if (providerKeys) {
    try {
      const parsed = JSON.parse(providerKeys) as SessionData["providerKeys"];
      if (parsed && typeof parsed === "object") data.providerKeys = parsed;
    } catch {
      // Leave the keys unset when the sealed record cannot be read.
    }
  }
  if (data.oauth) data.oauth = { ...data.oauth, verifier: take("oauth.verifier") || "" };
  if (data.x) {
    data.x = {
      ...data.x,
      accessToken: take("x.accessToken") || "",
      refreshToken: take("x.refreshToken"),
    };
  }
  if (data.spotify) {
    data.spotify = {
      ...data.spotify,
      accessToken: take("spotify.accessToken") || "",
      refreshToken: take("spotify.refreshToken"),
    };
  }
  if (data.googleOauth) {
    data.googleOauth = {
      ...data.googleOauth,
      verifier: take("googleOauth.verifier") || "",
      nonce: take("googleOauth.nonce") || "",
    };
  }
  if (data.google) {
    data.google = {
      ...data.google,
      accessToken: take("google.accessToken"),
    };
  }
  return data;
}

async function lockDown(file: string) {
  await fs.chmod(file, 0o600).catch(() => {});
  await fs.chmod(`${file}-wal`, 0o600).catch(() => {});
  await fs.chmod(`${file}-shm`, 0o600).catch(() => {});
}

function schema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA temp_store = MEMORY;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY CHECK (length(id) = 32),
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires_at);
    CREATE TABLE IF NOT EXISTS mcp_tokens (
      token_hash TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS secrets (
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
      cipher BLOB NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, name)
    );
  `);
}

function writeUnlocked(db: DatabaseSync, id: string, data: SessionData) {
  const { secrets, encoded } = detach(data);
  const now = Date.now();
  const expires = now + MAX_AGE_MS;
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare("SELECT created_at FROM sessions WHERE id = ?").get(id) as
      | { created_at: number }
      | undefined;
    db.prepare(
      `INSERT INTO sessions (id, payload, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         payload = excluded.payload,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at`,
    ).run(id, sealServerText(encoded), existing?.created_at ?? now, now, expires);
    db.prepare("DELETE FROM secrets WHERE session_id = ?").run(id);
    db.prepare("DELETE FROM mcp_tokens WHERE session_id = ?").run(id);
    if (data.mcpEnabled && data.mcpToken) {
      db.prepare("INSERT INTO mcp_tokens (token_hash, session_id) VALUES (?, ?)").run(hashToken(data.mcpToken), id);
    }
    const insert = db.prepare(
      "INSERT INTO secrets (session_id, name, cipher, updated_at) VALUES (?, ?, ?, ?)",
    );
    for (const [name, value] of secrets) {
      insert.run(id, name, sealValue(id, name, value), now);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

async function importLegacy(db: DatabaseSync) {
  let names: string[] = [];
  try {
    names = await fs.readdir(LEGACY_DIR);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const id = name.slice(0, -5);
    if (!/^[a-f0-9]{32}$/.test(id)) continue;
    const file = path.join(LEGACY_DIR, name);
    const buf = await fs.readFile(file);
    const plaintext = buf[0] === 0x7b;
    const data = plaintext ? parseSession(buf.toString("utf8")) : openLegacy(buf);
    if (!data) continue;
    writeUnlocked(db, id, data);
    await fs.unlink(file).catch(() => {});
  }
}

async function open() {
  const file = databasePath();
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.chmod(path.dirname(file), 0o700).catch(() => {});
  const db = new DatabaseSync(file);
  schema(db);
  await importLegacy(db);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  database = db;
  await lockDown(file);
}

export function readyStore() {
  if (!opening) opening = open();
  return opening;
}

function db() {
  if (!database) throw new Error("Session database is not open.");
  return database;
}

export async function readSession(id: string): Promise<SessionData | null> {
  await readyStore();
  const row = db().prepare("SELECT payload, expires_at FROM sessions WHERE id = ?").get(id) as
    | { payload: string; expires_at: number }
    | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await removeSession(id);
    return null;
  }
  const now = Date.now();
  db().prepare("UPDATE sessions SET updated_at = ?, expires_at = ? WHERE id = ?").run(now, now + MAX_AGE_MS, id);
  const payload = parseSession(openServerText(row.payload));
  const secrets = new Map<string, string>();
  const rows = db().prepare("SELECT name, cipher FROM secrets WHERE session_id = ?").all(id) as {
    name: string;
    cipher: Uint8Array;
  }[];
  for (const item of rows) {
    const value = openValue(id, item.name, item.cipher);
    if (value) secrets.set(item.name, value);
  }
  return attach(payload, secrets);
}

export async function writeSession(id: string, data: SessionData) {
  await readyStore();
  writeUnlocked(db(), id, data);
  await lockDown(databasePath());
}

export async function removeSession(id: string) {
  await readyStore();
  db().prepare("DELETE FROM sessions WHERE id = ?").run(id);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function sessionIdForMcpToken(token: string) {
  if (!token || token.length < 16) return null;
  await readyStore();
  const row = db().prepare("SELECT session_id FROM mcp_tokens WHERE token_hash = ?").get(hashToken(token)) as
    | { session_id: string }
    | undefined;
  return row?.session_id || null;
}
