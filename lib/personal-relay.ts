import crypto from "node:crypto";
import net from "node:net";
import os from "node:os";
import type { RelayAdminStatus, RelayPerson } from "./local-signal-server";
import { accessLogs, autoConnect, denyReason, noteAccess, relayKey, setRelayKey, whoFromHead, type RelayWho } from "./relay-access";
import { verifyRelayWho } from "./pqc-id";

const PORT = 47832;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const KEEP_MS = 120_000;
const KEEP_MAX = 400;
const IDLE_MS = 10 * 60 * 1000;

type NostrEvent = {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
};

type Filter = { kinds?: number[]; since?: number; tags: string[] };

type Client = {
  id: string;
  socket: net.Socket;
  address: string;
  name: string;
  device: string;
  connectedAt: number;
  lastSeen: number;
  bytesIn: number;
  bytesOut: number;
  pubkey: string;
  subs: Map<string, Filter>;
};

const flag = globalThis as typeof globalThis & {
  __orionPersonalRelay?: boolean;
  __orionPersonalKey?: string;
  __orionPersonalPaused?: boolean;
  __orionPersonalStartedAt?: number;
  __orionPersonalRevokedAt?: number;
  __orionPersonalAccepted?: number;
  __orionPersonalRefused?: number;
  __orionPersonalBytesIn?: number;
  __orionPersonalBytesOut?: number;
  __orionPersonalServer?: net.Server;
};

function personalKey() {
  const stored = relayKey("personal");
  if (stored) {
    flag.__orionPersonalKey = stored;
    return stored;
  }
  if (!flag.__orionPersonalKey) {
    flag.__orionPersonalKey = crypto.randomBytes(16).toString("hex");
    setRelayKey("personal", flag.__orionPersonalKey);
  }
  return flag.__orionPersonalKey;
}

function joinUrl(url: string) {
  return `${url}/?key=${personalKey()}`;
}

function offeredKey(head: string) {
  const path = head.split("\r\n")[0]?.split(" ")[1] || "";
  try {
    return new URL(path, "http://relay.local").searchParams.get("key") || "";
  } catch {
    return "";
  }
}

function keyAccepted(given: string) {
  const expected = flag.__orionPersonalKey || "";
  if (!expected || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

const store = globalThis as typeof globalThis & { __orionPersonalClients?: Map<string, Client>; __orionPersonalRecent?: NostrEvent[] };

function clients() {
  if (!store.__orionPersonalClients) store.__orionPersonalClients = new Map();
  return store.__orionPersonalClients;
}

function recent() {
  if (!store.__orionPersonalRecent) store.__orionPersonalRecent = [];
  return store.__orionPersonalRecent;
}

function lanUrls() {
  const urls = [`ws://127.0.0.1:${PORT}`];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.internal || item.family !== "IPv4") continue;
      urls.push(`ws://${item.address}:${PORT}`);
    }
  }
  return urls.slice(0, 8);
}

function cleanAddress(value: string | undefined) {
  return (value || "").replace(/^::ffff:/, "") || "unknown";
}

function placeOf(address: string) {
  if (address === "127.0.0.1" || address === "::1") return "This computer";
  return "This network";
}

function peopleNow(): RelayPerson[] {
  return [...clients().values()].map((item) => ({
    id: item.id,
    address: item.address,
    place: placeOf(item.address),
    name: item.name,
    device: item.device,
    connectedAt: item.connectedAt,
    lastSeen: item.lastSeen,
    bytesIn: item.bytesIn,
    bytesOut: item.bytesOut,
    detail: item.name ? `${item.name}${item.device ? ` · device ${item.device}` : ""}` : item.pubkey ? `Key ${item.pubkey.slice(0, 8)}` : item.subs.size ? `${item.subs.size} listening` : "Joined",
  }));
}

export function personalRelayStatus(): RelayAdminStatus {
  const running = Boolean(flag.__orionPersonalRelay);
  return {
    running,
    port: PORT,
    local: running ? joinUrl(`ws://127.0.0.1:${PORT}`) : "",
    network: running ? lanUrls().filter((url) => !url.includes("127.0.0.1")).map(joinUrl) : [],
    paused: Boolean(flag.__orionPersonalPaused),
    encryption: "Join key required. Client identity is ML-DSA-65 signed. Room offers stay sealed with the room key.",
    people: running ? peopleNow() : [],
    autoConnect: autoConnect("personal"),
    logs: accessLogs("personal"),
    stats: {
      connected: clients().size,
      accepted: flag.__orionPersonalAccepted || 0,
      refused: flag.__orionPersonalRefused || 0,
      bytesIn: flag.__orionPersonalBytesIn || 0,
      bytesOut: flag.__orionPersonalBytesOut || 0,
      startedAt: flag.__orionPersonalStartedAt || 0,
      revokedAt: flag.__orionPersonalRevokedAt || 0,
      topics: recent().length,
    },
  };
}

