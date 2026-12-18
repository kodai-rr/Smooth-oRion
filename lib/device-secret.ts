const DB = "smooth-orion-device";

type IdentityHost = {
  recoveryLoad?: () => Promise<string | null>;
  recoverySave?: (value: string) => Promise<boolean>;
};

type AndroidHost = {
  secretLoad?: (name: string) => Promise<string>;
  secretSave?: (name: string, body: string) => Promise<string>;
};

function desktop() {
  const host = (globalThis as { OrionIdentity?: IdentityHost }).OrionIdentity;
  return host?.recoveryLoad && host.recoverySave ? host : null;
}

function android() {
  const host = (globalThis as { SmoothOrion?: AndroidHost }).SmoothOrion;
  return host?.secretLoad && host.secretSave ? host : null;
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("vault")) open.result.createObjectStore("vault");
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction("vault").objectStore("vault").get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown) {
  return new Promise<void>((resolve, reject) => {
    const request = db.transaction("vault", "readwrite").objectStore("vault").put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function aesKey(db: IDBDatabase) {
  const existing = await idbGet<CryptoKey>(db, "wrap");
  if (existing) return existing;
  const created = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await idbPut(db, "wrap", created);
  return created;
}

/** Read a named device secret. Null means the stored copy could not be opened. */
export async function readDeviceSecret(name: string): Promise<string | null> {
  const host = desktop();
  if (name === "name-recovery" && host?.recoveryLoad) return host.recoveryLoad();
  const phone = android();
  if (phone?.secretLoad) {
    try {
      const packed = JSON.parse(await phone.secretLoad(name) || "{\"ok\":false}") as { ok?: boolean; value?: string };
      return packed.ok && typeof packed.value === "string" ? packed.value : packed.ok ? "" : null;
    } catch {
      return null;
    }
  }
  if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) return "";
  const db = await idb();
  const record = await idbGet<{ v: number; iv: string; ct: string }>(db, name);
  if (!record) return "";
  try {
    const iv = Uint8Array.from(BufferLike(record.iv));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aesKey(db), Uint8Array.from(BufferLike(record.ct)));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

function BufferLike(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Save a named device secret. False means an existing copy could not be opened, so it was left alone. */
export async function writeDeviceSecret(name: string, value: string): Promise<boolean> {
  if (value.length > 8000) return false;
  const host = desktop();
  if (name === "name-recovery" && host?.recoverySave) return (await host.recoverySave(value)) === true;
  const phone = android();
  if (phone?.secretSave) return await phone.secretSave(name, value) === "1";
  if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) return false;
  const db = await idb();
  const current = await idbGet<{ v: number; iv: string; ct: string }>(db, name);
  const key = await aesKey(db);
  if (current) {
    try {
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: Uint8Array.from(BufferLike(current.iv)) }, key, Uint8Array.from(BufferLike(current.ct)));
    } catch {
      return false;
    }
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value)));
  await idbPut(db, name, { v: 1, iv: hex(iv), ct: hex(ct) });
  return true;
}
