import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { randomBytes } from "@noble/post-quantum/utils.js";

/** NIST FIPS 203 ML-KEM-768, then HKDF-SHA-256 into AES-256-GCM (FIPS 197 / SP 800-38D). */
export const ADDRESS_SCHEME = "ML-KEM-768 + HKDF-SHA-256 + AES-256-GCM";

const INFO = new TextEncoder().encode("smooth-orion address ML-KEM-768 AES-256-GCM v1");
const PREFIX = "orionpqc1.";
const TOKEN = /orionpqc1\.[A-Za-z0-9_-]+/g;
const MAC = /(?<![A-Za-z0-9])(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}(?![A-Za-z0-9])/g;
const IPV6 = /(?<![A-Za-z0-9:])(?:(?:[0-9a-fA-F]{1,4}:){1,7}:|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|:(?::[0-9a-fA-F]{1,4}){1,7}|::)(?![A-Za-z0-9:])/g;
const IPV4 = /(?<![0-9])(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)(?![0-9])/g;

export type AddressKey = { publicKey: Uint8Array; secretKey: Uint8Array };

const EK = ml_kem768.lengths.cipherText ?? 1088;

export function generateAddressKey(): AddressKey {
  const seed = randomBytes(64);
  try {
    return ml_kem768.keygen(seed);
  } finally {
    seed.fill(0);
  }
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class IdentityUnreadableError extends Error {
  constructor(message = "The address key is on this device but cannot be read. A new key was not created.") {
    super(message);
    this.name = "IdentityUnreadableError";
  }
}

export function fromHex(value: string) {
  if (typeof value !== "string" || value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(value)) {
    throw new Error("The address key is not valid hexadecimal.");
  }
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

export function addressKeyFromHex(secret: string, pub: string): AddressKey {
  const secretKey = fromHex(secret);
  const publicKey = fromHex(pub);
  if (secretKey.length !== ml_kem768.lengths.secretKey || publicKey.length !== ml_kem768.lengths.publicKey) {
    throw new IdentityUnreadableError("The address key is the wrong length. A new key was not created.");
  }
  return { secretKey, publicKey };
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function b64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromB64url(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function sealOne(plain: string, publicKey: Uint8Array) {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(publicKey);
  const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
  sharedSecret.fill(0);
  const iv = randomBytes(12);
  try {
    const body = gcm(key, iv, INFO).encrypt(new TextEncoder().encode(plain));
    return PREFIX + b64url(concat([new Uint8Array([1]), cipherText, iv, body]));
  } finally {
    key.fill(0);
  }
}

function openOne(token: string, secretKey: Uint8Array) {
  const packed = fromB64url(token.slice(PREFIX.length));
  if (packed[0] !== 1 || packed.length < 1 + EK + 12 + 16) throw new Error("short seal");
  const cipherText = packed.subarray(1, 1 + EK);
  const iv = packed.subarray(1 + EK, 1 + EK + 12);
  const body = packed.subarray(1 + EK + 12);
  const sharedSecret = ml_kem768.decapsulate(cipherText, secretKey);
  const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
  sharedSecret.fill(0);
  try {
    return new TextDecoder().decode(gcm(key, iv, INFO).decrypt(body));
  } finally {
    key.fill(0);
  }
}

function spans(text: string) {
  const found: { start: number; end: number; value: string }[] = [];
  for (const pattern of [IPV6, MAC, IPV4]) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const value = match[0];
      const start = match.index ?? 0;
      const end = start + value.length;
      if (found.some((item) => start < item.end && end > item.start)) continue;
      found.push({ start, end, value });
    }
  }
  return found.sort((left, right) => left.start - right.start);
}

export function sealAddresses(text: string, publicKey: Uint8Array) {
  const found = spans(text);
  if (!found.length) return text;
  let out = "";
  let cursor = 0;
  for (const item of found) {
    out += text.slice(cursor, item.start) + sealOne(item.value, publicKey);
    cursor = item.end;
  }
  return out + text.slice(cursor);
}

export function openAddresses(text: string, secretKey: Uint8Array) {
  return text.replace(TOKEN, (token) => {
    try {
      return openOne(token, secretKey);
    } catch {
      return token;
    }
  });
}

const SK_NAME = "smooth-orion-mlkem768-sk";
const PK_NAME = "smooth-orion-mlkem768-pk";
const VAULT_DB = "smooth-orion-identity";

type VaultRecord = { v: number; iv: string; ct: string; pk: string };
type IdentityBridge = {
  load: () => Promise<{ ok?: boolean; empty?: boolean; unsupported?: boolean; sealed?: boolean; pk?: string }>;
  mint?: () => Promise<{ ok?: boolean; empty?: boolean; unsupported?: boolean; sealed?: boolean; pk?: string }>;
  save: (payload: { v: number; sk: string; pk: string }) => Promise<{ ok?: boolean; pk?: string }>;
  open?: (text: string) => Promise<string>;
  kem?: (op: "enc" | "dec", hex: string) => Promise<{ ct?: string; ss?: string } | null>;
};

let memory: AddressKey | null = null;
let opening: Promise<AddressKey> | null = null;

function bridge(): IdentityBridge | null {
  const host = (globalThis as { OrionIdentity?: IdentityBridge }).OrionIdentity;
  if (!host || typeof host.load !== "function" || typeof host.save !== "function") return null;
  return host;
}

function readLegacy(): AddressKey | null | "broken" {
  if (typeof localStorage === "undefined") return null;
  const secret = localStorage.getItem(SK_NAME);
  const pub = localStorage.getItem(PK_NAME);
  if (!secret && !pub) return null;
  if (!secret || !pub) return "broken";
  try {
    return addressKeyFromHex(secret, pub);
  } catch {
    return "broken";
  }
}

function clearLegacy() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(SK_NAME);
  localStorage.removeItem(PK_NAME);
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(VAULT_DB, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("vault")) open.result.createObjectStore("vault");
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new IdentityUnreadableError());
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction("vault").objectStore("vault").get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new IdentityUnreadableError());
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = db.transaction("vault", "readwrite").objectStore("vault").put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new IdentityUnreadableError());
  });
}

