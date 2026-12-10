import { readSealed, writeSealed } from "@/lib/chat-keep";

export type BondState = "outgoing" | "incoming" | "accepted" | "declined" | "cancelled" | "blocked" | "removed";

export type Bond = {
  name: string;
  display: string;
  room: string;
  peer: string;
  fingerprint: string;
  state: BondState;
  at: number;
  delivery: "local" | "sent" | "waiting";
  messages: boolean;
  presence: boolean;
  via?: string;
  warn?: string;
};

export type TrustEvent = { id: string; at: number; text: string };

export type TrustPrivacy = {
  discover: "room" | "id" | "off";
  silentDecline: boolean;
};

export type TrustBook = {
  bonds: Bond[];
  events: TrustEvent[];
  privacy: TrustPrivacy;
};

const KEY = "smooth-orion-trust";

const EMPTY: TrustBook = {
  bonds: [],
  events: [],
  privacy: { discover: "room", silentDecline: false },
};

function bytesOf(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function fingerprintOf(raw: string) {
  const material = /^[A-Za-z0-9+/_=-]+$/.test(raw) ? bytesOf(raw) : new TextEncoder().encode(raw);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", material));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  const groups = hex.slice(0, 16).match(/.{4}/g) || [];
  return { id: hex.slice(0, 32), fingerprint: groups.join("-") };
}

export async function loadTrust(): Promise<TrustBook> {
  const stored = await readSealed<Partial<TrustBook>>(KEY);
  if (!stored) return { ...EMPTY, bonds: [], events: [] };
  return {
    bonds: Array.isArray(stored.bonds) ? stored.bonds.filter((item) => item && typeof item.name === "string" && typeof item.state === "string") : [],
    events: Array.isArray(stored.events) ? stored.events.slice(0, 80) : [],
    privacy: {
      discover: stored.privacy?.discover === "id" || stored.privacy?.discover === "off" ? stored.privacy.discover : "room",
      silentDecline: stored.privacy?.silentDecline === true,
    },
  };
}

export async function saveTrust(book: TrustBook) {
  const next = { ...book, bonds: book.bonds.slice(0, 80), events: book.events.slice(0, 80) };
  await writeSealed(KEY, next);
  return next;
}

export function putBond(book: TrustBook, bond: Bond, event: string): TrustBook {
  const bonds = [bond, ...book.bonds.filter((item) => item.name !== bond.name && item.room !== bond.room)].slice(0, 80);
  const events = [{ id: crypto.randomUUID(), at: Date.now(), text: event }, ...book.events].slice(0, 80);
  return { ...book, bonds, events };
}
