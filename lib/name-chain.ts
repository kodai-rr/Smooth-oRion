import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { randomBytes } from "@noble/post-quantum/utils.js";
import { readDeviceSecret, writeDeviceSecret } from "./device-secret";

/** Peer-replicated hash chain. Claims are ML-DSA-65 signed. The signing key is sealed with ML-KEM-768. */
export const NAME_SCHEME = "ML-DSA-65 + ML-KEM-768 + HKDF-SHA-256 + AES-256-GCM";

const INFO = new TextEncoder().encode("smooth-orion name ML-KEM-768 AES-256-GCM v1");
const CHAIN_KEY = "smooth-orion-name-chain";
const RECOVERY_KEY = "smooth-orion-name-recovery";
const OWNER_KEY = "smooth-orion-name-owner";
export const GENESIS = "0".repeat(64);
const RECOVERY_PREFIX = "orionname1.";
const DSA_PK = ml_dsa65.lengths.publicKey;
const DSA_SK = ml_dsa65.lengths.secretKey;
const DSA_SIG = ml_dsa65.lengths.signature;
const KEM_SK = ml_kem768.lengths.secretKey ?? 2400;
const KEM_CT = ml_kem768.lengths.cipherText ?? 1088;
const DSA_SK_LEN = DSA_SK ?? 4032;
const VAULT_LEN = 1 + KEM_CT + 12 + DSA_SK_LEN + 16;

export type NameBlock = {
  v: 1;
  name: string;
  owner: string;
  vault: string;
  at: number;
  prev: string;
  sig: string;
  id: string;
  op?: "release";
};

const pending: unknown[] = [];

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
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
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

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function graphemes(value: string) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].map((part) => part.segment);
  }
  return [...value];
}

export function normalizeName(value: string) {
  return graphemes(value.normalize("NFC"))
    .filter((part) => part.trim())
    .slice(0, 16)
    .map((part) => (/^\p{L}$/u.test(part) ? part.toLowerCase() : part))
    .join("");
}

export function isKeptName(value: string) {
  const parts = graphemes(value);
  return parts.length > 0 && parts.length <= 16 && parts.every((part) => part === "_" || part === "-" || /^[\p{L}\p{Nd}]$/u.test(part) || /\p{Extended_Pictographic}/u.test(part));
}

function canonical(block: Pick<NameBlock, "name" | "owner" | "vault" | "at" | "prev" | "op">) {
  const lines = ["orion-name-v1", block.name, block.owner, block.vault, String(block.at), block.prev];
  if (block.op === "release") lines.push("release");
  return new TextEncoder().encode(lines.join("\n"));
}

function sealSigningKey(secretKey: Uint8Array) {
  const kem = ml_kem768.keygen();
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(kem.publicKey);
  const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
  sharedSecret.fill(0);
  const iv = randomBytes(12);
  try {
    const body = gcm(key, iv, INFO).encrypt(secretKey);
    return { vault: b64url(concat([new Uint8Array([1]), cipherText, iv, body])), recovery: RECOVERY_PREFIX + b64url(kem.secretKey) };
  } finally {
    key.fill(0);
    kem.publicKey.fill(0);
  }
}

function openSigningKey(vault: string, recovery: string) {
  if (!recovery.startsWith(RECOVERY_PREFIX)) return null;
  const kemSk = fromB64url(recovery.slice(RECOVERY_PREFIX.length));
  const packed = fromB64url(vault);
  if (!kemSk || kemSk.length !== KEM_SK || !packed || packed.length !== VAULT_LEN || packed[0] !== 1) return null;
  const cipherText = packed.subarray(1, 1 + KEM_CT);
  const iv = packed.subarray(1 + KEM_CT, 1 + KEM_CT + 12);
  const body = packed.subarray(1 + KEM_CT + 12);
  try {
    const sharedSecret = ml_kem768.decapsulate(cipherText, kemSk);
    const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
    sharedSecret.fill(0);
    try {
      return gcm(key, iv, INFO).decrypt(body);
    } finally {
      key.fill(0);
    }
  } catch {
    return null;
  }
}

let recoveryMemory: string | null = null;
let hostedName: string | null = null;

type NameHost = { nameOp: (op: string, body: string) => Promise<string> };

function nameHost(): NameHost | null {
  const host = (globalThis as { SmoothOrion?: NameHost }).SmoothOrion;
  return host?.nameOp ? host : null;
}

function recoveryNow() {
  if (nameHost()) return "";
  return recoveryMemory !== null ? recoveryMemory : readStorage(RECOVERY_KEY);
}

