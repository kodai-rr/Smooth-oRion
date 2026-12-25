import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";

/** Device ids, relay joins, and room notes stay on ML-KEM-768 and ML-DSA-65. */
export const ID_SCHEME = "ML-DSA-65 + ML-KEM-768 + HKDF-SHA-256 + AES-256-GCM";

export const KEM_PK = ml_kem768.lengths.publicKey;
export const DSA_PK = ml_dsa65.lengths.publicKey;
export const DSA_SK = ml_dsa65.lengths.secretKey;
export const DSA_SIG = ml_dsa65.lengths.signature;

export type SignedWho = {
  name: string;
  device: string;
  kem: string;
  dsa: string;
  sig: string;
};

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function fromHex(value: string) {
  if (typeof value !== "string" || value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

export function b64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function fromB64url(value: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

/** Eight hex characters from the ML-KEM-768 address public key. */
export function deviceIdFromKem(kemHex: string) {
  const kem = fromHex(kemHex);
  if (!kem || kem.length !== KEM_PK) return "";
  return toHex(sha256(kem).subarray(0, 4));
}

export function kemHexOk(value: string) {
  const kem = fromHex(value);
  return Boolean(kem && kem.length === KEM_PK);
}

export function dsaHexOk(value: string) {
  const dsa = fromB64url(value) || fromHex(value);
  return Boolean(dsa && dsa.length === DSA_PK);
}

function dsaBytes(value: string) {
  const packed = fromB64url(value);
  if (packed && packed.length === DSA_PK) return packed;
  const hex = fromHex(value);
  return hex && hex.length === DSA_PK ? hex : null;
}

function sigBytes(value: string) {
  const packed = fromB64url(value);
  if (packed && packed.length === DSA_SIG) return packed;
  const hex = fromHex(value);
  return hex && hex.length === DSA_SIG ? hex : null;
}

export function verifyDsa(sig: string, body: Uint8Array, dsa: string) {
  const signature = sigBytes(sig);
  const owner = dsaBytes(dsa);
  if (!signature || !owner) return false;
  try {
    return ml_dsa65.verify(signature, body, owner);
  } catch {
    return false;
  }
}

export function relayBody(who: { name: string; device: string; kem: string; dsa: string }) {
  return new TextEncoder().encode(["orion-relay-v1", who.name, who.device, who.kem.toLowerCase(), who.dsa].join("\n"));
}

export function frameBody(iv: string, data: string, kem: string, dsa: string) {
  return new TextEncoder().encode(["orion-frame-v1", iv, data, kem.toLowerCase(), dsa].join("\n"));
}

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

export function noteBody(note: Record<string, unknown>) {
  const copy = { ...note };
  delete copy.sig;
  return new TextEncoder().encode(`orion-note-v1\n${stableJson(copy)}`);
}

/** Accept a relay identity only when ML-DSA-65 binds the name to this ML-KEM device. */
export function verifyRelayWho(input: { name?: string; device?: string; kem?: string; dsa?: string; sig?: string }): SignedWho | null {
  const name = (input.name || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  const kem = (input.kem || "").trim().toLowerCase();
  const dsa = (input.dsa || "").trim();
  const sig = (input.sig || "").trim();
  const device = deviceIdFromKem(kem);
  if (!device || (input.device || "").trim().toLowerCase() !== device) return null;
  if (!dsaHexOk(dsa) || !sig) return null;
  if (!verifyDsa(sig, relayBody({ name, device, kem, dsa }), dsa)) return null;
  return { name, device, kem, dsa, sig };
}

export function verifyFrameSig(input: { iv?: string; data?: string; kem?: string; dsa?: string; sig?: string }) {
  const iv = typeof input.iv === "string" ? input.iv : "";
  const data = typeof input.data === "string" ? input.data : "";
  const kem = (input.kem || "").trim().toLowerCase();
  const dsa = (input.dsa || "").trim();
  const sig = (input.sig || "").trim();
  if (!iv || !data || !deviceIdFromKem(kem) || !dsaHexOk(dsa) || !sig) return false;
  return verifyDsa(sig, frameBody(iv, data, kem, dsa), dsa);
}

export function verifyNoteSig(note: Record<string, unknown>) {
  const kem = typeof note.kem === "string" ? note.kem.trim().toLowerCase() : "";
  const dsa = typeof note.dsa === "string" ? note.dsa.trim() : "";
  const sig = typeof note.sig === "string" ? note.sig.trim() : "";
  const device = deviceIdFromKem(kem);
  if (!device || !dsaHexOk(dsa) || !sig) return "";
  if (typeof note.device === "string" && note.device && note.device !== device) return "";
  if (!verifyDsa(sig, noteBody(note), dsa)) return "";
  return device;
}
