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
  | "download";

export type ActivityEntry = {
  id: string;
  at: number;
  kind: ActivityKind;
  dir: ActivityDir;
  text: string;
  detail: string;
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
      return [{ id: row.id, at: row.at, kind: row.kind, dir: row.dir, text: clean(row.text, 180), detail: clean(typeof row.detail === "string" ? row.detail : "", 180) }];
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

export function noteActivity(input: { kind: ActivityKind; dir: ActivityDir; text: string; detail?: string }) {
  if (typeof window === "undefined") return loadActivityLog();
  ensureLoaded();
  const text = clean(input.text, 180);
  if (!text) return session.slice();
  const detail = clean(input.detail || "", 180);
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
  typed.clear();
}
