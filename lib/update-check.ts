export const UPDATE_CHECK_TTL_MS = 60 * 60 * 1000;
export const UPDATE_CHECK_SESSION_KEY = "smooth-orion-update-checked-at";

type Cache<T> = { at: number; value: T };

let cache: Cache<unknown> | null = null;
let inflight: Promise<unknown> | null = null;

export function resetUpdateCheckForTests() {
  cache = null;
  inflight = null;
}

export async function cachedUpdateStatus<T>(load: () => Promise<T>, force = false, now = Date.now()): Promise<T> {
  if (inflight) return inflight as Promise<T>;
  if (!force && cache && now - cache.at < UPDATE_CHECK_TTL_MS) return cache.value as T;
  const task = load().then((value) => {
    cache = { at: Date.now(), value };
    return value;
  }).finally(() => {
    if (inflight === task) inflight = null;
  });
  inflight = task;
  return task;
}

export function lastAutoUpdateCheck(now = Date.now()) {
  if (typeof sessionStorage === "undefined") return 0;
  const stored = Number(sessionStorage.getItem(UPDATE_CHECK_SESSION_KEY) || "0");
  if (!Number.isFinite(stored) || stored <= 0 || stored > now + 120_000) return 0;
  return stored;
}

export function markAutoUpdateCheck(now = Date.now()) {
  if (typeof sessionStorage === "undefined") return now;
  sessionStorage.setItem(UPDATE_CHECK_SESSION_KEY, String(now));
  return now;
}

export function shouldSkipAutoUpdateCheck(now = Date.now(), lastAt = lastAutoUpdateCheck(now)) {
  return lastAt > 0 && now - lastAt < UPDATE_CHECK_TTL_MS;
}
