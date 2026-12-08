import { mkdirSync, readFileSync, appendFileSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import { fromHex, generateAddressKey, openAddresses, sealAddresses, toHex, type AddressKey } from "./pqc-address";

let cached: AddressKey | null = null;

function keyFile() {
  return path.join(process.cwd(), "data", "pqc-address-key.json");
}

export function serverAddressKey(): AddressKey {
  if (cached) return cached;
  const file = keyFile();
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { publicKey?: string; secretKey?: string };
    if (parsed.publicKey && parsed.secretKey) {
      cached = { publicKey: fromHex(parsed.publicKey), secretKey: fromHex(parsed.secretKey) };
      return cached;
    }
  } catch {
    // A missing key file means this machine has not sealed an address yet.
  }
  const fresh = generateAddressKey();
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(
    file,
    JSON.stringify({
      kem: "ML-KEM-768",
      kdf: "HKDF-SHA-256",
      aead: "AES-256-GCM",
      publicKey: toHex(fresh.publicKey),
      secretKey: toHex(fresh.secretKey),
    }),
    { mode: 0o600 },
  );
  chmodSync(file, 0o600);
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
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const real = request.headers.get("x-real-ip")?.trim() ?? "";
  const raw = [forwarded, real].filter(Boolean).join(" ");
  if (!raw) return;
  const sealed = sealServerText(raw);
  if (sealed === raw) return;
  const file = path.join(process.cwd(), "data", "address-journal.log");
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), sealed })}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}
