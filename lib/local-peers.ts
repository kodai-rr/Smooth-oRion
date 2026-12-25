import { createTopicStrategy, selfId, toJson, type StrategyMessage } from "@trystero-p2p/core";
import { signFrame } from "@/lib/pqc-identity";
import { verifyFrameSig } from "@/lib/pqc-id";
import { readyRelayUrl, signedClientWho } from "@/lib/relay-who";

const JOIN_KEY = "smooth-orion-local-join";

export function localJoinUrl() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(JOIN_KEY)?.trim() || "";
}

export function setLocalJoinUrl(url: string) {
  const next = url.trim();
  if (typeof localStorage !== "undefined") localStorage.setItem(JOIN_KEY, next);
  for (const socket of sockets.values()) socket.close();
  sockets.clear();
  urls.clear();
  if (next) {
    urls.add(next);
    openSocket(next);
  }
}

function joinSecret(url: string) {
  try {
    return new URL(url).searchParams.get("key") || "";
  } catch {
    return "";
  }
}

async function sealFrame(secret: string, text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  const packed = { v: 2, iv: btoa(String.fromCharCode(...iv)), data: btoa(String.fromCharCode(...new Uint8Array(encrypted))) };
  const signed = await signFrame(packed.iv, packed.data);
  return JSON.stringify({ ...packed, ...signed });
}

async function openFrame(secret: string, raw: string) {
  try {
    const parsed = JSON.parse(raw) as { v?: number; iv?: string; data?: string; kem?: string; dsa?: string; sig?: string };
    if ((parsed.v !== 1 && parsed.v !== 2) || !parsed.iv || !parsed.data) return "";
    if (parsed.v === 2 && !verifyFrameSig(parsed)) return "";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
    const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["decrypt"]);
    const iv = Uint8Array.from(atob(parsed.iv), (char) => char.charCodeAt(0));
    const data = Uint8Array.from(atob(parsed.data), (char) => char.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    return new TextDecoder().decode(plain);
  } catch {
    return "";
  }
}

async function sendSealed(socket: WebSocket, url: string, text: string) {
  const secret = joinSecret(url);
  if (!secret || socket.readyState !== WebSocket.OPEN) return;
  socket.send(await sealFrame(secret, text));
}

type Listener = (topic: string, payload: StrategyMessage) => void | Promise<void>;

type Hub = {
  subscribe: (topic: string, onMessage: Listener) => () => void;
  publish: (topic: string, payload: StrategyMessage) => void;
};

const hubs = new Set<Hub>();
const sockets = new Map<string, WebSocket>();
const urls = new Set<string>();

function deliver(topic: string, payload: StrategyMessage) {
  for (const hub of hubs) {
    (hub as Hub & { hear?: Listener }).hear?.(topic, payload);
  }
}

type NativeSignal = {
  signalSubscribe: (topic: string) => void;
  signalPublish: (topic: string, payload: string) => void;
  onSignal: (fn: (topic: string, payload: string) => void) => void;
};

function nativeSignal(): NativeSignal | null {
  const host = (window as Window & { SmoothOrion?: Partial<NativeSignal> }).SmoothOrion;
  if (!host?.signalSubscribe || !host.signalPublish || !host.onSignal) return null;
  return host as NativeSignal;
}

function openSocket(url: string) {
  if (sockets.has(url) || typeof WebSocket === "undefined") return;
  void readyRelayUrl(url).then((signed) => {
    if (sockets.has(url) || typeof WebSocket === "undefined") return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(signed);
    } catch {
      return;
    }
    sockets.set(url, socket);
    socket.addEventListener("open", () => {
      void signedClientWho().then((who) => sendSealed(socket, url, toJson({ type: "hello", ...who })));
      for (const hub of hubs) {
        for (const topic of (hub as Hub & { topics?: Set<string> }).topics || []) {
          void sendSealed(socket, url, toJson({ type: "subscribe", topic }));
        }
      }
    });
    socket.addEventListener("message", (event) => {
      void openFrame(joinSecret(url), String(event.data)).then((opened) => {
        if (!opened) return;
        try {
          const message = JSON.parse(opened) as { type?: string; topic?: string; payload?: unknown; urls?: unknown };
          if (message.type === "peers") return;
          if (message.topic) deliver(message.topic, message.payload as StrategyMessage);
        } catch {
          // A local peer sent a frame this room does not use.
        }
      });
    });
    socket.addEventListener("close", () => {
      sockets.delete(url);
      if (urls.has(url)) window.setTimeout(() => openSocket(url), 1200);
    });
    socket.addEventListener("error", () => socket.close());
  });
}

