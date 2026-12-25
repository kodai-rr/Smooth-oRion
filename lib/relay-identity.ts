import { verifyRelayWho } from "./pqc-id";

export type RelayWho = {
  name: string;
  device: string;
};

export function cleanWho(input: { name?: string; device?: string }): RelayWho {
  const name = (input.name || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  const device = (input.device || "").trim().toLowerCase();
  return { name, device: /^[a-z0-9-]{4,32}$/.test(device) ? device : "" };
}

export function whoFromHead(head: string): RelayWho {
  const pathName = head.split("\r\n")[0]?.split(" ")[1] || "";
  try {
    const url = new URL(pathName, "http://relay.local");
    const signed = verifyRelayWho({
      name: url.searchParams.get("who") || "",
      device: url.searchParams.get("device") || "",
      kem: url.searchParams.get("kem") || "",
      dsa: url.searchParams.get("dsa") || "",
      sig: url.searchParams.get("sig") || "",
    });
    return signed ? { name: signed.name, device: signed.device } : { name: "", device: "" };
  } catch {
    return { name: "", device: "" };
  }
}

export function whoLabel(who: { name?: string; device?: string }) {
  const clean = cleanWho(who);
  if (clean.name && clean.device) return `${clean.name} · device ${clean.device}`;
  if (clean.name) return clean.name;
  if (clean.device) return `device ${clean.device}`;
  return "Unnamed client";
}

export function logTone(entry: { allowed?: boolean; reason?: string }) {
  if (entry.allowed || entry.reason === "The join key was accepted.") return "allowed";
  if (entry.reason === "The join key was refused.") return "denied";
  return "other";
}

export function logOutcome(entry: { allowed?: boolean; reason?: string }) {
  const tone = logTone(entry);
  if (tone === "allowed") return "Allowed";
  if (tone === "denied") return "Denied";
  if (entry.reason === "Joins are paused.") return "Paused";
  if (entry.reason === "The join key was missing.") return "Missing key";
  if (entry.reason === "The request was not a relay connection.") return "Not a relay connection";
  return "Other";
}
