import { createTopicStrategy, selfId, toJson, type StrategyMessage } from "@trystero-p2p/core";

const LOCAL = "ws://127.0.0.1:47831";

type Listener = (topic: string, payload: StrategyMessage) => void | Promise<void>;

type Hub = {
  subscribe: (topic: string, onMessage: Listener) => () => void;
  publish: (topic: string, payload: StrategyMessage) => void;
};

const hubs = new Set<Hub>();
const sockets = new Map<string, WebSocket>();
const urls = new Set<string>([LOCAL]);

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
  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch {
    return;
  }
  sockets.set(url, socket);
  socket.addEventListener("open", () => {
    socket.send(toJson({ type: "hello" }));
    for (const hub of hubs) {
      for (const topic of (hub as Hub & { topics?: Set<string> }).topics || []) {
        socket.send(toJson({ type: "subscribe", topic }));
      }
    }
  });
  socket.addEventListener("message", (event) => {
    try {
      const message = JSON.parse(String(event.data)) as { type?: string; topic?: string; payload?: unknown; urls?: unknown };
      if (message.type === "peers") {
        remember(message.urls);
        return;
      }
      if (message.topic) deliver(message.topic, message.payload as StrategyMessage);
    } catch {
      // A local peer sent a frame this room does not use.
    }
  });
  socket.addEventListener("close", () => sockets.delete(url));
  socket.addEventListener("error", () => socket.close());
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
  openSocket(LOCAL);
  const host = window as Window & { SmoothOrion?: { localPeers?: () => string } };
  const raw = host.SmoothOrion?.localPeers?.();
  if (raw) {
    try {
      remember(JSON.parse(raw));
    } catch {
      // The shell returned a peer list this page could not read.
    }
  }
  for (const socket of sockets.values()) {
    if (socket.readyState === WebSocket.OPEN) socket.send(toJson({ type: "hello" }));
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
      for (const socket of sockets.values()) {
        if (socket.readyState === WebSocket.OPEN) socket.send(text);
      }
      return () => {
        set.delete(onMessage);
        if (set.size) return;
        listeners.delete(topic);
        topics.delete(topic);
        const drop = toJson({ type: "unsubscribe", topic });
        for (const socket of sockets.values()) {
          if (socket.readyState === WebSocket.OPEN) socket.send(drop);
        }
      };
    },
    publish(topic: string, payload: StrategyMessage) {
      if (host) {
        host.signalPublish(topic, JSON.stringify(payload));
        return;
      }
      const text = toJson({ type: "publish", topic, payload });
      for (const socket of sockets.values()) {
        if (socket.readyState === WebSocket.OPEN) socket.send(text);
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
