export type ActivityDir = "in" | "out" | "local";

export type ActivityKind =
  | "connection"
  | "message"
  | "post"
  | "upload"
  | "peer"
  | "update"
  | "session"
  | "navigation"
  | "click"
  | "input"
  | "setting"
  | "download"
  | "network"
  | "error";

export type ActivityEntry = {
  id: string;
  at: number;
  kind: ActivityKind;
  dir: ActivityDir;
  text: string;
  detail: string;
  host?: string;
  ip?: string;
  method?: string;
  route?: string;
  status?: number;
  ms?: number;
  category?: string;
  summary?: string;
};

export const ACTIVITY_EVENT = "orion-activity-log";
export const ACTIVITY_LOG_KEY = "smooth-orion-activity-log";
export const ACTIVITY_AUTOSAVE_KEY = "smooth-orion-activity-autosave";
export const ACTIVITY_MATRIX_KEY = "smooth-orion-activity-matrix";

const LIMIT = 2000;
const KINDS = new Set<ActivityKind>([
  "connection",
  "message",
  "post",
  "upload",
  "peer",
  "update",
  "session",
  "navigation",
  "click",
  "input",
  "setting",
  "download",
  "network",
  "error",
]);

let session: ActivityEntry[] = [];
let loaded = false;
let bound = false;
let errorsBound = false;

const DIAGNOSTIC_KINDS = new Set<ActivityKind>(["network", "session", "update", "connection", "peer", "error"]);

export function isDiagnosticEntry(item: Pick<ActivityEntry, "kind" | "text" | "status">) {
  if (item.kind === "click" || item.kind === "input" || item.kind === "setting" || item.kind === "navigation") return false;
  if (item.text.startsWith("Clicked ") || item.text.startsWith("Typed in ") || item.text.startsWith("Opened ")) return false;
  if (DIAGNOSTIC_KINDS.has(item.kind)) return true;
  if (item.status === 0 || (typeof item.status === "number" && item.status >= 400)) return true;
  return false;
}

function canStore() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function clean(value: string, max: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function isKind(value: unknown): value is ActivityKind {
  return typeof value === "string" && KINDS.has(value as ActivityKind);
}

function readSaved(): ActivityEntry[] {
  if (!canStore()) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ACTIVITY_LOG_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Partial<ActivityEntry>;
      if (typeof row.id !== "string" || typeof row.at !== "number" || typeof row.text !== "string") return [];
      if (!isKind(row.kind)) return [];
      if (row.dir !== "in" && row.dir !== "out" && row.dir !== "local") return [];
      if (!isDiagnosticEntry({ kind: row.kind, text: row.text, status: typeof row.status === "number" ? row.status : undefined })) return [];
      return [{
        id: row.id,
        at: row.at,
        kind: row.kind,
        dir: row.dir,
        text: clean(row.text, 180),
        detail: clean(typeof row.detail === "string" ? row.detail : "", 240),
        host: typeof row.host === "string" ? clean(row.host, 120) : undefined,
        ip: typeof row.ip === "string" ? clean(row.ip, 64) : undefined,
        method: typeof row.method === "string" ? clean(row.method, 12) : undefined,
        route: typeof row.route === "string" ? clean(row.route, 180) : undefined,
        status: typeof row.status === "number" ? row.status : undefined,
        ms: typeof row.ms === "number" ? row.ms : undefined,
        category: typeof row.category === "string" ? clean(row.category, 24) : undefined,
        summary: typeof row.summary === "string" ? clean(row.summary, 240) : undefined,
      }];
    }).slice(-LIMIT);
  } catch {
    return [];
  }
}

function emit() {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  const fire = () => window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT, { detail: session.slice() }));
  if (typeof queueMicrotask === "function") queueMicrotask(fire);
  else fire();
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  session = readSaved();
}

export function activityAutosaveOn() {
  if (!canStore()) return true;
  return window.localStorage.getItem(ACTIVITY_AUTOSAVE_KEY) !== "off";
}

export function setActivityAutosave(on: boolean) {
  if (!canStore()) return on;
  window.localStorage.setItem(ACTIVITY_AUTOSAVE_KEY, on ? "on" : "off");
  emit();
  return on;
}

export function activityMatrixOn() {
  if (!canStore()) return false;
  const stored = window.localStorage.getItem(ACTIVITY_MATRIX_KEY);
  if (stored === "on") return true;
  if (stored === "off") return false;
  return document.documentElement?.dataset?.theme === "matrix";
}

export function setActivityMatrix(on: boolean) {
  if (!canStore()) return on;
  window.localStorage.setItem(ACTIVITY_MATRIX_KEY, on ? "on" : "off");
  emit();
  return on;
}

