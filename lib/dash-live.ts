export type PeerSample = { t: number; peers: number };

export type DashEvent = {
  id: string;
  at: number;
  kind: "peers" | "update" | "discussion";
  text: string;
};

const SAMPLES = "smooth-orion-peer-samples";
const EVENTS = "smooth-orion-dash-events";
const WEEK = 7 * 24 * 60 * 60 * 1000;

function readList<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadPeerSamples(): PeerSample[] {
  const now = Date.now();
  return readList<PeerSample>(SAMPLES).filter((item) => item && typeof item.t === "number" && typeof item.peers === "number" && now - item.t < WEEK);
}

export function recordPeers(peers: number) {
  const count = Math.max(0, Math.round(peers));
  const now = Date.now();
  const current = loadPeerSamples();
  const last = current.at(-1);
  if (last && last.peers === count && now - last.t < 60_000) return current;
  const next = [...current, { t: now, peers: count }].slice(-2000);
  window.localStorage.setItem(SAMPLES, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("orion-peer-samples", { detail: next }));
  return next;
}

export function loadDashEvents(): DashEvent[] {
  const now = Date.now();
  return readList<DashEvent>(EVENTS).filter((item) => item && typeof item.at === "number" && typeof item.text === "string" && now - item.at < WEEK).slice(-40);
}

export function noteDashEvent(kind: DashEvent["kind"], text: string) {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 140);
  if (!clean) return loadDashEvents();
  const current = loadDashEvents();
  if (current.some((item) => item.kind === kind && item.text === clean && Date.now() - item.at < 60_000)) return current;
  const next = [...current, { id: crypto.randomUUID(), at: Date.now(), kind, text: clean }].slice(-40);
  window.localStorage.setItem(EVENTS, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("orion-dash-events", { detail: next }));
  return next;
}
