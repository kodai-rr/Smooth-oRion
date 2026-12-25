import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { cleanWho, whoFromHead, whoLabel, type RelayWho } from "./relay-identity";

export type RelayKind = "local" | "personal";
export type { RelayWho };
export { cleanWho, whoFromHead, whoLabel };

export type RelayLog = {
  id: string;
  at: number;
  address: string;
  place: string;
  name: string;
  device: string;
  allowed: boolean;
  reason: string;
};

export type StoredRelay = {
  id: string;
  kind: RelayKind;
  name: string;
  key: string;
  createdAt: number;
  active: boolean;
};

export type RelayCredential = {
  label: string;
  url: string;
};

export type StoredRelayView = {
  id: string;
  kind: RelayKind;
  name: string;
  createdAt: number;
  active: boolean;
  credentials: RelayCredential[];
};

type AccessStore = {
  localLogs: RelayLog[];
  personalLogs: RelayLog[];
  localAuto: boolean;
  personalAuto: boolean;
  localKey: string;
  personalKey: string;
  relays: StoredRelay[];
  ready: boolean;
  loaded: boolean;
};

const KEEP = 200;
const store = globalThis as typeof globalThis & { __orionRelayAccess?: AccessStore };

function filePath() {
  return path.join(process.cwd(), "data", "relay-admin.json");
}

function empty(): AccessStore {
  return {
    localLogs: [],
    personalLogs: [],
    localAuto: true,
    personalAuto: true,
    localKey: "",
    personalKey: "",
    relays: [],
    ready: false,
    loaded: false,
  };
}

function readLogs(value: unknown): RelayLog[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Partial<RelayLog>;
    if (typeof row.id !== "string" || typeof row.at !== "number" || typeof row.address !== "string") return [];
    return [{
      id: row.id,
      at: row.at,
      address: row.address,
      place: typeof row.place === "string" ? row.place : placeOf(row.address),
      name: typeof row.name === "string" ? row.name : "",
      device: typeof row.device === "string" ? row.device : "",
      allowed: row.allowed === true,
      reason: typeof row.reason === "string" ? row.reason : "",
    }];
  }).slice(0, KEEP);
}

function readRelays(value: unknown): StoredRelay[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Partial<StoredRelay>;
    if (typeof row.id !== "string" || (row.kind !== "local" && row.kind !== "personal") || typeof row.key !== "string" || !row.key) return [];
    return [{
      id: row.id,
      kind: row.kind,
      name: typeof row.name === "string" && row.name.trim() ? row.name.trim().slice(0, 40) : row.kind === "local" ? "Local network" : "Personal relay",
      key: row.key,
      createdAt: typeof row.createdAt === "number" ? row.createdAt : Date.now(),
      active: row.active === true,
    }];
  }).slice(0, 16);
}

function state(): AccessStore {
  if (!store.__orionRelayAccess) store.__orionRelayAccess = empty();
  const current = store.__orionRelayAccess;
  if (!Array.isArray(current.relays)) current.relays = [];
  if (!Array.isArray(current.localLogs)) current.localLogs = [];
  if (!Array.isArray(current.personalLogs)) current.personalLogs = [];
  if (typeof current.localKey !== "string") current.localKey = "";
  if (typeof current.personalKey !== "string") current.personalKey = "";
  if (typeof current.ready !== "boolean") current.ready = false;
  if (!current.loaded) {
    current.loaded = true;
    try {
      const parsed = JSON.parse(readFileSync(filePath(), "utf8")) as Partial<AccessStore>;
      if (typeof parsed.localAuto === "boolean") current.localAuto = parsed.localAuto;
      if (typeof parsed.personalAuto === "boolean") current.personalAuto = parsed.personalAuto;
      if (typeof parsed.localKey === "string") current.localKey = parsed.localKey;
      if (typeof parsed.personalKey === "string") current.personalKey = parsed.personalKey;
      current.relays = readRelays(parsed.relays);
      current.localLogs = readLogs(parsed.localLogs);
      current.personalLogs = readLogs(parsed.personalLogs);
      current.ready = parsed.ready === true || current.relays.length > 0;
    } catch {
      // The first run keeps auto-connect on until the admin changes it.
    }
  }
  return current;
}