async function readWrapped(): Promise<AddressKey | "empty" | "broken"> {
  if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) return "empty";
  try {
    const db = await idb();
    const record = await idbGet<VaultRecord>(db, "record");
    const aes = await idbGet<CryptoKey>(db, "wrap");
    if (!record && !aes) return "empty";
    if (!record || !aes || record.v !== 2) return "broken";
    const secret = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(record.iv) }, aes, fromHex(record.ct)));
    return addressKeyFromHex(toHex(secret), record.pk);
  } catch {
    return "broken";
  }
}

async function writeWrapped(key: AddressKey) {
  if (!globalThis.crypto?.subtle || typeof indexedDB === "undefined") {
    throw new IdentityUnreadableError("This browser cannot store the address key. A new key was not created.");
  }
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new Uint8Array(key.secretKey);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
  const db = await idb();
  await idbPut(db, "wrap", aes);
  await idbPut(db, "record", { v: 2, iv: toHex(iv), ct: toHex(ct), pk: toHex(key.publicKey) } satisfies VaultRecord);
  const back = await readWrapped();
  if (back === "empty" || back === "broken" || toHex(back.secretKey) !== toHex(key.secretKey)) {
    throw new IdentityUnreadableError("The address key could not be saved. A replacement was not stored.");
  }
}

function publicOnly(pk: string): AddressKey {
  return { publicKey: fromHex(pk), secretKey: new Uint8Array() };
}

let heldSecret: Uint8Array | null = null;

function stash(key: AddressKey): AddressKey {
  if (key.secretKey.length) {
    heldSecret = new Uint8Array(key.secretKey);
    key.secretKey.fill(0);
  }
  return publicOnly(toHex(key.publicKey));
}

export function kemWithKey(op: "enc" | "dec", hex: string, key: AddressKey) {
  const remote = fromHex(hex);
  if (op === "enc") {
    if (remote.length !== ml_kem768.lengths.publicKey) return null;
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(remote);
    try {
      return { ct: toHex(cipherText), ss: toHex(sharedSecret) };
    } finally {
      sharedSecret.fill(0);
    }
  }
  if (remote.length !== (ml_kem768.lengths.cipherText ?? 1088)) return null;
  const sharedSecret = ml_kem768.decapsulate(remote, key.secretKey);
  try {
    return { ss: toHex(sharedSecret) };
  } finally {
    sharedSecret.fill(0);
  }
}

