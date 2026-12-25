import { loadBin, loadDiscussions } from "./global-chat";
import { listCopies, readCopy } from "./copy-session";
import { readFileToken } from "./room-media";
import { allowedCacheName, allowedTempKey } from "./app-storage-safe";

export { allowedCacheName, allowedTempKey, binOverLimit, BIN_LIMIT, updateFolderName } from "./app-storage-safe";
export const STORAGE_EVENT = "orion-app-storage";

const TEMP_KEYS = [
  "smooth-orion-peer-samples",
  "smooth-orion-dash-events",
  "smooth-orion-recent",
];

export type StorageSlice = {
  updates: number;
  messages: number;
  posts: number;
  recycle: number;
  cache: number;
  other: number;
  total: number;
};

export function formatStore(size: number) {
  if (!Number.isFinite(size) || size < 0) return "0 B";
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function keyBytes(key: string, value: string) {
  return (key.length + value.length) * 2;
}

function localEntries() {
  if (typeof window === "undefined") return [] as { key: string; value: string }[];
  const rows: { key: string; value: string }[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key || !key.startsWith("smooth-orion")) continue;
    rows.push({ key, value: window.localStorage.getItem(key) || "" });
  }
  return rows;
}

function fileIdOf(title: string, body: string) {
  return readFileToken(body)?.id || readFileToken(title)?.id || "";
}

async function recycleParts() {
  const bin = loadBin();
  const discussions = loadDiscussions();
  const ids = new Set<string>();
  for (const [root, thread] of Object.entries(bin)) {
    ids.add(root);
    for (const id of thread) ids.add(id);
  }
  let bytes = keyBytes("smooth-orion-global-bin", JSON.stringify(bin));
  const copies = new Set<string>();
  for (const item of discussions) {
    if (!ids.has(item.id)) continue;
    bytes += (item.title.length + item.body.length) * 2;
    const fileId = fileIdOf(item.title, item.body);
    if (fileId) copies.add(fileId);
  }
  for (const fileId of copies) {
    const copy = await readCopy(fileId);
    if (copy) bytes += copy.bytes.byteLength;
  }
  return { bytes, ids, copies };
}

export async function recycleBinBytes() {
  return (await recycleParts()).bytes;
}

async function cacheBytes() {
  if (typeof caches === "undefined") return 0;
  let total = 0;
  for (const name of await caches.keys()) {
    if (!allowedCacheName(name)) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const blob = await response.clone().blob();
      total += blob.size;
    }
  }
  return total;
}

export async function measureAppStorage(updateBytes = 0, extraCache = 0): Promise<StorageSlice> {
  const entries = localEntries();
  const recycled = await recycleParts();
  let messages = 0;
  let posts = 0;
  let other = 0;
  for (const row of entries) {
    const size = keyBytes(row.key, row.value);
    if (row.key.startsWith("smooth-orion-chat:") || row.key.startsWith("smooth-orion-friends") || row.key.startsWith("smooth-orion-groups")) messages += size;
    else if (row.key === "smooth-orion-global-bin") continue;
    else if (row.key.startsWith("smooth-orion-global")) posts += size;
    else other += size;
  }
  const discussions = loadDiscussions();
  for (const item of discussions) {
    if (!recycled.ids.has(item.id)) continue;
    posts = Math.max(0, posts - (item.title.length + item.body.length) * 2);
  }
  const copies = await listCopies();
  for (const row of copies) {
    if (recycled.copies.has(row.id)) continue;
    posts += row.bytes.byteLength;
  }
  const recycle = recycled.bytes;
  const cache = (await cacheBytes()) + Math.max(0, extraCache);
  const updates = Math.max(0, updateBytes);
  const total = updates + messages + posts + recycle + cache + other;
  return { updates, messages, posts, recycle, cache, other, total };
}

export async function clearTempAndCache() {
  if (typeof window === "undefined") return { cache: 0, temp: 0 };
  let cache = 0;
  if (typeof caches !== "undefined") {
    for (const name of await caches.keys()) {
      if (!allowedCacheName(name)) continue;
      if (await caches.delete(name)) cache += 1;
    }
  }
  let temp = 0;
  for (const key of TEMP_KEYS) {
    if (window.localStorage.getItem(key) != null) {
      window.localStorage.removeItem(key);
      temp += 1;
    }
  }
  for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = window.sessionStorage.key(index);
    if (!key || !allowedTempKey(key)) continue;
    window.sessionStorage.removeItem(key);
    temp += 1;
  }
  window.dispatchEvent(new Event(STORAGE_EVENT));
  return { cache, temp };
}

export function announceStorage() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(STORAGE_EVENT));
}