function save() {
  const current = state();
  mkdirSync(path.dirname(filePath()), { recursive: true });
  writeFileSync(filePath(), JSON.stringify({
    localAuto: current.localAuto,
    personalAuto: current.personalAuto,
    localKey: current.localKey,
    personalKey: current.personalKey,
    relays: current.relays,
    ready: current.ready,
    localLogs: current.localLogs,
    personalLogs: current.personalLogs,
  }));
}

export function placeOf(address: string) {
  if (address === "127.0.0.1" || address === "::1" || address === "localhost") return "This computer";
  return "This network";
}

export function autoConnect(kind: RelayKind) {
  const current = state();
  return kind === "local" ? current.localAuto : current.personalAuto;
}

export function setAutoConnect(kind: RelayKind, on: boolean) {
  const current = state();
  if (kind === "local") current.localAuto = on;
  else current.personalAuto = on;
  save();
  return on;
}

export function accessLogs(kind: RelayKind) {
  const current = state();
  return (kind === "local" ? current.localLogs : current.personalLogs).slice();
}

export function noteAccess(kind: RelayKind, address: string, allowed: boolean, reason: string, who: RelayWho = { name: "", device: "" }) {
  const current = state();
  const clean = cleanWho(who);
  const logs = kind === "local" ? current.localLogs : current.personalLogs;
  logs.unshift({
    id: `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 6)}`,
    at: Date.now(),
    address,
    place: placeOf(address),
    name: clean.name,
    device: clean.device,
    allowed,
    reason,
  });
  if (logs.length > KEEP) logs.length = KEEP;
  save();
}

export function denyReason(input: { paused: boolean; websocket: boolean; key: string; accepted: boolean }) {
  if (input.paused) return "Joins are paused.";
  if (!input.websocket) return "The request was not a relay connection.";
  if (!input.key) return "The join key was missing.";
  if (!input.accepted) return "The join key was refused.";
  return "The join key was accepted.";
}

export function storedRelays() {
  return state().relays.map((item) => ({ ...item }));
}

function relayCredentials(kind: RelayKind, key: string): RelayCredential[] {
  if (!key) return [];
  const port = kind === "local" ? 47831 : 47832;
  const bases = [`ws://127.0.0.1:${port}`];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.internal || item.family !== "IPv4") continue;
      bases.push(`ws://${item.address}:${port}`);
    }
  }
  return bases.slice(0, 8).map((url) => ({
    label: url.includes("127.0.0.1") ? "This computer" : "This network",
    url: `${url}/?key=${key}`,
  }));
}

export function storedRelayViews(): StoredRelayView[] {
  return storedRelays().map(({ id, kind, name, createdAt, active, key }) => ({
    id,
    kind,
    name,
    createdAt,
    active,
    credentials: relayCredentials(kind, key),
  }));
}

export function relayKey(kind: RelayKind) {
  const current = state();
  return kind === "local" ? current.localKey : current.personalKey;
}

export function setRelayKey(kind: RelayKind, key: string) {
  const current = state();
  if (kind === "local") current.localKey = key;
  else current.personalKey = key;
  const active = current.relays.find((item) => item.kind === kind && item.active);
  if (active) active.key = key;
  save();
  return key;
}

const RELAY_ADJECTIVES = ["Amber", "Quiet", "Copper", "Lumen", "Nimbus", "Velvet", "Solar", "Hidden", "Bright", "Cedar", "Silver", "Wild"];
const RELAY_NOUNS = ["Harbor", "Comet", "Lantern", "Orchard", "Signal", "Forge", "Meadow", "Beacon", "Cove", "Ridge", "Garden", "Current"];

