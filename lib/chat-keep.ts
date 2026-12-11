export type KeptGroup = {
  id: string;
  title: string;
  pass: string;
  creator?: boolean;
};

export type KeptFriend = {
  name: string;
  display: string;
  room: string;
  pass: string;
  peer?: string;
  blocked?: boolean;
};

export type KeptLine = {
  id: string;
  name: string;
  text: string;
  self: boolean;
  at: number;
  quote?: { id: string; name: string; text: string };
  sent?: boolean;
};

export type ChatPrefs = {
  display: string;
  sound: "soft" | "chime" | "pop" | "none";
  receipts: boolean;
  online: boolean;
  requests: boolean;
  photo: string;
};

export function portraitPhoto(value: unknown) {
  return typeof value === "string" && value.startsWith("data:image/jpeg;base64,") && value.length <= 90000 ? value : "";
}

export function loadPortraits() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem("smooth-orion-portraits") || "{}") as Record<string, unknown>;
    const next: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed)) {
      const photo = portraitPhoto(value);
      if (photo) next[name] = photo;
    }
    return next;
  } catch {
    return {};
  }
}

const FRIENDS = "smooth-orion-friends-v2";
const GROUPS = "smooth-orion-groups-v1";
const LEGACY = "smooth-orion-friends";
const PREFS = "smooth-orion-chat-prefs";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const DEFAULT_PREFS: ChatPrefs = {
  display: "",
  sound: "soft",
  receipts: true,
  online: true,
  requests: true,
  photo: "",
};

function b64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromB64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function cleanDisplay(value: string) {
  const text = value.replace(/\s+/g, " ").trim().slice(0, 24);
  if (!text || !/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(text)) return "";
  return text;
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("smooth-orion-vault", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("keys")) request.result.createObjectStore("keys");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let keyPromise: Promise<CryptoKey> | null = null;

function vaultKey() {
  if (!keyPromise) {
    keyPromise = (async () => {
      const db = await openDb();
      const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
        const request = db.transaction("keys", "readonly").objectStore("keys").get("chat");
        request.onsuccess = () => resolve(request.result as CryptoKey | undefined);
        request.onerror = () => reject(request.error);
      });
      if (existing) return existing;
      const created = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await new Promise<void>((resolve, reject) => {
        const request = db.transaction("keys", "readwrite").objectStore("keys").put(created, "chat");
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
      return created;
    })();
  }
  return keyPromise;
}

async function seal(value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await vaultKey(), encoder.encode(JSON.stringify(value)));
  return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(new Uint8Array(cipher)) });
}

async function open(raw: string) {
  const parsed = JSON.parse(raw) as { v?: unknown; iv?: unknown; ct?: unknown };
  if (parsed.v !== 1 || typeof parsed.iv !== "string" || typeof parsed.ct !== "string") return null;
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(parsed.iv) }, await vaultKey(), fromB64(parsed.ct));
  return JSON.parse(decoder.decode(plain)) as unknown;
}

function friendOf(value: unknown): KeptFriend | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<KeptFriend>;
  if (typeof row.name !== "string" || typeof row.room !== "string") return null;
  if (!row.room.startsWith("friends-") && (typeof row.pass !== "string" || row.pass.length < 8)) return null;
  const peer = typeof row.peer === "string" && /^[A-Za-z0-9+/]{40,160}={0,2}$/.test(row.peer) ? row.peer : "";
  return {
    name: row.name,
    display: cleanDisplay(row.display || "") || row.name,
    room: row.room,
    pass: row.room.startsWith("friends-") ? "" : row.pass || "",
    peer,
    blocked: row.blocked === true,
  };
}

export async function loadFriends() {
  try {
    const sealed = window.localStorage.getItem(FRIENDS);
    if (sealed) {
      const parsed = await open(sealed);
      if (Array.isArray(parsed)) return parsed.map(friendOf).filter((item): item is KeptFriend => Boolean(item));
    }
  } catch {
    return [];
  }
  try {
    const legacy = JSON.parse(window.localStorage.getItem(LEGACY) || "[]") as unknown;
    if (!Array.isArray(legacy)) return [];
    const migrated = legacy.map(friendOf).filter((item): item is KeptFriend => Boolean(item));
    if (migrated.length) {
      await saveFriends(migrated);
      window.localStorage.removeItem(LEGACY);
    }
    return migrated;
  } catch {
    return [];
  }
}

export async function saveFriends(friends: KeptFriend[]) {
  window.localStorage.setItem(FRIENDS, await seal(friends.slice(0, 80)));
}

function groupOf(value: unknown): KeptGroup | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<KeptGroup>;
  if (typeof row.id !== "string" || typeof row.pass !== "string") return null;
  if (!row.id.startsWith("room") || row.pass.length < 8) return null;
  return { id: row.id.slice(0, 40), title: cleanDisplay(row.title || "") || "Group", pass: row.pass, creator: row.creator === true };
}

