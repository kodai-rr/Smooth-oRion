import { defaultRelayUrls, joinRoom as joinNostr } from "trystero/nostr";
import { joinRoom as joinLocal, localRoomConfig, selfId } from "./local-peers";
import { relayPlan, type SignalMode } from "./relay-plan";
import { announceRelayIdentity, cachedRelayWho, withRelayIdentity } from "./relay-who";
import { loadDeviceIdentity } from "./pqc-identity";

const MODE_KEY = "smooth-orion-signal-mode";
const PUBLIC_MODE_KEY = "smooth-orion-signal-public";
const RELAY_KEY = "smooth-orion-relays";
const TURN_KEY = "smooth-orion-turn";

export type { SignalMode };

const PUBLIC_RELAYS = defaultRelayUrls
  .map((url) => (url.startsWith("wss://") || url.startsWith("ws://") ? url : `wss://${url}`))
  .filter((url) => url.startsWith("wss://") && !url.includes("blockhenge"));
const STUN: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export { selfId };

function storedMode(key: string): SignalMode {
  if (typeof localStorage === "undefined") return "local";
  const value = localStorage.getItem(key);
  return value === "nostr" || value === "custom" ? value : "local";
}

export function signalMode(): SignalMode {
  return storedMode(MODE_KEY);
}

export function setSignalMode(mode: SignalMode) {
  localStorage.setItem(MODE_KEY, mode);
}

export function publicSignalMode(): SignalMode {
  return "nostr";
}

export function setPublicSignalMode(mode: SignalMode) {
  localStorage.setItem(PUBLIC_MODE_KEY, mode);
}

export function publicRelayCount() {
  return PUBLIC_RELAYS.length;
}

export function publicRelayUrls() {
  return PUBLIC_RELAYS.slice();
}

export function localRelayUrl() {
  return "ws://127.0.0.1:47831";
}

export function relayAddressesFor(mode: SignalMode, personal: { label: string; url: string }[], local: { label: string; url: string }[] = []) {
  if (mode === "local") return local;
  if (mode === "nostr") return publicRelayUrls().map((url) => ({ label: "Public relay", url }));
  return personal;
}

export function signalingUrls(scope: "public" | "private" = "private") {
  const mode = scope === "public" ? publicSignalMode() : signalMode();
  const plan = relayPlan(mode, customRelays(), PUBLIC_RELAYS);
  return plan.path === "refused" ? [] : plan.urls;
}

function privateHost(host: string) {
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

/** A personal relay address this app can open. Public addresses use wss. This computer and this network may use ws. */
export function relayAddress(value: string) {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol === "wss:" && url.hostname) return trimmed;
    if (url.protocol === "ws:" && privateHost(url.hostname)) return trimmed;
  } catch {
    return "";
  }
  return "";
}

export function customRelays() {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(RELAY_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string").map((item) => relayAddress(item)).filter(Boolean).slice(0, 8);
  } catch {
    return [];
  }
}

export function customRelayDraft() {
  if (typeof localStorage === "undefined") return "";
  try {
    const parsed = JSON.parse(localStorage.getItem(RELAY_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return "";
    const first = parsed.find((item): item is string => typeof item === "string");
    return first?.trim().slice(0, 200) || "";
  } catch {
    return "";
  }
}

export function setCustomRelay(value: string) {
  const trimmed = value.trim().slice(0, 200);
  localStorage.setItem(RELAY_KEY, JSON.stringify(trimmed ? [trimmed] : []));
}

function customTurn(): RTCIceServer[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(TURN_KEY) || "null") as { urls?: string; username?: string; credential?: string } | null;
    if (!parsed || typeof parsed.urls !== "string" || !parsed.urls.startsWith("turn")) return [];
    return [{ urls: parsed.urls, username: parsed.username, credential: parsed.credential }];
  } catch {
    return [];
  }
}

export function signalLabel(mode = signalMode()) {
  if (mode === "nostr") return `Public relays · ${PUBLIC_RELAYS.length} configured. A relay can see who is signaling. It cannot read sealed messages.`;
  if (mode === "custom") return "My relay uses the address in the box.";
  return "Local network reaches people on this network. Choose Public relays for anyone else.";
}

type RoomConfig = { appId: string; password?: string; rtcPolyfill?: typeof RTCPeerConnection };

function relayFaultText(value: unknown) {
  if (value instanceof Error) return value.message;
  return String(value || "");
}

function isHandledRelayFault(text: string) {
  return text.includes("failed to parse JSON")
    || text.includes("relay failure")
    || text.includes("WebSocket")
    || text.includes("peer disconnected")
    || text.includes("data channel stopped draining");
}

function guardRelayFaults() {
  if (typeof window === "undefined") return;
  const host = window as Window & { __orionRelayGuard?: boolean };
  if (host.__orionRelayGuard) return;
  host.__orionRelayGuard = true;
  window.addEventListener("error", (event) => {
    const text = `${event.message || ""} ${relayFaultText(event.error)}`;
    if (!isHandledRelayFault(text)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener("unhandledrejection", (event) => {
    if (!isHandledRelayFault(relayFaultText(event.reason))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

guardRelayFaults();

function joinRelay(config: RoomConfig, roomId: string, urls: string[]) {
  announceRelayIdentity();
  void loadDeviceIdentity();
  const usable = urls.map((url) => relayAddress(url) || (url.startsWith("wss://") ? url : "")).filter(Boolean).map((url) => url.startsWith("ws://") ? withRelayIdentity(url, cachedRelayWho() || undefined) : url);
  if (!usable.length) throw new Error("Relay unavailable.");
  guardRelayFaults();
  try {
    return joinNostr({ ...config, relayConfig: { urls: usable, manualReconnection: true, warnOnRelayFailure: false }, rtcConfig: { iceServers: [...STUN, ...customTurn()] } }, roomId);
  } catch {
    throw new Error("Relay unavailable.");
  }
}

/** Join one room. Public and private chats keep separate signaling choices. */
export function joinPeerRoom(config: RoomConfig, roomId: string, scope: "public" | "private" = "private") {
  guardRelayFaults();
  const mode = scope === "public" ? publicSignalMode() : signalMode();
  const plan = relayPlan(mode, customRelays(), PUBLIC_RELAYS);
  if (plan.path === "refused") throw new Error("Relay unavailable.");
  if (plan.path === "local") return joinLocal(localRoomConfig(config), roomId);
  return joinRelay(config, roomId, plan.urls);
}
