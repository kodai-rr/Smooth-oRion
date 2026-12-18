import { defaultRelayUrls, joinRoom as joinNostr } from "trystero/nostr";
import { joinRoom as joinLocal, localRoomConfig, selfId } from "./local-peers";

const MODE_KEY = "smooth-orion-signal-mode";
const PUBLIC_MODE_KEY = "smooth-orion-signal-public";
const RELAY_KEY = "smooth-orion-relays";
const TURN_KEY = "smooth-orion-turn";

export type SignalMode = "local" | "nostr" | "custom";

const PUBLIC_RELAYS = defaultRelayUrls.filter((url) => url.startsWith("wss://") && !url.includes("blockhenge"));
const STUN: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export { selfId };

export function signalMode(): SignalMode {
  if (typeof localStorage === "undefined") return "local";
  const value = localStorage.getItem(MODE_KEY);
  return value === "nostr" || value === "custom" ? value : "local";
}

export function setSignalMode(mode: SignalMode) {
  localStorage.setItem(MODE_KEY, mode);
}

export function publicSignalMode(): SignalMode {
  if (typeof localStorage === "undefined") return "local";
  const value = localStorage.getItem(PUBLIC_MODE_KEY);
  return value === "nostr" || value === "custom" ? value : "local";
}

export function setPublicSignalMode(mode: SignalMode) {
  localStorage.setItem(PUBLIC_MODE_KEY, mode);
}

export function publicRelayCount() {
  return PUBLIC_RELAYS.length;
}

function customRelays() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RELAY_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.startsWith("wss://")).slice(0, 8);
  } catch {
    return [];
  }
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
  if (mode === "custom") return "Custom relay. This app does not run that server.";
  return "Local network only. Peers on another network need public relays or a relay you run.";
}

type RoomConfig = { appId: string; password?: string; rtcPolyfill?: typeof RTCPeerConnection };

/** Join one room. Public and private chats keep separate signaling choices. */
export function joinPeerRoom(config: RoomConfig, roomId: string, scope: "public" | "private" = "private") {
  const mode = scope === "public" ? publicSignalMode() : signalMode();
  if (mode === "local") return joinLocal(localRoomConfig(config), roomId);
  const relays = mode === "custom" ? customRelays() : PUBLIC_RELAYS;
  if (!relays.length) return joinLocal(localRoomConfig(config), roomId);
  return joinNostr({ ...config, relayConfig: { urls: relays, manualReconnection: true }, rtcConfig: { iceServers: [...STUN, ...customTurn()] } }, roomId);
}
