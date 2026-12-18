const { gcm } = require("@noble/ciphers/aes.js");
const { hkdf } = require("@noble/hashes/hkdf.js");
const { sha256 } = require("@noble/hashes/sha2.js");
const { ml_kem768 } = require("@noble/post-quantum/ml-kem.js");
const { randomBytes } = require("@noble/post-quantum/utils.js");

const INFO = new TextEncoder().encode("smooth-orion address ML-KEM-768 AES-256-GCM v1");
const PREFIX = "orionpqc1.";
const TOKEN = /orionpqc1\.[A-Za-z0-9_-]+/g;
const MAC = /(?<![A-Za-z0-9])(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}(?![A-Za-z0-9])/g;
const IPV6 = /(?<![A-Za-z0-9:])(?:(?:[0-9a-fA-F]{1,4}:){1,7}:|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|:(?::[0-9a-fA-F]{1,4}){1,7}|::)(?![A-Za-z0-9:])/g;
const IPV4 = /(?<![0-9])(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)(?![0-9])/g;
const EK = ml_kem768.lengths.cipherText ?? 1088;

function toHex(bytes) {
  return Buffer.from(bytes).toString("hex");
}

function fromHex(value) {
  if (typeof value !== "string" || value.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(value)) throw new Error("bad hex");
  return new Uint8Array(Buffer.from(value, "hex"));
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function b64url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

function fromB64url(value) {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

function keygen() {
  const seed = randomBytes(64);
  try {
    const key = ml_kem768.keygen(seed);
    return { sk: toHex(key.secretKey), pk: toHex(key.publicKey) };
  } finally {
    seed.fill(0);
  }
}

function valid(sk, pk) {
  return typeof sk === "string" && typeof pk === "string" && fromHex(sk).length === ml_kem768.lengths.secretKey && fromHex(pk).length === ml_kem768.lengths.publicKey;
}

function sealOne(plain, publicKey) {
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

function openOne(token, secretKey) {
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

function spans(text) {
  const found = [];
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

function sealAddresses(text, publicKeyHex) {
  const publicKey = fromHex(publicKeyHex);
  if (publicKey.length !== ml_kem768.lengths.publicKey) throw new Error("bad key");
  const found = spans(String(text || ""));
  if (!found.length) return String(text || "");
  let out = "";
  let cursor = 0;
  for (const item of found) {
    out += text.slice(cursor, item.start) + sealOne(item.value, publicKey);
    cursor = item.end;
  }
  return out + text.slice(cursor);
}

function openAddresses(text, secretHex) {
  const secretKey = fromHex(secretHex);
  if (secretKey.length !== ml_kem768.lengths.secretKey) throw new Error("bad key");
  return String(text || "").replace(TOKEN, (token) => {
    try {
      return openOne(token, secretKey);
    } catch {
      return token;
    }
  });
}

function kem(op, hex, secretHex) {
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
  if (remote.length !== EK) return null;
  const sharedSecret = ml_kem768.decapsulate(remote, fromHex(secretHex));
  try {
    return { ss: toHex(sharedSecret) };
  } finally {
    sharedSecret.fill(0);
  }
}

module.exports = { keygen, valid, sealAddresses, openAddresses, kem };
