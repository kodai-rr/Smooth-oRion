import { ensureSmon } from "@/lib/smon";
import { loadDeviceIdentity, signRelayWho } from "@/lib/pqc-identity";
import type { SignedWho } from "@/lib/pqc-id";

export type ClientWho = SignedWho;

let cached: SignedWho | null = null;

/** Name and device this browser sends when it joins a relay. */
export function clientWho(name = ""): { name: string; device: string } {
  const chosen = name.trim() || (typeof window === "undefined" ? "" : ensureSmon());
  return { name: chosen.slice(0, 40), device: cached?.device || "" };
}

/** Sign the relay identity with the device ML-DSA-65 key. */
export async function signedClientWho(name = "") {
  const chosen = name.trim() || (typeof window === "undefined" ? "" : ensureSmon());
  cached = await signRelayWho(chosen);
  return cached;
}

export function cachedRelayWho() {
  return cached;
}

/** Keep the share address unchanged. Signed identity travels in the first relay frame. */
export function withRelayIdentity(url: string, _who = cached) {
  return url;
}

let announced = false;

/** Personal and custom relays learn the signed device identity from the first frame. */
export function announceRelayIdentity() {
  if (announced || typeof window === "undefined" || typeof WebSocket === "undefined") return;
  announced = true;
  const Native = window.WebSocket;
  const Wrapped = function (this: WebSocket, url: string | URL, protocols?: string | string[]) {
    const socket = protocols === undefined ? new Native(url) : new Native(url, protocols);
    const href = String(url);
    if (href.startsWith("ws://") && href.includes("key=")) {
      socket.addEventListener("open", () => {
        void signedClientWho().then((who) => {
          if (socket.readyState === Native.OPEN) socket.send(JSON.stringify({ type: "orion-who", ...who }));
        }).catch(() => undefined);
      });
    }
    return socket;
  } as unknown as typeof WebSocket;
  Wrapped.prototype = Native.prototype;
  Object.assign(Wrapped, { CONNECTING: Native.CONNECTING, OPEN: Native.OPEN, CLOSING: Native.CLOSING, CLOSED: Native.CLOSED });
  window.WebSocket = Wrapped;
}

export async function readyRelayUrl(url: string, name = "") {
  announceRelayIdentity();
  await loadDeviceIdentity();
  await signedClientWho(name);
  return withRelayIdentity(url);
}
