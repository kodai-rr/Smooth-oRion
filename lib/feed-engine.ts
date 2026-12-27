export type CircuitState = "closed" | "open" | "half-open";
export type FeedFreshness = "fresh" | "stale" | "miss" | "fallback";

export type FeedMeta = {
  id: string;
  circuit: CircuitState;
  freshness: FeedFreshness;
  ageMs: number | null;
  latencyMs: number | null;
  failures: number;
  lastError: string | null;
  updatedAt: number | null;
};

export type FeedResult<T> = {
  value: T;
  meta: FeedMeta;
};

export type LoadSpec<T> = {
  id: string;
  ttlMs: number;
  staleMs?: number;
  timeoutMs: number;
  failLimit?: number;
  openMs?: number;
  fallback: T | (() => T);
  load: (signal: AbortSignal) => Promise<T>;
};

export type FetchSpec = {
  id: string;
  url: string;
  timeoutMs: number;
  ttlMs: number;
  staleMs?: number;
  failLimit?: number;
  openMs?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
};

type CacheEntry = {
  value: unknown;
  at: number;
  latencyMs: number;
};

type Slot = {
  id: string;
  circuit: CircuitState;
  failures: number;
  openedAt: number;
  lastError: string | null;
  lastOkAt: number | null;
  latencyMs: number | null;
  pending: Promise<FeedResult<unknown>> | null;
  cache: CacheEntry | null;
};

const DEFAULT_FAIL_LIMIT = 3;
const DEFAULT_OPEN_MS = 20_000;
const UA = { Accept: "application/json, text/plain, */*", "User-Agent": "SmoothOrion/1.0" };

function fallbackOf<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

function emptySlot(id: string): Slot {
  return {
    id,
    circuit: "closed",
    failures: 0,
    openedAt: 0,
    lastError: null,
    lastOkAt: null,
    latencyMs: null,
    pending: null,
    cache: null,
  };
}