function cleanRelayName(value: string) {
  return value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
}

function randomRelayName() {
  const taken = new Set(state().relays.map((item) => item.name.toLowerCase()));
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const adjective = RELAY_ADJECTIVES[crypto.randomInt(RELAY_ADJECTIVES.length)] ?? "Amber";
    const noun = RELAY_NOUNS[crypto.randomInt(RELAY_NOUNS.length)] ?? "Harbor";
    const name = `${adjective} ${noun}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
  return `Relay ${crypto.randomBytes(2).toString("hex")}`;
}

export function ensureLocalRelay() {
  const current = state();
  if (current.relays.some((item) => item.kind === "local")) {
    current.ready = true;
    return current.relays.find((item) => item.kind === "local" && item.active) || null;
  }
  if (current.ready) return null;
  const key = current.localKey || crypto.randomBytes(16).toString("hex");
  current.localKey = key;
  current.relays.unshift({
    id: crypto.randomBytes(4).toString("hex"),
    kind: "local",
    name: randomRelayName(),
    key,
    createdAt: Date.now(),
    active: true,
  });
  current.ready = true;
  save();
  return current.relays[0];
}

export function createStoredRelay(kind: RelayKind) {
  const current = state();
  const key = crypto.randomBytes(16).toString("hex");
  for (const item of current.relays) {
    if (item.kind === kind) item.active = false;
  }
  const relay: StoredRelay = {
    id: crypto.randomBytes(4).toString("hex"),
    kind,
    name: randomRelayName(),
    key,
    createdAt: Date.now(),
    active: true,
  };
  current.relays.unshift(relay);
  if (kind === "local") current.localKey = key;
  else current.personalKey = key;
  current.ready = true;
  save();
  return { ...relay };
}

export function activateStoredRelay(id: string) {
  const current = state();
  const relay = current.relays.find((item) => item.id === id);
  if (!relay) return null;
  for (const item of current.relays) {
    if (item.kind === relay.kind) item.active = item.id === id;
  }
  if (relay.kind === "local") current.localKey = relay.key;
  else current.personalKey = relay.key;
  save();
  return { ...relay, active: true };
}

export function deactivateStoredRelay(id: string) {
  const current = state();
  const relay = current.relays.find((item) => item.id === id);
  if (!relay) return null;
  relay.active = false;
  save();
  return { ...relay };
}

export function renameStoredRelay(id: string, name: string) {
  const current = state();
  const relay = current.relays.find((item) => item.id === id);
  const clean = cleanRelayName(name);
  if (!relay || !clean) return null;
  relay.name = clean;
  save();
  return { ...relay };
}

export function deleteStoredRelay(id: string) {
  const current = state();
  const relay = current.relays.find((item) => item.id === id);
  if (!relay) return null;
  current.relays = current.relays.filter((item) => item.id !== id);
  if (relay.active) {
    if (relay.kind === "local") current.localKey = "";
    else current.personalKey = "";
  }
  current.ready = true;
  save();
  return { ...relay };
}

export function activeStoredRelay(kind: RelayKind) {
  return state().relays.find((item) => item.kind === kind && item.active) || null;
}

export function ensureActiveRelay(kind: RelayKind) {
  const active = activeStoredRelay(kind);
  if (active) return active;
  const existing = state().relays.find((item) => item.kind === kind);
  if (existing) return activateStoredRelay(existing.id);
  return createStoredRelay(kind);
}

export function bootRelays() {
  ensureLocalRelay();
  const local = activeStoredRelay("local");
  const personal = activeStoredRelay("personal");
  if (local?.key) setRelayKey("local", local.key);
  if (personal?.key) setRelayKey("personal", personal.key);
  return {
    local: Boolean(local) && autoConnect("local"),
    personal: Boolean(personal) && autoConnect("personal"),
  };
}
