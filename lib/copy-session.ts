export type CopySession = {
  id: string;
  kind: "photo" | "voice" | "file";
  mime: string;
  name: string;
  bytes: ArrayBuffer;
  at: number;
};

const DB = "smooth-orion-copy";
const STORE = "copies";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function ready() {
  return typeof indexedDB !== "undefined";
}

export function copyId(value: string) {
  return /^[a-f0-9]{16}$/.test(value) ? value : "";
}

export async function saveCopy(session: CopySession) {
  const id = copyId(session.id);
  if (!ready() || !id || session.bytes.byteLength < 1) return false;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ ...session, id });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return true;
}

export async function readCopy(id: string) {
  const key = copyId(id);
  if (!ready() || !key) return null;
  const db = await openDb();
  const row = await new Promise<CopySession | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as CopySession | undefined) || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  if (!row || !(row.bytes instanceof ArrayBuffer) || row.bytes.byteLength < 1) return null;
  return row;
}

export async function dropCopy(id: string) {
  const key = copyId(id);
  if (!ready() || !key) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listCopies() {
  if (!ready()) return [] as CopySession[];
  const db = await openDb();
  const rows = await new Promise<CopySession[]>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as CopySession[]) || []);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return rows.filter((row) => copyId(row.id) && row.bytes instanceof ArrayBuffer && row.bytes.byteLength > 0);
}

export function copyBytes(session: CopySession) {
  return new Uint8Array(session.bytes.slice(0));
}