async function keep(key: AddressKey, desktop: IdentityBridge | null) {
  if (desktop) {
    const saved = await desktop.save({ v: 1, sk: toHex(key.secretKey), pk: toHex(key.publicKey) });
    if (!saved?.ok || !saved.pk) throw new IdentityUnreadableError("The address key could not be saved. A replacement was not stored.");
    const check = await desktop.load();
    if (!check?.ok || check.empty || check.pk !== saved.pk) throw new IdentityUnreadableError();
    key.secretKey.fill(0);
    clearLegacy();
    memory = publicOnly(check.pk);
    return memory;
  }
  await writeWrapped(key);
  clearLegacy();
  memory = stash(key);
  return memory;
}

async function resolveKey() {
  let desktop = bridge();
  if (desktop) {
    const loaded = await desktop.load();
    if (!loaded?.ok) throw new IdentityUnreadableError();
    if (loaded.sealed) {
      const pk = loaded.pk || (await desktop.mint?.())?.pk;
      if (!pk) throw new IdentityUnreadableError("The address key could not be saved. A replacement was not stored.");
      memory = publicOnly(pk);
      clearLegacy();
      return memory;
    }
    if (loaded.unsupported) desktop = null;
    else if (!loaded.empty) {
      if (!loaded.pk) throw new IdentityUnreadableError();
      memory = publicOnly(loaded.pk);
      clearLegacy();
      return memory;
    }
  }
  if (!desktop) {
    const wrapped = await readWrapped();
    if (wrapped === "broken") throw new IdentityUnreadableError();
    if (wrapped !== "empty") {
      memory = stash(wrapped);
      clearLegacy();
      return memory;
    }
  }
  const legacy = readLegacy();
  if (legacy === "broken") throw new IdentityUnreadableError();
  if (legacy) {
    try {
      return await keep(legacy, desktop);
    } catch {
      memory = stash(legacy);
      return memory;
    }
  }
  if (desktop?.mint) {
    const minted = await desktop.mint();
    if (!minted?.ok || minted.unsupported || !minted.pk) throw new IdentityUnreadableError("The address key could not be saved. A replacement was not stored.");
    memory = publicOnly(minted.pk);
    clearLegacy();
    return memory;
  }
  return keep(generateAddressKey(), null);
}

/** Open address seals with the device key. The desktop host keeps the secret. */
export async function openOwnAddresses(text: string) {
  await loadAddressKey();
  if (heldSecret?.length) return openAddresses(text, heldSecret);
  const host = bridge();
  if (host?.open) {
    const opened = await host.open(text);
    if (!opened && text) throw new IdentityUnreadableError("The address key could not open this call.");
    return opened;
  }
  throw new IdentityUnreadableError("The address key could not open this call.");
}

export async function encapsulateTo(publicHex: string) {
  await loadAddressKey();
  if (heldSecret?.length) {
    const packed = kemWithKey("enc", publicHex, { publicKey: new Uint8Array(), secretKey: heldSecret });
    if (!packed?.ct || !packed.ss) return null;
    return { ct: packed.ct, ss: fromHex(packed.ss) };
  }
  const host = bridge();
  const packed = await host?.kem?.("enc", publicHex);
  if (!packed?.ct || !packed.ss) return null;
  return { ct: packed.ct, ss: fromHex(packed.ss) };
}

export async function decapsulateFrom(ctHex: string) {
  await loadAddressKey();
  if (heldSecret?.length) {
    const packed = kemWithKey("dec", ctHex, { publicKey: new Uint8Array(), secretKey: heldSecret });
    return packed?.ss ? fromHex(packed.ss) : null;
  }
  const host = bridge();
  const packed = await host?.kem?.("dec", ctHex);
  return packed?.ss ? fromHex(packed.ss) : null;
}

/** Open the device address key. A stored key that cannot be read is left in place. */
export function loadAddressKey() {
  if (memory) return Promise.resolve(memory);
  if (!opening) {
    opening = resolveKey().finally(() => {
      opening = null;
    });
  }
  return opening;
}

export function browserAddressKey(): AddressKey {
  if (memory) return memory;
  const legacy = readLegacy();
  if (legacy === "broken") throw new IdentityUnreadableError();
  if (legacy) {
    memory = stash(legacy);
    return memory;
  }
  throw new IdentityUnreadableError("The address key is not open yet. A new key was not created.");
}
