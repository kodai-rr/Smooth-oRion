import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { browserAddressKey, decapsulateFrom, loadAddressKey, toHex as kemHex } from "./pqc-address";
import { b64url, deviceIdFromKem, DSA_PK, DSA_SIG, DSA_SK, frameBody, fromB64url, ID_SCHEME, noteBody, relayBody, toHex } from "./pqc-id";

export { ID_SCHEME };

const INFO = new TextEncoder().encode("smooth-orion device ML-KEM-768 AES-256-GCM v1");
const PK_KEY = "smooth-orion-device-dsa-pk";
const VAULT_KEY = "smooth-orion-device-dsa-vault";
const PREFIX = "oriondev1.";
const KEM_CT = ml_kem768.lengths.cipherText ?? 1088;
const DSA_SECRET = DSA_SK ?? 4032;
const VAULT_LEN = 1 + KEM_CT + 12 + DSA_SECRET + 16;

type DeviceIdentity = {
  kem: string;
  dsa: string;
  device: string;
  secretKey: Uint8Array;
};

let memory: DeviceIdentity | null = null;
let opening: Promise<DeviceIdentity> | null = null;

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function sealSecret(secretKey: Uint8Array, publicKey: Uint8Array) {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(publicKey);
  const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
  sharedSecret.fill(0);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const body = gcm(key, iv, INFO).encrypt(secretKey);
    return PREFIX + b64url(concat([new Uint8Array([1]), cipherText, iv, body]));
  } finally {
    key.fill(0);
  }
}

async function openSecret(vault: string) {
  if (!vault.startsWith(PREFIX)) return null;
  const packed = fromB64url(vault.slice(PREFIX.length));
  if (!packed || packed.length !== VAULT_LEN || packed[0] !== 1) return null;
  const cipherText = packed.subarray(1, 1 + KEM_CT);
  const iv = packed.subarray(1 + KEM_CT, 1 + KEM_CT + 12);
  const body = packed.subarray(1 + KEM_CT + 12);
  const sharedSecret = await decapsulateFrom(toHex(cipherText));
  if (!sharedSecret) return null;
  const key = hkdf(sha256, sharedSecret, new Uint8Array(32), INFO, 32);
  sharedSecret.fill(0);
  try {
    return gcm(key, iv, INFO).decrypt(body);
  } catch {
    return null;
  } finally {
    key.fill(0);
  }
}

function readStore(key: string) {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(key) || "";
}

function writeStore(key: string, value: string) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(key, value);
}

async function resolveIdentity(): Promise<DeviceIdentity> {
  await loadAddressKey();
  const kem = kemHex(browserAddressKey().publicKey);
  const device = deviceIdFromKem(kem);
  if (!device) throw new Error("The device key could not be read. A replacement was not stored.");
  const savedPk = readStore(PK_KEY);
  const savedVault = readStore(VAULT_KEY);
  if (savedPk && savedVault) {
    const owner = fromB64url(savedPk);
    const secretKey = await openSecret(savedVault);
    if (!owner || owner.length !== DSA_PK || !secretKey || secretKey.length !== DSA_SECRET) {
      throw new Error("The device signing key is present but cannot be read. A new key was not created.");
    }
    memory = { kem, dsa: savedPk, device, secretKey };
    return memory;
  }
  if (savedPk || savedVault) {
    throw new Error("The device signing key is present but cannot be read. A new key was not created.");
  }
  const minted = ml_dsa65.keygen();
  const dsa = b64url(minted.publicKey);
  const vault = sealSecret(minted.secretKey, browserAddressKey().publicKey);
  writeStore(PK_KEY, dsa);
  writeStore(VAULT_KEY, vault);
  const opened = await openSecret(vault);
  if (!opened || opened.length !== DSA_SECRET) {
    throw new Error("The device signing key could not be saved. A replacement was not stored.");
  }
  memory = { kem, dsa, device, secretKey: minted.secretKey };
  return memory;
}

/** Open the device ML-DSA-65 key. The secret stays sealed with this device ML-KEM-768 key. */
export function loadDeviceIdentity() {
  if (memory) return Promise.resolve(memory);
  if (!opening) {
    opening = resolveIdentity().finally(() => {
      opening = null;
    });
  }
  return opening;
}

export function deviceIdentity() {
  return memory;
}

function signBytes(secretKey: Uint8Array, body: Uint8Array) {
  const sig = ml_dsa65.sign(body, secretKey);
  if (sig.length !== DSA_SIG) throw new Error("The device signature could not be made.");
  return b64url(sig);
}

export async function signRelayWho(name: string) {
  const identity = await loadDeviceIdentity();
  const clean = name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  const sig = signBytes(identity.secretKey, relayBody({ name: clean, device: identity.device, kem: identity.kem, dsa: identity.dsa }));
  return { name: clean, device: identity.device, kem: identity.kem, dsa: identity.dsa, sig };
}

export async function signFrame(iv: string, data: string) {
  const identity = await loadDeviceIdentity();
  const sig = signBytes(identity.secretKey, frameBody(iv, data, identity.kem, identity.dsa));
  return { kem: identity.kem, dsa: identity.dsa, sig };
}

export async function signNote<T extends Record<string, unknown>>(note: T) {
  const identity = await loadDeviceIdentity();
  const signed = { ...note, device: identity.device, kem: identity.kem, dsa: identity.dsa };
  const sig = signBytes(identity.secretKey, noteBody(signed));
  return { ...signed, sig };
}

export function deviceIdReady() {
  return memory?.device || "";
}

export function kemPublicHex() {
  return memory?.kem || "";
}