export function activityStatusTone(status?: number) {
  if (status == null) return "none";
  if (status >= 200 && status < 300) return "ok";
  if (status >= 300 && status < 500) return "warn";
  return "bad";
}

export function isIntegrationEntry(item: Pick<ActivityEntry, "host" | "route" | "text" | "category">) {
  const hay = `${item.host || ""} ${item.route || ""} ${item.text} ${item.category || ""}`.toLowerCase();
  return /grok-bot|\/api\/grok|\/api\/x\/|\/api\/spotify|\/api\/mcp|webhook|spotify|api\.x\.com|twitter/.test(hay);
}

export function loadActivityLog() {
  ensureLoaded();
  return session.slice();
}

export function loadSavedActivityLog() {
  return readSaved();
}

export function noteActivity(input: { kind: ActivityKind; dir: ActivityDir; text: string; detail?: string; host?: string; ip?: string; method?: string; route?: string; status?: number; ms?: number; category?: string; summary?: string }) {
  if (typeof window === "undefined") return loadActivityLog();
  ensureLoaded();
  const text = clean(input.text, 180);
  if (!text) return session.slice();
  if (!isDiagnosticEntry({ kind: input.kind, text, status: input.status })) return session.slice();
  const detail = clean(input.detail || "", 240);
  const last = session.at(-1);
  if (last && last.kind === input.kind && last.dir === input.dir && last.text === text && last.detail === detail && Date.now() - last.at < 1500) {
    return session.slice();
  }
  const next: ActivityEntry = {
    id: crypto.randomUUID(),
    at: Date.now(),
    kind: input.kind,
    dir: input.dir,
    text,
    detail,
    host: input.host ? clean(input.host, 120) : undefined,
    ip: input.ip ? clean(input.ip, 64) : undefined,
    method: input.method ? clean(input.method, 12) : undefined,
    route: input.route ? clean(input.route, 180) : undefined,
    status: input.status,
    ms: input.ms,
    category: input.category ? clean(input.category, 24) : undefined,
    summary: input.summary ? clean(input.summary, 240) : undefined,
  };
  session = [...session, next].slice(-LIMIT);
  emit();
  return session.slice();
}

export function saveActivityLog() {
  if (!canStore() || !activityAutosaveOn()) return false;
  ensureLoaded();
  window.localStorage.setItem(ACTIVITY_LOG_KEY, JSON.stringify(session.slice(-LIMIT)));
  return true;
}

export function activityLogDownload() {
  ensureLoaded();
  return {
    app: "Smooth Orion",
    savedAt: Date.now(),
    autosave: activityAutosaveOn(),
    saved: readSaved(),
    session: session.slice(),
  };
}

export function activityLogCsv() {
  ensureLoaded();
  const header = ["time", "direction", "kind", "text", "host", "ip", "method", "route", "status", "ms", "summary"];
  const rows = session.map((item) => [
    new Date(item.at).toISOString(),
    item.dir,
    item.kind,
    item.text,
    item.host || "",
    item.ip || "",
    item.method || "",
    item.route || "",
    item.status == null ? "" : String(item.status),
    item.ms == null ? "" : String(item.ms),
    item.summary || item.detail,
  ].map((value) => /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(","));
  return [header.join(","), ...rows].join("\n");
}

export function downloadActivityCsv() {
  if (typeof document === "undefined") return false;
  const blob = new Blob([activityLogCsv()], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `smooth-orion-activity-log-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

export function downloadActivityLog() {
  if (typeof document === "undefined") return false;
  const payload = activityLogDownload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.href = url;
  link.download = `smooth-orion-activity-log-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  noteActivity({
    kind: "download",
    dir: "out",
    text: "Downloaded saved activity logs",
    detail: `${payload.saved.length} saved · ${payload.session.length} in this session`,
  });
  return true;
}

export function bindActivityAutosave() {
  if (typeof window === "undefined" || bound) return;
  bound = true;
  ensureLoaded();
  const save = () => {
    saveActivityLog();
  };
  window.addEventListener("pagehide", save);
  window.addEventListener("beforeunload", save);
  window.addEventListener("freeze", save);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") save();
  });
}

function skipNoisyError(text: string) {
  return text.includes("failed to parse JSON") || text.includes("relay failure") || text.includes("WebSocket") || text.includes("peer disconnected") || text.includes("data channel stopped draining");
}