function acceptKey(key: string) {
  return crypto.createHash("sha1").update(key + GUID).digest("base64");
}

function encodeText(text: string) {
  const data = Buffer.from(text);
  const head = data.length < 126
    ? Buffer.from([0x81, data.length])
    : data.length < 65536
      ? Buffer.from([0x81, 126, data.length >> 8, data.length & 255])
      : null;
  if (!head) return null;
  return Buffer.concat([head, data]);
}

function send(client: Client, payload: unknown) {
  if (client.socket.destroyed) return;
  const frame = encodeText(JSON.stringify(payload));
  if (!frame) return;
  client.socket.write(frame);
  client.bytesOut += frame.length;
  flag.__orionPersonalBytesOut = (flag.__orionPersonalBytesOut || 0) + frame.length;
}

function readEvent(value: unknown): NostrEvent | null {
  if (!value || typeof value !== "object") return null;
  const event = value as Partial<NostrEvent>;
  if (typeof event.id !== "string" || !/^[a-f0-9]{64}$/.test(event.id)) return null;
  if (typeof event.pubkey !== "string" || typeof event.sig !== "string") return null;
  if (typeof event.created_at !== "number" || typeof event.kind !== "number" || typeof event.content !== "string") return null;
  if (!Array.isArray(event.tags)) return null;
  const tags = event.tags.filter((tag) => Array.isArray(tag) && tag.every((part) => typeof part === "string")).map((tag) => tag.slice(0, 8));
  return { id: event.id, pubkey: event.pubkey, created_at: event.created_at, kind: event.kind, tags, content: event.content.slice(0, 200_000), sig: event.sig };
}

function readFilter(value: unknown): Filter | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { kinds?: unknown; since?: unknown; "#x"?: unknown };
  const kinds = Array.isArray(raw.kinds) ? raw.kinds.filter((kind): kind is number => typeof kind === "number").slice(0, 32) : undefined;
  const since = typeof raw.since === "number" ? raw.since : undefined;
  const tags = Array.isArray(raw["#x"]) ? raw["#x"].filter((tag): tag is string => typeof tag === "string").slice(0, 250) : [];
  return { kinds, since, tags };
}

function matches(event: NostrEvent, filter: Filter) {
  if (filter.kinds && !filter.kinds.includes(event.kind)) return false;
  if (filter.since != null && event.created_at < filter.since) return false;
  if (filter.tags.length) {
    const topics = event.tags.filter((tag) => tag[0] === "x").map((tag) => tag[1]);
    if (!filter.tags.some((tag) => topics.includes(tag))) return false;
  }
  return true;
}

function remember(event: NostrEvent) {
  const cutoff = Math.floor(Date.now() / 1000) - Math.ceil(KEEP_MS / 1000);
  recent().push(event);
  while (recent().length > KEEP_MAX || (recent()[0] && recent()[0].created_at < cutoff)) recent().shift();
}

function deliver(event: NostrEvent) {
  for (const client of clients().values()) {
    for (const [subId, filter] of client.subs) {
      if (matches(event, filter)) send(client, ["EVENT", subId, event]);
    }
  }
}

function handleMessage(client: Client, text: string) {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return;
  }
  if (!Array.isArray(message) || typeof message[0] !== "string") {
    if (message && typeof message === "object" && (message as { type?: string }).type === "orion-who") {
      const signed = verifyRelayWho(message as { name?: string; device?: string; kem?: string; dsa?: string; sig?: string });
      if (signed) {
        client.name = signed.name;
        client.device = signed.device;
      }
    }
    return;
  }
  if (message[0] === "EVENT") {
    const event = readEvent(message[1]);
    if (!event) {
      send(client, ["OK", "", false, "invalid: that event was not accepted"]);
      return;
    }
    client.pubkey = event.pubkey;
    remember(event);
    deliver(event);
    send(client, ["OK", event.id, true, ""]);
    return;
  }
  if (message[0] === "REQ" && typeof message[1] === "string") {
    const subId = message[1].slice(0, 64);
    const filter = readFilter(message[2]);
    if (!subId || !filter) return;
    client.subs.set(subId, filter);
    for (const event of recent()) {
      if (matches(event, filter)) send(client, ["EVENT", subId, event]);
    }
    send(client, ["EOSE", subId]);
    return;
  }
  if (message[0] === "CLOSE" && typeof message[1] === "string") client.subs.delete(message[1]);
}

