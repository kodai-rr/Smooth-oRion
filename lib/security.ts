import { timingSafeEqual } from "crypto";
import { sealServerText } from "./pqc-keyring";

const hits = new Map<string, number[]>();

export function limited(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (hits.size > 4000) {
    const stale = hits.keys().next().value;
    if (stale) hits.delete(stale);
  }
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

export function localHost(request: Request) {
  try {
    const host = new URL(request.url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function localName(host: string) {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

/** True when a browser sent this request from another site. */
export function crossSite(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const left = new URL(origin);
    const right = new URL(request.url);
    if (left.protocol !== right.protocol) return true;
    if (left.host === right.host) return false;
    return !(localName(left.hostname) && localName(right.hostname) && left.port === right.port);
  } catch {
    return true;
  }
}

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export function publicText(value: string, max = 180) {
  const plain = value.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim();
  const sealed = sealServerText(plain);
  if (sealed.length <= max) return sealed;
  const tokens = sealed.match(/orionpqc1\.[A-Za-z0-9_-]+/g);
  if (tokens?.length) return tokens.join(" ");
  return sealed.slice(0, max);
}

export function scrub(message: string, secret: string) {
  const text = publicText(message, 300);
  if (!secret || secret.length < 6) return text;
  return text.split(secret).join("[redacted]");
}

export function httpsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function safeSecret(value: unknown, max: number) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  if (!trimmed || /[\u0000-\u001f]/.test(trimmed)) return undefined;
  return trimmed;
}
