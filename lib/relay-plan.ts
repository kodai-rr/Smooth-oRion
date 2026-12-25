export type SignalMode = "local" | "nostr" | "custom";

export type RelayPlan =
  | { path: "local"; urls: ["ws://127.0.0.1:47831"] }
  | { path: "public"; urls: string[] }
  | { path: "custom"; urls: string[] }
  | { path: "refused"; urls: [] };

const LOCAL = "ws://127.0.0.1:47831" as const;

/** Local stays on the loopback relay. Public uses public wss relays. My relay uses only the address you set. */
export function relayPlan(mode: SignalMode, custom: string[], publicRelays: string[]): RelayPlan {
  if (mode === "local") return { path: "local", urls: [LOCAL] };
  if (mode === "custom") {
    const urls = custom.filter((url) => url.startsWith("wss://") || url.startsWith("ws://")).slice(0, 8);
    return urls.length ? { path: "custom", urls } : { path: "refused", urls: [] };
  }
  const urls = publicRelays.filter((url) => url.startsWith("wss://")).slice(0, 5);
  return urls.length ? { path: "public", urls } : { path: "refused", urls: [] };
}