/** Android keeps the recovery secret outside the chat page. */
export function recoveryHeldByDevice() {
  return nameHost() !== null;
}

export async function revealRecovery() {
  const host = nameHost();
  if (!host) return localRecovery();
  await host.nameOp("reveal", "{}");
  return "";
}

export async function hydrateRecovery() {
  const host = nameHost();
  if (host) {
    try {
      const parsed = JSON.parse(await host.nameOp("status", "{}")) as { name?: string };
      hostedName = typeof parsed.name === "string" ? parsed.name : "";
    } catch {
      hostedName = "";
    }
    recoveryMemory = "";
    return "";
  }
  if (recoveryMemory !== null) return recoveryMemory;
  const stored = await readDeviceSecret("name-recovery");
  if (stored === null) {
    recoveryMemory = readStorage(RECOVERY_KEY);
    return recoveryMemory;
  }
  if (stored) {
    recoveryMemory = stored;
    if (typeof window !== "undefined") window.localStorage.removeItem(RECOVERY_KEY);
    return recoveryMemory;
  }
  const legacy = readStorage(RECOVERY_KEY);
  recoveryMemory = legacy;
  if (legacy && await writeDeviceSecret("name-recovery", legacy) && typeof window !== "undefined") window.localStorage.removeItem(RECOVERY_KEY);
  return recoveryMemory;
}

async function persistRecovery(value: string) {
  recoveryMemory = value;
  if (await writeDeviceSecret("name-recovery", value)) {
    if (typeof window !== "undefined") window.localStorage.removeItem(RECOVERY_KEY);
    return;
  }
  if (await readDeviceSecret("name-recovery") === null) return;
  writeStorage(RECOVERY_KEY, value);
}

function readStorage(key: string) {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(key) ?? "";
}

function writeStorage(key: string, value: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, value);
}