export async function loadGroups() {
  const parsed = await readSealed<unknown>(GROUPS);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const groups: KeptGroup[] = [];
  for (const item of parsed) {
    const group = groupOf(item);
    if (!group || seen.has(group.id)) continue;
    seen.add(group.id);
    groups.push(group);
  }
  return groups.slice(0, 40);
}

export async function saveGroups(groups: KeptGroup[]) {
  await writeSealed(GROUPS, groups.slice(0, 40));
}

export async function readSealed<T>(key: string): Promise<T | null> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return await open(raw) as T;
  } catch {
    return null;
  }
}

export async function writeSealed(key: string, value: unknown) {
  window.localStorage.setItem(key, await seal(value));
}

function chatKey(room: string) {
  return `smooth-orion-chat:${room}`;
}

export async function readChat(room: string): Promise<KeptLine[]> {
  try {
    const raw = window.localStorage.getItem(chatKey(room));
    if (!raw) return [];
    const parsed = await open(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is KeptLine => {
      if (!item || typeof item !== "object") return false;
      const line = item as Partial<KeptLine>;
      return typeof line.id === "string" && typeof line.text === "string" && typeof line.at === "number";
    });
  } catch {
    return [];
  }
}

export async function keepChat(room: string, lines: KeptLine[]) {
  if (!room.startsWith("friends-") && !room.startsWith("room")) return;
  window.localStorage.setItem(chatKey(room), await seal(lines.slice(-200)));
}

export function dropChat(room: string) {
  window.localStorage.removeItem(chatKey(room));
}

export function loadPrefs(): ChatPrefs {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PREFS) || "{}") as Partial<ChatPrefs>;
    const sound = parsed.sound === "chime" || parsed.sound === "pop" || parsed.sound === "none" || parsed.sound === "soft" ? parsed.sound : "soft";
    return {
      display: cleanDisplay(typeof parsed.display === "string" ? parsed.display : ""),
      sound,
      receipts: parsed.receipts !== false,
      online: parsed.online !== false,
      requests: parsed.requests !== false,
      photo: portraitPhoto(parsed.photo),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: ChatPrefs) {
  const next = { ...prefs, display: cleanDisplay(prefs.display), photo: portraitPhoto(prefs.photo) };
  window.localStorage.setItem(PREFS, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("orion-chat-prefs", { detail: next }));
  return next;
}

function tone(sound: ChatPrefs["sound"]) {
  const context = new AudioContext();
  const notes = sound === "chime" ? [523, 659, 784] : sound === "pop" ? [180, 420] : [660, 880];
  notes.forEach((freq, index) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(context.destination);
    const start = context.currentTime + index * 0.09;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    osc.start(start);
    osc.stop(start + 0.18);
  });
  window.setTimeout(() => void context.close(), 900);
}

function idbGet(db: IDBDatabase, name: string) {
  return new Promise<unknown>((resolve, reject) => {
    const request = db.transaction("keys", "readonly").objectStore("keys").get(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbPut(db: IDBDatabase, name: string, value: unknown) {
  return new Promise<void>((resolve, reject) => {
    const request = db.transaction("keys", "readwrite").objectStore("keys").put(value, name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function friendPair() {
  const db = await openDb();
  const stored = await idbGet(db, "friend-private");
  const pub = await idbGet(db, "friend-public");
  if (stored instanceof CryptoKey && typeof pub === "string") {
    const publicKey = await crypto.subtle.importKey("raw", fromB64(pub), { name: "ECDH", namedCurve: "P-256" }, true, []);
    return { privateKey: stored, publicKey };
  }
  const created = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = b64(new Uint8Array(await crypto.subtle.exportKey("raw", created.publicKey)));
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", created.privateKey);
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  await idbPut(db, "friend-private", privateKey);
  await idbPut(db, "friend-public", publicRaw);
  return { privateKey, publicKey: created.publicKey };
}

export async function myFriendPublic() {
  const pair = await friendPair();
  return b64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
}

export async function friendSharedBits(peerRaw: string) {
  try {
    const pair = await friendPair();
    const peer = await crypto.subtle.importKey("raw", fromB64(peerRaw), { name: "ECDH", namedCurve: "P-256" }, true, []);
    return await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, pair.privateKey, 256);
  } catch {
    return null;
  }
}

export function playChatSound(sound: ChatPrefs["sound"]) {
  if (sound === "none") return;
  const base = "SmoothOrion" in window ? "sounds/" : "/sounds/";
  const audio = new Audio(`${base}${sound}.wav`);
  audio.volume = 0.45;
  void audio.play().catch(() => tone(sound));
}
