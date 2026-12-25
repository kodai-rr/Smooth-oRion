import { isStationRef } from "./broadcast";
import { isKeptName, normalizeName } from "./name-chain";
import { verifyNoteSig } from "./pqc-id";
import { signNote } from "./pqc-identity";
import { allowedReact } from "./reaction";
import { rememberSeal } from "./replay";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function allowedReactSignal(text: string) {
  const match = text.match(/^react:[0-9a-f-]{8,80}:(.+)$/);
  return Boolean(match && allowedReact(match[1]));
}

export type SealedMessage = {
  v: 2;
  iv: string;
  ct: string;
};

export type RoomNote = {
  name: string;
  text: string;
  at: number;
  kind: "chat" | "activity" | "invite" | "hello" | "roster" | "close" | "station" | "news" | "signal" | "board";
  on?: boolean;
  room?: string;
  pass?: string;
  reply?: string;
  replyText?: string;
  id?: string;
  show?: string;
  photo?: string;
  topic?: string;
  device?: string;
  kem?: string;
  dsa?: string;
  sig?: string;
};

export type RoomChannel = {
  roomId: string;
  password: string;
  key: CryptoKey;
};

async function shaHex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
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

export async function openChannel(roomName: string, passphrase: string): Promise<RoomChannel> {
  const name = roomName.trim().toLowerCase();
  const roomId = (await shaHex(`smooth-orion-room:${name}`)).slice(0, 32);
  const password = await shaHex(`smooth-orion-signal:${name}:${passphrase}`);
  const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: encoder.encode(`smooth-orion-room-key:${name}`), iterations: 210_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { roomId, password, key };
}

export async function openFriendChannel(roomName: string, shared: ArrayBuffer): Promise<RoomChannel> {
  const name = roomName.trim().toLowerCase();
  const roomId = (await shaHex(`smooth-orion-friend-room:${name}`)).slice(0, 32);
  const raw = new Uint8Array(shared);
  const password = await shaHex(`smooth-orion-friend-signal:${name}:${bytesToB64(raw)}`);
  const material = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode(`smooth-orion-friend-key:${name}`), info: encoder.encode("aes-gcm") },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { roomId, password, key };
}

export async function openFriendDirect(shared: ArrayBuffer): Promise<RoomChannel> {
  const raw = new Uint8Array(shared);
  const token = bytesToB64(raw);
  const roomId = (await shaHex(`smooth-orion-friend-direct:${token}`)).slice(0, 32);
  const password = await shaHex(`smooth-orion-friend-direct-signal:${token}`);
  const material = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("smooth-orion-friend-direct-key"), info: encoder.encode("aes-gcm") },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { roomId, password, key };
}

export async function sealNote(payload: RoomNote, key: CryptoKey): Promise<SealedMessage> {
  const signed = await signNote({ ...payload });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(signed)));
  return { v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(cipher)) };
}

export async function openNote(data: unknown, key: CryptoKey): Promise<RoomNote | null> {
  if (!data || typeof data !== "object") return null;
  const record = data as { v?: unknown; iv?: unknown; ct?: unknown };
  if (record.v !== 2 || typeof record.iv !== "string" || typeof record.ct !== "string") return null;
  const seal = `${record.iv}.${record.ct}`;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(record.iv) }, key, b64ToBytes(record.ct));
    const parsed = JSON.parse(decoder.decode(plain)) as Partial<RoomNote>;
    const kind =
      parsed.kind === "activity" || parsed.kind === "chat" || parsed.kind === "invite" || parsed.kind === "hello" || parsed.kind === "roster" || parsed.kind === "close" || parsed.kind === "station" || parsed.kind === "news" || parsed.kind === "signal" || parsed.kind === "board"
        ? parsed.kind
        : null;
    if (!kind) return null;
    const raw = typeof parsed.text === "string" ? parsed.text.trim() : "";
    const text = kind === "board" ? raw.slice(0, 24000) : kind === "roster" ? raw.slice(0, 2000) : kind === "news" ? raw.slice(0, 800) : raw.replace(/\s+/g, " ").slice(0, 500);
    if (kind === "news" && !text.startsWith("{")) return null;
    if (kind === "board" && !text.startsWith("[")) return null;
    if (kind === "chat" && !text) return null;
    if (kind === "station" && !isStationRef(text)) return null;
    if (kind === "close" && text !== "end") return null;
    if (kind === "signal" && text !== "typing" && text !== "call:ask" && text !== "call:ask:audio" && text !== "call:ask:video" && text !== "call:accept" && text !== "call:end" && text !== "kick" && text !== "leave" && text !== "unfriend" && text !== "block" && !/^kick:\S.{0,40}$/.test(text) && !/^call:(mic|cam|screen):(on|off)$/.test(text) && !/^seen:[0-9a-f-]{8,80}$/i.test(text) && !allowedReactSignal(text)) return null;
    const reply = typeof parsed.reply === "string" && /^[0-9a-f-]{8,80}$/i.test(parsed.reply) ? parsed.reply : "";
    const replyText = typeof parsed.replyText === "string" ? parsed.replyText.replace(/\s+/g, " ").trim().slice(0, 140) : "";
    const name = typeof parsed.name === "string" && isKeptName(normalizeName(parsed.name)) ? normalizeName(parsed.name) : "smon";
    const at = typeof parsed.at === "number" && Number.isFinite(parsed.at) ? parsed.at : Date.now();
    const id = typeof parsed.id === "string" && /^[0-9a-f-]{8,80}$/i.test(parsed.id) ? parsed.id : "";
    const shown = typeof parsed.show === "string" ? parsed.show.replace(/\s+/g, " ").trim().slice(0, 24) : "";
    const show = shown && /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(shown) ? shown : "";
    const device = verifyNoteSig(parsed as Record<string, unknown>);
    if (!device) return null;
    const kem = typeof parsed.kem === "string" ? parsed.kem.trim().toLowerCase() : "";
    const room = typeof parsed.room === "string" ? parsed.room.trim().slice(0, 40) : "";
    const pass = typeof parsed.pass === "string" ? parsed.pass.slice(0, 160) : "";
    const photo = typeof parsed.photo === "string" && parsed.photo.startsWith("data:image/jpeg;base64,") && parsed.photo.length <= 90000 ? parsed.photo : "";
    const topicRaw = typeof parsed.topic === "string" ? parsed.topic.trim().toLowerCase() : "";
    const topic = /^(general|technology|gaming|science|development|entertainment|help|community)$/.test(topicRaw) ? topicRaw : "";
    if (kind === "invite" && (!room || pass.length < 8)) return null;
    if (!await rememberSeal(seal)) return null;
    return { name, text, at, kind, on: parsed.on !== false, room, pass, reply, replyText, id, show, photo, device, kem, ...(topic ? { topic } : {}) };
  } catch {
    return null;
  }
}