function attachSocket(socket: net.Socket) {
  let buffer = Buffer.alloc(0);
  let opened = false;
  let client: Client | null = null;
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (!opened) {
      const end = buffer.indexOf("\r\n\r\n");
      if (end < 0) return;
      const head = buffer.subarray(0, end).toString("utf8");
      buffer = buffer.subarray(end + 4);
      const key = head.match(/Sec-WebSocket-Key:\s*(.+)/i)?.[1]?.trim();
      const offered = offeredKey(head);
      const accepted = Boolean(key) && keyAccepted(offered);
      const address = cleanAddress(socket.remoteAddress);
      const who: RelayWho = whoFromHead(head);
      if (flag.__orionPersonalPaused || !accepted) {
        flag.__orionPersonalRefused = (flag.__orionPersonalRefused || 0) + 1;
        noteAccess("personal", address, false, denyReason({ paused: Boolean(flag.__orionPersonalPaused), websocket: Boolean(key), key: offered, accepted }), who);
        socket.write(flag.__orionPersonalPaused ? "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n" : "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      noteAccess("personal", address, true, denyReason({ paused: false, websocket: true, key: offered, accepted: true }), who);
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${acceptKey(key || "")}\r\n\r\n`,
      );
      opened = true;
      client = {
        id: crypto.randomBytes(4).toString("hex"),
        socket,
        address: cleanAddress(socket.remoteAddress),
        name: who.name,
        device: who.device,
        connectedAt: Date.now(),
        lastSeen: Date.now(),
        bytesIn: 0,
        bytesOut: 0,
        pubkey: "",
        subs: new Map(),
      };
      clients().set(client.id, client);
      flag.__orionPersonalAccepted = (flag.__orionPersonalAccepted || 0) + 1;
    }
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 15;
      const length = buffer[1] & 127;
      let offset = 2;
      let size = length;
      if (length === 126) {
        if (buffer.length < 4) return;
        size = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        socket.destroy();
        return;
      }
      const masked = (buffer[1] & 128) !== 0;
      const maskAt = offset;
      if (masked) offset += 4;
      if (buffer.length < offset + size) return;
      const payload = Buffer.from(buffer.subarray(offset, offset + size));
      if (masked) {
        for (let i = 0; i < payload.length; i += 1) payload[i] ^= buffer[maskAt + (i % 4)];
      }
      buffer = buffer.subarray(offset + size);
      if (client) {
        client.lastSeen = Date.now();
        client.bytesIn += payload.length;
        flag.__orionPersonalBytesIn = (flag.__orionPersonalBytesIn || 0) + payload.length;
      }
      if (opcode === 8) {
        socket.end();
        return;
      }
      if (opcode === 9) {
        socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload]));
        continue;
      }
      if (opcode === 1 && client) handleMessage(client, payload.toString("utf8"));
    }
  });
  const drop = () => {
    if (client) clients().delete(client.id);
    client = null;
  };
  socket.on("close", drop);
  socket.on("error", () => {
    drop();
    socket.destroy();
  });
}

function dropAll() {
  for (const client of clients().values()) client.socket.destroy();
  clients().clear();
}

export function revokePersonalRelay() {
  if (!flag.__orionPersonalRelay) return personalRelayStatus();
  flag.__orionPersonalKey = crypto.randomBytes(16).toString("hex");
  setRelayKey("personal", flag.__orionPersonalKey);
  flag.__orionPersonalRevokedAt = Date.now();
  dropAll();
  recent().length = 0;
  return personalRelayStatus();
}

export function pausePersonalRelay(paused: boolean) {
  flag.__orionPersonalPaused = paused;
  return personalRelayStatus();
}

export function dropPersonalPerson(id: string) {
  const client = clients().get(id);
  if (client) client.socket.destroy();
  clients().delete(id);
  return personalRelayStatus();
}

export function dropPersonalPeople() {
  dropAll();
  return personalRelayStatus();
}

export function dropIdlePersonalPeople() {
  const cutoff = Date.now() - IDLE_MS;
  for (const client of clients().values()) {
    if (client.lastSeen < cutoff) client.socket.destroy();
  }
  return personalRelayStatus();
}

export function clearPersonalRelay() {
  recent().length = 0;
  return personalRelayStatus();
}

export function stopPersonalRelay() {
  dropAll();
  const server = flag.__orionPersonalServer;
  flag.__orionPersonalServer = undefined;
  flag.__orionPersonalRelay = false;
  if (!server) return Promise.resolve(personalRelayStatus());
  return new Promise<ReturnType<typeof personalRelayStatus>>((resolve) => {
    server.close(() => resolve(personalRelayStatus()));
  });
}

export function startPersonalRelay() {
  if (flag.__orionPersonalRelay) return Promise.resolve(personalRelayStatus());
  flag.__orionPersonalKey = undefined;
  personalKey();
  return new Promise<ReturnType<typeof personalRelayStatus>>((resolve) => {
    const server = net.createServer((socket) => attachSocket(socket));
    flag.__orionPersonalServer = server;
    server.on("error", () => {
      flag.__orionPersonalRelay = false;
      flag.__orionPersonalServer = undefined;
      resolve({ ...personalRelayStatus(), running: false });
    });
    server.listen(PORT, "0.0.0.0", () => {
      flag.__orionPersonalRelay = true;
      flag.__orionPersonalStartedAt = Date.now();
      resolve(personalRelayStatus());
    });
  });
}
