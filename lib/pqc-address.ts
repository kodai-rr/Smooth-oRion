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

export function fromHex(value: string) {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return bytes;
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

export function browserAddressKey(): AddressKey {
  if (typeof localStorage === "undefined") return generateAddressKey();
  const secret = localStorage.getItem(SK_NAME);
  const pub = localStorage.getItem(PK_NAME);
  if (secret && pub && secret.length > 64 && pub.length > 64) {
    return { secretKey: fromHex(secret), publicKey: fromHex(pub) };
  }
  const fresh = generateAddressKey();
  localStorage.setItem(SK_NAME, toHex(fresh.secretKey));
  localStorage.setItem(PK_NAME, toHex(fresh.publicKey));
  return fresh;
}
