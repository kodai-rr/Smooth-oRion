const encoder = new TextEncoder();
const decoder = new TextDecoder();

const SECRET = "kodai-lounge-seal-v1-9f3c2a";
const SALT = encoder.encode("kodai-community-lounge");

export const roomPassword = SECRET;

export type SealedMessage = {
  v: 1;
  iv: string;
  ct: string;
};

type ChatPayload = {
  name: string;
  text: string;
  at: number;
};

let keyPromise: Promise<CryptoKey> | null = null;

function roomKey() {
  if (!keyPromise) {
    keyPromise = crypto.subtle
      .importKey("raw", encoder.encode(SECRET), "PBKDF2", false, ["deriveKey"])
      .then((material) =>
        crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: SALT, iterations: 120_000, hash: "SHA-256" },
          material,
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        ),
      );
  }
  return keyPromise;
}

function bytesToB64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function sealChat(payload: ChatPayload): Promise<SealedMessage> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await roomKey(), encoder.encode(JSON.stringify(payload)));
  return { v: 1, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(cipher)) };
}

export async function openChat(data: unknown): Promise<ChatPayload | null> {
  if (!data || typeof data !== "object") return null;
  const record = data as { v?: unknown; iv?: unknown; ct?: unknown };
  if (record.v !== 1 || typeof record.iv !== "string" || typeof record.ct !== "string") return null;
  try {
    const iv = b64ToBytes(record.iv);
    const ct = b64ToBytes(record.ct);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await roomKey(), ct);
    const parsed = JSON.parse(decoder.decode(plain)) as { name?: unknown; text?: unknown; at?: unknown };
    if (typeof parsed.text !== "string") return null;
    const text = parsed.text.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) return null;
    const name = typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim().slice(0, 24) : "Guest";
    const at = typeof parsed.at === "number" && Number.isFinite(parsed.at) ? parsed.at : Date.now();
    return { name, text, at };
  } catch {
    return null;
  }
}