export function bindErrorCapture() {
  if (typeof window === "undefined" || errorsBound) return;
  errorsBound = true;
  window.addEventListener("error", (event) => {
    const text = `${event.message || ""} ${event.error instanceof Error ? event.error.message : ""}`.trim();
    if (!text || skipNoisyError(text)) return;
    noteActivity({
      kind: "error",
      dir: "local",
      text: "App error",
      detail: text,
      status: 0,
      category: "error",
      summary: text,
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const text = reason instanceof Error ? reason.message : String(reason || "");
    if (!text || skipNoisyError(text)) return;
    noteActivity({
      kind: "error",
      dir: "local",
      text: "Unhandled error",
      detail: text,
      status: 0,
      category: "error",
      summary: text,
    });
  });
}

let networked = false;
if (typeof window !== "undefined") bindNetworkCapture();
const seenTraces = new Set<string>();

function placeOf(value: string) {
  try {
    const url = new URL(value, window.location.origin);
    const route = `${url.pathname}${url.search}`.replace(/([?&](?:access_token|refresh_token|client_secret|code|token|key|password|secret)=)[^&]*/gi, "$1[redacted]");
    return { host: url.hostname, route: route.slice(0, 180) };
  } catch {
    return { host: "", route: "" };
  }
}

export function isFrameworkNoise(route = "", text = "") {
  const hay = `${route} ${text}`;
  if (/(^|[\s/])_next\//.test(hay) || hay.includes("/_next/") || route.startsWith("/_next/")) return true;
  if (/[?&]_rsc=/.test(hay) || hay.includes("_rsc=")) return true;
  if (hay.includes("__next") || hay.includes("webpack-hmr") || hay.includes("/_next/static")) return true;
  return false;
}

export function bindNetworkCapture() {
  if (typeof window === "undefined" || networked || typeof window.fetch !== "function") return;
  networked = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const started = Date.now();
    const href = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (typeof input === "object" && "method" in input ? input.method : "GET") || "GET").toUpperCase();
    const place = placeOf(href);
    const localOnly = window.localStorage.getItem("smooth-orion-local-only") === "on";
    const local = place.host === window.location.hostname || place.host === "localhost" || place.host === "127.0.0.1" || href.startsWith("/");
    if (localOnly && !local) {
      noteActivity({
        kind: "network",
        dir: "out",
        text: `${method} ${place.host || "outside host"}${place.route}`,
        detail: "Paused by local-only mode",
        host: place.host,
        method,
        route: place.route,
        status: 0,
        ms: 0,
        category: "http",
        summary: "Local-only mode paused this outbound call",
      });
      throw new Error("Local-only mode is on. Outside calls are paused.");
    }
    const headers = new Headers(init?.headers || (typeof input === "object" && "headers" in input ? input.headers : undefined));
    if (localOnly && local) headers.set("x-orion-local-only", "1");
    const nextInit = localOnly && local ? { ...init, headers } : init;
    if (place.route.startsWith("/api/net-log") || place.route.startsWith("/api/session") || isFrameworkNoise(place.route, href)) return original(input, nextInit);
    try {
      const response = await original(input, nextInit);
      noteActivity({
        kind: "network",
        dir: "out",
        text: `${method} ${place.host || "this app"}${place.route}`,
        detail: `${response.status} · ${Date.now() - started} ms`,
        host: place.host,
        method,
        route: place.route,
        status: response.status,
        ms: Date.now() - started,
        category: "http",
        summary: `${method} ${place.route} returned ${response.status}`,
      });
      return response;
    } catch (error) {
      noteActivity({
        kind: "network",
        dir: "out",
        text: `${method} ${place.host || "this app"}${place.route}`,
        detail: "Request failed",
        host: place.host,
        method,
        route: place.route,
        status: 0,
        ms: Date.now() - started,
        category: "http",
        summary: error instanceof Error ? error.message : "Request failed",
      });
      throw error;
    }
  };
}

export async function pullServerTraces() {
  if (typeof window === "undefined") return;
  try {
    const response = await fetch("/api/net-log", { cache: "no-store" });
    const body = response.ok ? await response.json().catch(() => null) as { traces?: { id: string; at: number; method: string; host: string; ip: string; route: string; status: number; ms: number; summary: string; category: string }[] } | null : null;
    for (const trace of body?.traces || []) {
      if (!trace?.id || seenTraces.has(trace.id)) continue;
      seenTraces.add(trace.id);
      if (isFrameworkNoise(trace.route, `${trace.host}${trace.route}`)) continue;
      noteActivity({
        kind: "network",
        dir: "out",
        text: `${trace.method} ${trace.host}${trace.route}`,
        detail: `${trace.ip || "IP unresolved"} · ${trace.status} · ${trace.ms} ms`,
        host: trace.host,
        ip: trace.ip,
        method: trace.method,
        route: trace.route,
        status: trace.status,
        ms: trace.ms,
        category: trace.category || "http",
        summary: trace.summary,
      });
    }
  } catch {
    // The dashboard keeps the local log when the server trace list is unavailable.
  }
}

export function resetActivityLogForTests() {
  session = [];
  loaded = false;
  bound = false;
  errorsBound = false;
  networked = false;
  seenTraces.clear();
}
