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
  | "network";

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
]);

let session: ActivityEntry[] = [];
let loaded = false;
let bound = false;
let captured = false;
const typed = new Map<string, number>();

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

function secretField(el: Element | null) {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLInputElement && (el.type === "password" || el.type === "hidden")) return true;
  const label = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("name") || ""} ${el.id || ""}`.toLowerCase();
  return /password|secret|token|recovery|credential|api key|passphrase/.test(label);
}

function nearbyLabel(el: HTMLElement) {
  if (el.id) {
    const named = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (named?.textContent) return named.textContent;
  }
  const wrapped = el.closest("label");
  if (wrapped?.textContent) return wrapped.textContent;
  const parent = el.parentElement;
  const sibling = parent?.querySelector("span, strong, b, p");
  return sibling?.textContent || parent?.textContent || "";
}

function controlLabel(el: Element) {
  const node = el instanceof HTMLElement ? el : null;
  if (!node) return "";
  return clean(
    node.getAttribute("aria-label")
      || node.getAttribute("title")
      || node.getAttribute("placeholder")
      || (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement ? node.name : "")
      || nearbyLabel(node)
      || node.innerText
      || "",
    80,
  );
}

function fieldName(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
  return controlLabel(el) || el.tagName.toLowerCase();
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

export function bindActivityCapture() {
  if (typeof document === "undefined" || captured) return;
  captured = true;
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest("button, a, [role='button'], summary, label");
    if (!control) return;
    const label = controlLabel(control);
    if (!label) return;
    noteActivity({ kind: "click", dir: "local", text: `Clicked ${label}`, detail: control.tagName.toLowerCase() });
  }, true);
  document.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    if (secretField(target) || target.type === "file" || target.type === "checkbox" || target.type === "radio" || target.type === "range") return;
    const name = fieldName(target);
    const key = `${target.tagName}:${name}`;
    const prior = typed.get(key);
    if (prior) window.clearTimeout(prior);
    typed.set(key, window.setTimeout(() => {
      typed.delete(key);
      noteActivity({
        kind: "input",
        dir: "local",
        text: `Typed in ${name}`,
        detail: `${target.value.length} character${target.value.length === 1 ? "" : "s"}`,
      });
    }, 500));
  }, true);
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) return;
    if (secretField(target)) {
      noteActivity({ kind: "setting", dir: "local", text: `Changed ${fieldName(target)}`, detail: "Value hidden" });
      return;
    }
    if (target instanceof HTMLInputElement && target.type === "file") {
      const files = [...(target.files || [])];
      if (!files.length) return;
      const bytes = files.reduce((sum, file) => sum + file.size, 0);
      noteActivity({
        kind: "upload",
        dir: "out",
        text: `Chose ${files.length} file${files.length === 1 ? "" : "s"}`,
        detail: `${files.map((file) => file.name).join(", ").slice(0, 80)} · ${bytes} bytes`,
      });
      return;
    }
    if (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio")) {
      noteActivity({
        kind: "setting",
        dir: "local",
        text: `${target.checked ? "Turned on" : "Turned off"} ${fieldName(target)}`,
      });
      return;
    }
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type === "range")) {
      noteActivity({
        kind: "setting",
        dir: "local",
        text: `Changed ${fieldName(target)}`,
        detail: target instanceof HTMLSelectElement ? target.value : String(target.value),
      });
    }
  }, true);
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const label = controlLabel(form) || form.getAttribute("aria-label") || "form";
    noteActivity({ kind: "input", dir: "out", text: `Submitted ${clean(label, 80)}` });
  }, true);
}

export function resetActivityLogForTests() {
  session = [];
  loaded = false;
  bound = false;
  captured = false;
  networked = false;
  seenTraces.clear();
  typed.clear();
}