export function createFeedEngine(clock: () => number = () => Date.now()) {
  const slots = new Map<string, Slot>();

  function slotOf(id: string) {
    const current = slots.get(id);
    if (current) return current;
    const next = emptySlot(id);
    slots.set(id, next);
    return next;
  }

  function metaOf(slot: Slot, freshness: FeedFreshness, now: number): FeedMeta {
    return {
      id: slot.id,
      circuit: slot.circuit,
      freshness,
      ageMs: slot.cache ? Math.max(0, now - slot.cache.at) : null,
      latencyMs: slot.latencyMs,
      failures: slot.failures,
      lastError: slot.lastError,
      updatedAt: slot.cache?.at ?? slot.lastOkAt,
    };
  }

  function circuitOpen(slot: Slot, now: number, openMs: number) {
    if (slot.circuit !== "open") return false;
    if (now - slot.openedAt >= openMs) {
      slot.circuit = "half-open";
      return false;
    }
    return true;
  }

  async function runLoad<T>(slot: Slot, spec: LoadSpec<T>): Promise<FeedResult<T>> {
    const started = clock();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), spec.timeoutMs);
    try {
      const value = await spec.load(controller.signal);
      const finished = clock();
      slot.cache = { value, at: finished, latencyMs: Math.max(0, finished - started) };
      slot.latencyMs = slot.cache.latencyMs;
      slot.lastOkAt = finished;
      slot.lastError = null;
      slot.failures = 0;
      slot.circuit = "closed";
      return { value, meta: metaOf(slot, "fresh", finished) };
    } catch (error) {
      const finished = clock();
      const message = error instanceof Error ? error.message : "Feed failed";
      slot.lastError = message;
      slot.failures += 1;
      slot.latencyMs = Math.max(0, finished - started);
      const limit = spec.failLimit ?? DEFAULT_FAIL_LIMIT;
      if (slot.circuit === "half-open" || slot.failures >= limit) {
        slot.circuit = "open";
        slot.openedAt = finished;
      }
      if (slot.cache) {
        return { value: slot.cache.value as T, meta: metaOf(slot, "stale", finished) };
      }
      return { value: fallbackOf(spec.fallback), meta: metaOf(slot, "fallback", finished) };
    } finally {
      clearTimeout(timer);
    }
  }

  async function load<T>(spec: LoadSpec<T>): Promise<FeedResult<T>> {
    const slot = slotOf(spec.id);
    const now = clock();
    const staleMs = spec.staleMs ?? spec.ttlMs * 4;
    const openMs = spec.openMs ?? DEFAULT_OPEN_MS;

    if (slot.cache && now - slot.cache.at < spec.ttlMs) {
      return { value: slot.cache.value as T, meta: metaOf(slot, "fresh", now) };
    }

    if (circuitOpen(slot, now, openMs)) {
      if (slot.cache) return { value: slot.cache.value as T, meta: metaOf(slot, "stale", now) };
      return { value: fallbackOf(spec.fallback), meta: metaOf(slot, "fallback", now) };
    }

    const revalidate = () => {
      if (slot.pending) return slot.pending as Promise<FeedResult<T>>;
      const pending = runLoad(slot, spec).finally(() => {
        if (slot.pending === pending) slot.pending = null;
      });
      slot.pending = pending as Promise<FeedResult<unknown>>;
      return pending;
    };

    if (slot.cache && now - slot.cache.at < spec.ttlMs + staleMs) {
      void revalidate();
      return { value: slot.cache.value as T, meta: metaOf(slot, "stale", now) };
    }

    return revalidate();
  }

  async function fetchText(spec: FetchSpec): Promise<FeedResult<string>> {
    return load({
      id: spec.id,
      ttlMs: spec.ttlMs,
      staleMs: spec.staleMs,
      timeoutMs: spec.timeoutMs,
      failLimit: spec.failLimit,
      openMs: spec.openMs,
      fallback: "",
      load: async (signal) => {
        const response = await fetch(spec.url, {
          method: spec.method ?? "GET",
          headers: { ...UA, ...spec.headers },
          body: spec.body,
          signal,
          cache: "no-store",
          redirect: "follow",
        });
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      },
    });
  }

  async function fetchJson<T>(spec: FetchSpec, fallback: T): Promise<FeedResult<T>> {
    return load({
      id: spec.id,
      ttlMs: spec.ttlMs,
      staleMs: spec.staleMs,
      timeoutMs: spec.timeoutMs,
      failLimit: spec.failLimit,
      openMs: spec.openMs,
      fallback,
      load: async (signal) => {
        const response = await fetch(spec.url, {
          method: spec.method ?? "GET",
          headers: { ...UA, Accept: "application/json", ...spec.headers },
          body: spec.body,
          signal,
          cache: "no-store",
          redirect: "follow",
        });
        if (!response.ok) throw new Error(String(response.status));
        return await response.json() as T;
      },
    });
  }

  async function fetchBuffer(spec: FetchSpec): Promise<FeedResult<Uint8Array>> {
    return load({
      id: spec.id,
      ttlMs: spec.ttlMs,
      staleMs: spec.staleMs,
      timeoutMs: spec.timeoutMs,
      failLimit: spec.failLimit,
      openMs: spec.openMs,
      fallback: new Uint8Array(),
      load: async (signal) => {
        const response = await fetch(spec.url, {
          method: spec.method ?? "GET",
          headers: { ...UA, ...spec.headers },
          body: spec.body,
          signal,
          cache: "no-store",
          redirect: "follow",
        });
        if (!response.ok) throw new Error(String(response.status));
        return new Uint8Array(await response.arrayBuffer());
      },
    });
  }

  async function readText(spec: FetchSpec) {
    const result = await fetchText(spec);
    if (!result.value) throw new Error(result.meta.lastError || "Feed unavailable");
    return result.value;
  }

  async function readJson<T>(spec: FetchSpec) {
    const result = await fetchJson<T | null>(spec, null);
    if (result.value == null) throw new Error(result.meta.lastError || "Feed unavailable");
    return result.value;
  }

  async function readBuffer(spec: FetchSpec) {
    const result = await fetchBuffer(spec);
    if (!result.value.length) throw new Error(result.meta.lastError || "Feed unavailable");
    return result.value;
  }

  function status(): FeedMeta[] {
    const now = clock();
    return [...slots.values()].map((slot) => {
      const freshness: FeedFreshness = !slot.cache
        ? (slot.lastError ? "fallback" : "miss")
        : "fresh";
      return metaOf(slot, freshness, now);
    }).sort((left, right) => left.id.localeCompare(right.id));
  }

  function reset() {
    slots.clear();
  }

  return { load, fetchText, fetchJson, fetchBuffer, readText, readJson, readBuffer, status, reset };
}

const globalFeeds = globalThis as typeof globalThis & { __orionPublicFeeds?: ReturnType<typeof createFeedEngine> };
export const publicFeeds = globalFeeds.__orionPublicFeeds ?? createFeedEngine();
globalFeeds.__orionPublicFeeds = publicFeeds;

export async function aggregateFeeds<T extends Record<string, () => Promise<unknown>>>(jobs: T) {
  const keys = Object.keys(jobs) as (keyof T)[];
  const values = await Promise.all(keys.map((key) => jobs[key]()));
  return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as { [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

export function feedHealthSummary(feeds = publicFeeds.status()) {
  const open = feeds.filter((feed) => feed.circuit === "open").length;
  const stale = feeds.filter((feed) => feed.freshness === "stale").length;
  const fallback = feeds.filter((feed) => feed.freshness === "fallback").length;
  return {
    ok: open === 0,
    at: Date.now(),
    counts: { feeds: feeds.length, open, stale, fallback },
    feeds,
  };
}