export function loadChain(): NameBlock[] {
  try {
    const parsed = JSON.parse(readStorage(CHAIN_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === "object") as NameBlock[];
  } catch {
    return [];
  }
}

function saveChain(chain: NameBlock[]) {
  writeStorage(CHAIN_KEY, JSON.stringify(chain));
}

function known(chain: NameBlock[], id: string) {
  return id === GENESIS || chain.some((block) => block.id === id);
}

function later(left: NameBlock, right: NameBlock) {
  return left.at > right.at || (left.at === right.at && left.id > right.id);
}

/** The claim that currently holds a name. A release from that owner frees it for anyone. */
export function activeHolder(name: string, chain = loadChain()) {
  const clean = normalizeName(name);
  if (!isKeptName(clean)) return null;
  const events = chain.filter((block) => block.name === clean);
  events.sort((left, right) => left.at - right.at || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  let holder: NameBlock | null = null;
  for (const block of events) {
    if (block.op === "release") {
      if (holder && holder.owner === block.owner && later(block, holder)) holder = null;
    } else if (!holder) holder = block;
  }
  return holder;
}

export function reservedNames(chain = loadChain()) {
  return [...new Set(chain.map((block) => block.name))].filter((name) => activeHolder(name, chain));
}

const liveNames = new Set<string>();

/** Names currently shown by peers on this network. Replaced as people come and go. */
export function setLiveNames(names: string[]) {
  liveNames.clear();
  for (const name of names) {
    const clean = normalizeName(name);
    if (isKeptName(clean)) liveNames.add(clean);
  }
}

export function takenNames(chain = loadChain()) {
  return new Set([...reservedNames(chain), ...liveNames]);
}

/** True when a peer who is connected right now is already using this name. */
export function connectedPeerHas(name: string) {
  const clean = normalizeName(name);
  return isKeptName(clean) && liveNames.has(clean);
}

/** True when another peer already holds this name, on the chain or live in the room. */
export function nameInUse(name: string, chain = loadChain()) {
  const clean = normalizeName(name);
  if (!isKeptName(clean)) return false;
  if (keptHandle(chain) === clean) return false;
  if (activeHolder(clean, chain)) return true;
  return liveNames.has(clean);
}

export function ownerBlock(name: string, chain = loadChain()) {
  return activeHolder(name, chain);
}

function adopt(chain: NameBlock[], block: NameBlock) {
  if (chain.some((item) => item.id === block.id)) return chain;
  const next = [...chain, block];
  saveChain(next);
  return next;
}

function parseBlock(input: unknown): NameBlock | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Partial<NameBlock>;
  if (record.v !== 1) return null;
  if (record.op != null && record.op !== "release") return null;
  if (typeof record.name !== "string" || !isKeptName(record.name)) return null;
  if (typeof record.owner !== "string" || typeof record.vault !== "string" || typeof record.sig !== "string") return null;
  if (typeof record.prev !== "string" || !/^[0-9a-f]{64}$/.test(record.prev)) return null;
  if (typeof record.at !== "number" || !Number.isSafeInteger(record.at) || record.at <= 0) return null;
  const owner = fromB64url(record.owner);
  const sig = fromB64url(record.sig);
  const vault = fromB64url(record.vault);
  if (!owner || owner.length !== DSA_PK || !sig || sig.length !== DSA_SIG || !vault || vault.length !== VAULT_LEN) return null;
  const op = record.op === "release" ? "release" : undefined;
  const body = canonical({ name: record.name, owner: record.owner, vault: record.vault, at: record.at, prev: record.prev, op });
  const id = toHex(sha256(concat([body, sig])));
  if (typeof record.id === "string" && record.id !== id) return null;
  if (!ml_dsa65.verify(sig, body, owner)) return null;
  return { v: 1, name: record.name, owner: record.owner, vault: record.vault, at: record.at, prev: record.prev, sig: record.sig, id, ...(op ? { op } : {}) };
}

export function classifyBlock(input: unknown): "invalid" | "duplicate" | "waiting" | "ready" {
  const block = parseBlock(input);
  if (!block) return "invalid";
  const chain = loadChain();
  if (chain.some((item) => item.id === block.id)) return "duplicate";
  if (!known(chain, block.prev)) return "waiting";
  return "ready";
}

/** Validate a peer record and append it. Returns blocks newly stored, parents before children. */
export function acceptBlock(input: unknown): NameBlock[] {
  const block = parseBlock(input);
  if (!block) return [];
  let chain = loadChain();
  if (chain.some((item) => item.id === block.id)) return [];
  if (!known(chain, block.prev)) {
    if (pending.length < 32) pending.push(input);
    return [];
  }
  chain = adopt(chain, block);
  const added = [block];
  let moved = true;
  while (moved) {
    moved = false;
    for (let index = 0; index < pending.length; index += 1) {
      const next = parseBlock(pending[index]);
      if (!next) {
        pending.splice(index, 1);
        index -= 1;
        continue;
      }
      if (!known(chain, next.prev) || chain.some((item) => item.id === next.id)) continue;
      pending.splice(index, 1);
      chain = adopt(chain, next);
      added.push(next);
      moved = true;
      break;
    }
  }
  return added;
}

export function keptHandle(chain = loadChain()) {
  if (nameHost()) return hostedName || null;
  const recovery = recoveryNow();
  if (!recovery) return null;
  const ownerId = readStorage(OWNER_KEY);
  const preferred = chain.find((block) => block.id === ownerId);
  const candidates = preferred ? [preferred, ...chain.filter((block) => block.id !== ownerId)] : chain;
  for (const block of candidates) {
    const winning = activeHolder(block.name, chain);
    if (!winning || winning.id !== block.id) continue;
    const secret = openSigningKey(block.vault, recovery);
    if (!secret) continue;
    try {
      const owner = b64url(ml_dsa65.getPublicKey(secret));
      if (owner === block.owner) return block.name;
    } finally {
      secret.fill(0);
    }
  }
  return null;
}

export async function claimName(value: string) {
  const host = nameHost();
  if (host) {
    try {
      const parsed = JSON.parse(await host.nameOp("claim", JSON.stringify({ value }))) as { error?: string; name?: string; block?: NameBlock };
      if (!parsed.name || !parsed.block) return { error: parsed.error || "That name could not be reserved." } as const;
      hostedName = parsed.name;
      return { name: parsed.name, recovery: "", block: parsed.block } as const;
    } catch {
      return { error: "That name could not be reserved." } as const;
    }
  }
  const name = normalizeName(value);
  if (!isKeptName(name)) return { error: "Use letters, numbers, underscores, dashes, or emoji, up to 16." } as const;
  const chain = loadChain();
  if (keptHandle(chain)) return { error: "You already keep a name. Restore it with your recovery key." } as const;
  if (nameInUse(name, chain)) return { error: "That name is already kept." } as const;
  const seed = randomBytes(32);
  const signatureKey = ml_dsa65.keygen(seed);
  seed.fill(0);
  try {
    const sealed = sealSigningKey(signatureKey.secretKey);
    const prev = chain.length ? chain[chain.length - 1].id : GENESIS;
    const body = {
      v: 1 as const,
      name,
      owner: b64url(signatureKey.publicKey),
      vault: sealed.vault,
      at: Date.now(),
      prev,
    };
    const message = canonical(body);
    const sigBytes = ml_dsa65.sign(message, signatureKey.secretKey);
    const block: NameBlock = { ...body, sig: b64url(sigBytes), id: toHex(sha256(concat([message, sigBytes]))) };
    const added = acceptBlock(block);
    if (!added.some((item) => item.id === block.id)) return { error: "That name could not be reserved." } as const;
    await persistRecovery(sealed.recovery);
    writeStorage(OWNER_KEY, block.id);
    return { name, recovery: sealed.recovery, block } as const;
  } finally {
    signatureKey.secretKey.fill(0);
    signatureKey.publicKey.fill(0);
  }
}

export async function restoreName(token: string) {
  const host = nameHost();
  if (host) {
    try {
      const parsed = JSON.parse(await host.nameOp("restore", JSON.stringify({ token }))) as { error?: string; name?: string };
      if (!parsed.name) return { error: parsed.error || "That recovery key does not match a kept name." } as const;
      hostedName = parsed.name;
      return { name: parsed.name } as const;
    } catch {
      return { error: "That recovery key does not match a kept name." } as const;
    }
  }
  await hydrateRecovery();
  const recovery = token.trim();
  if (!recovery.startsWith(RECOVERY_PREFIX)) return { error: "That recovery key does not match a kept name." } as const;
  const chain = loadChain();
  for (const block of chain) {
    const winning = activeHolder(block.name, chain);
    if (!winning || winning.id !== block.id) continue;
    const secret = openSigningKey(block.vault, recovery);
    if (!secret) continue;
    try {
      const owner = b64url(ml_dsa65.getPublicKey(secret));
      if (owner !== block.owner) continue;
      await persistRecovery(recovery);
      writeStorage(OWNER_KEY, block.id);
      return { name: block.name } as const;
    } finally {
      secret.fill(0);
    }
  }
  return { error: "That recovery key does not match a kept name." } as const;
}

export async function releaseName() {
  const host = nameHost();
  if (host) {
    try {
      const parsed = JSON.parse(await host.nameOp("release", "{}")) as { error?: string; name?: string; notice?: string; block?: NameBlock };
      if (!parsed.name || !parsed.block || !parsed.notice) return { error: parsed.error || "No permanent name to delete." } as const;
      hostedName = "";
      return { name: parsed.name, notice: parsed.notice, block: parsed.block } as const;
    } catch {
      return { error: "No permanent name to delete." } as const;
    }
  }
  await hydrateRecovery();
  const chain = loadChain();
  const name = keptHandle(chain);
  const recovery = recoveryNow();
  const block = name ? activeHolder(name, chain) : null;
  if (!name || !block || !recovery) return { error: "No permanent name to delete." } as const;
  const secret = openSigningKey(block.vault, recovery);
  if (!secret) return { error: "No permanent name to delete." } as const;
  try {
    const owner = b64url(ml_dsa65.getPublicKey(secret));
    if (owner !== block.owner) return { error: "No permanent name to delete." } as const;
    const prev = chain[chain.length - 1]?.id ?? GENESIS;
    const body = { v: 1 as const, op: "release" as const, name, owner, vault: block.vault, at: Date.now(), prev };
    const message = canonical(body);
    const sigBytes = ml_dsa65.sign(message, secret);
    const release: NameBlock = { ...body, sig: b64url(sigBytes), id: toHex(sha256(concat([message, sigBytes]))) };
    const added = acceptBlock(release);
    if (!added.some((item) => item.id === release.id)) return { error: "That name could not be released." } as const;
    await persistRecovery("");
    writeStorage(OWNER_KEY, "");
    return { name, notice: `${name} is released for public use immediately.`, block: release } as const;
  } finally {
    secret.fill(0);
  }
}

/** Drop a local claim once a peer on this network is the holder. */
export async function relinquishLostName() {
  const host = nameHost();
  if (host) {
    try {
      const parsed = JSON.parse(await host.nameOp("relinquish", "{}")) as { name?: string };
      if (typeof parsed.name !== "string" || !parsed.name) return null;
      hostedName = "";
      return { name: parsed.name };
    } catch {
      return null;
    }
  }
  await hydrateRecovery();
  const ownerId = readStorage(OWNER_KEY);
  const recovery = recoveryNow();
  if (!ownerId || !recovery.startsWith(RECOVERY_PREFIX)) return null;
  if (keptHandle()) return null;
  const chain = loadChain();
  const block = chain.find((item) => item.id === ownerId);
  await persistRecovery("");
  writeStorage(OWNER_KEY, "");
  return { name: block?.name ?? "" };
}

export function localRecovery() {
  if (nameHost()) return "";
  const token = recoveryNow();
  return token.startsWith(RECOVERY_PREFIX) ? token : "";
}