function remember(list: unknown) {
  if (!Array.isArray(list)) return;
  for (const item of list) {
    if (typeof item !== "string" || !/^ws:\/\/127\.0\.0\.1:\d{2,5}$/.test(item)) continue;
    urls.add(item);
    openSocket(item);
  }
}

async function refreshPeers() {
  if (nativeSignal()) return;
  let join = localJoinUrl();
  if (!join) {
    try {
      const response = await fetch("/api/local-relay");
      const body = await response.json() as { local?: string };
      if (body.local) {
        setLocalJoinUrl(body.local);
        join = body.local;
      }
    } catch {
      return;
    }
  }
  if (join) openSocket(join);
  for (const [url, socket] of sockets) {
    if (socket.readyState === WebSocket.OPEN) void sendSealed(socket, url, toJson({ type: "hello" }));
  }
}

let nativeWired = false;

function makeHub(): Hub & { hear: Listener; topics: Set<string> } {
  const topics = new Set<string>();
  const host = nativeSignal();
  if (host && !nativeWired) {
    nativeWired = true;
    host.onSignal((topic, payload) => {
      try {
        deliver(topic, JSON.parse(payload) as StrategyMessage);
      } catch {
        // The phone sent a signal frame this page could not read.
      }
    });
  }
  const listeners = new Map<string, Set<Listener>>();
  const hub = {
    topics,
    hear(topic: string, payload: StrategyMessage) {
      for (const listener of listeners.get(topic) || []) listener(topic, payload);
    },
    subscribe(topic: string, onMessage: Listener) {
      topics.add(topic);
      if (host) host.signalSubscribe(topic);
      const set = listeners.get(topic) || new Set<Listener>();
      set.add(onMessage);
      listeners.set(topic, set);
      const text = toJson({ type: "subscribe", topic });
      for (const [url, socket] of sockets) {
        if (socket.readyState === WebSocket.OPEN) void sendSealed(socket, url, text);
      }
      return () => {
        set.delete(onMessage);
        if (set.size) return;
        listeners.delete(topic);
        topics.delete(topic);
        const drop = toJson({ type: "unsubscribe", topic });
        for (const [url, socket] of sockets) {
          if (socket.readyState === WebSocket.OPEN) void sendSealed(socket, url, drop);
        }
      };
    },
    publish(topic: string, payload: StrategyMessage) {
      if (host) {
        host.signalPublish(topic, JSON.stringify(payload));
        return;
      }
      const text = toJson({ type: "publish", topic, payload });
      for (const [url, socket] of sockets) {
        if (socket.readyState === WebSocket.OPEN) void sendSealed(socket, url, text);
      }
    },
  };
  hubs.add(hub);
  return hub;
}

if (typeof window !== "undefined") {
  void refreshPeers();
  window.setInterval(() => void refreshPeers(), 4000);
}

export { selfId };

export const joinRoom = createTopicStrategy({
  init: async () => {
    await refreshPeers();
    return makeHub();
  },
  subscribeTopic: (hub, topic, onMessage) => (hub as Hub).subscribe(topic, onMessage),
  publishTopic: (hub, topic, payload) => {
    (hub as Hub).publish(topic, payload);
  },
});

export function localRoomConfig<T extends object>(config: T) {
  return { ...config, rtcConfig: { iceServers: [] as RTCIceServer[] } };
}
