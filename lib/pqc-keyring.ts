import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, appendFileSync, writeFileSync, chmodSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { addressKeyFromHex, generateAddressKey, openAddresses, sealAddresses, toHex, type AddressKey } from "./pqc-address";

let cached: AddressKey | null = null;

const JOURNAL_CAP = 256 * 1024;

function keyFile() {
  return path.join(process.cwd(), "data", "pqc-address-key.json");
}

function masterKey() {
  const raw = process.env.ORION_PQC_MASTER?.trim() ?? "";
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return Buffer.from(hkdfSync("sha256", raw, Buffer.alloc(32), "smooth-orion pqc master v1", 32));
}

function sealSecret(secretHex: string, master: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const body = Buffer.concat([cipher.update(secretHex, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return { iv: iv.toString("hex"), ct: body.toString("hex") };
}

function openSecret(ivHex: string, ctHex: string, master: Buffer) {
  const packed = Buffer.from(ctHex, "hex");
  if (packed.length < 17) throw new Error("The server address key is present but cannot be read. A new key was not created.");
  const decipher = createDecipheriv("aes-256-gcm", master, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(packed.subarray(packed.length - 16));
  return Buffer.concat([decipher.update(packed.subarray(0, packed.length - 16)), decipher.final()]).toString("utf8");
}

type StoredKey = {
  v?: number;
  publicKey?: string;
  secretKey?: string;
  secret?: { iv?: string; ct?: string };
};

function readStored(parsed: StoredKey, master: Buffer | null): AddressKey {
  if (parsed.v === 2) {
    if (!master) throw new Error("The server address key is encrypted and ORION_PQC_MASTER is not set. A new key was not created.");
    if (!parsed.publicKey || !parsed.secret?.iv || !parsed.secret.ct) {
      throw new Error("The server address key is present but cannot be read. A new key was not created.");
    }
    return addressKeyFromHex(openSecret(parsed.secret.iv, parsed.secret.ct, master), parsed.publicKey);
  }
  if (parsed.publicKey && parsed.secretKey) return addressKeyFromHex(parsed.secretKey, parsed.publicKey);
  throw new Error("The server address key is present but cannot be read. A new key was not created.");
}

function writeKey(file: string, key: AddressKey, master: Buffer | null) {
  const body = master
    ? {
        v: 2,
        kem: "ML-KEM-768",
        kdf: "HKDF-SHA-256",
        aead: "AES-256-GCM",
        publicKey: toHex(key.publicKey),
        secret: sealSecret(toHex(key.secretKey), master),
      }
    : {
        v: 1,
        kem: "ML-KEM-768",
        kdf: "HKDF-SHA-256",
        aead: "AES-256-GCM",
        publicKey: toHex(key.publicKey),
        secretKey: toHex(key.secretKey),
      };
  const tmp = `${file}.tmp`;
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(tmp, JSON.stringify(body), { mode: 0o600 });
  const check = readStored(JSON.parse(readFileSync(tmp, "utf8")) as StoredKey, master);
  if (toHex(check.secretKey) !== toHex(key.secretKey)) {
    rmSync(tmp, { force: true });
    throw new Error("The server address key could not be saved. A new key was not created.");
  }
  renameSync(tmp, file);
  chmodSync(file, 0o600);
}

export function serverAddressKey(): AddressKey {
  if (cached) return cached;
  const file = keyFile();
  const master = masterKey();
  let raw = "";
  try {
    raw = readFileSync(file, "utf8");
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code !== "ENOENT") throw new Error("The server address key is present but cannot be read. A new key was not created.");
  }
  if (raw) {
    let parsed: StoredKey;
    try {
      parsed = JSON.parse(raw) as StoredKey;
    } catch {
      throw new Error("The server address key is present but cannot be read. A new key was not created.");
    }
    const key = readStored(parsed, master);
    if (master && parsed.v !== 2) writeKey(file, key, master);
    cached = key;
    return cached;
  }
  const fresh = generateAddressKey();
  writeKey(file, fresh, master);
  cached = fresh;
  return fresh;
}

export function sealServerText(text: string) {
  return sealAddresses(text, serverAddressKey().publicKey);
}

export function openServerText(text: string) {
  return openAddresses(text, serverAddressKey().secretKey);
}

export function rememberClient(request: Request) {
  if (process.env.TRUST_PROXY !== "1") return;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  if (!forwarded || forwarded.length > 80 || /[\s,]/.test(forwarded)) return;
  const sealed = sealServerText(forwarded);
  if (sealed === forwarded) return;
  const file = path.join(process.cwd(), "data", "address-journal.log");
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    if (statSync(file).size > JOURNAL_CAP) {
      rmSync(`${file}.1`, { force: true });
      renameSync(file, `${file}.1`);
    }
  } catch {
    // The journal starts on the first write.
  }
  appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), sealed })}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}
