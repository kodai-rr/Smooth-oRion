import crypto from "node:crypto";
import net from "node:net";
import os from "node:os";
import { accessLogs, autoConnect, denyReason, noteAccess, relayKey, setRelayKey, whoFromHead, type RelayLog, type RelayWho } from "./relay-access";
import { verifyFrameSig, verifyRelayWho } from "./pqc-id";

const PORT = 47831;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const IDLE_MS = 10 * 60 * 1000;

export type RelayPerson = {
  id: string;
  address: string;
  place: string;
  name: string;
  device: string;
  connectedAt: number;
  lastSeen: number;
  bytesIn: number;
  bytesOut: number;
  detail: string;
};

export type RelayAdminStatus = {
  running: boolean;
  port: number;
  local: string;
  network: string[];
  paused: boolean;
  encryption: string;
  people: RelayPerson[];
  autoConnect: boolean;
  logs: RelayLog[];
  stats: {
    connected: number;
    accepted: number;
    refused: number;
    bytesIn: number;
    bytesOut: number;
    startedAt: number;
    revokedAt: number;
    topics: number;
  };
};

type Live = {
  id: string;
  socket: net.Socket;
  address: string;
  name: string;
  device: string;
  connectedAt: number;
  lastSeen: number;
  bytesIn: number;
  bytesOut: number;
  topics: Set<string>;
};

const flag = globalThis as typeof globalThis & {
  __orionLocalSignal?: boolean;
  __orionLocalKey?: string;
  __orionLocalPaused?: boolean;
  __orionLocalStartedAt?: number;
  __orionLocalRevokedAt?: number;
  __orionLocalAccepted?: number;
  __orionLocalRefused?: number;
  __orionLocalBytesIn?: number;
  __orionLocalBytesOut?: number;
  __orionLocalLive?: Map<string, Live>;
  __orionLocalServer?: net.Server;
};

function localKey() {
  const stored = relayKey("local");
  if (stored) {
    flag.__orionLocalKey = stored;
    return stored;
  }
  if (!flag.__orionLocalKey) {
    flag.__orionLocalKey = crypto.randomBytes(16).toString("hex");
    setRelayKey("local", flag.__orionLocalKey);
  }
  return flag.__orionLocalKey;
}

function live() {
  if (!flag.__orionLocalLive) flag.__orionLocalLive = new Map();
  return flag.__orionLocalLive;
}

function joinUrl(url: string) {
  return `${url}/?key=${localKey()}`;
}

function lanBases() {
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

function cleanRemote(socket: net.Socket) {
  return cleanAddress(socket.remoteAddress);
}

function peopleNow(): RelayPerson[] {
  return [...live().values()].map((item) => ({
    id: item.id,
    address: item.address,
    place: placeOf(item.address),
    name: item.name,
    device: item.device,
    connectedAt: item.connectedAt,
    lastSeen: item.lastSeen,
    bytesIn: item.bytesIn,
    bytesOut: item.bytesOut,
    detail: item.name ? `${item.name}${item.device ? ` · device ${item.device}` : ""}` : item.topics.size ? `${item.topics.size} room ${item.topics.size === 1 ? "topic" : "topics"}` : "Joined",
  }));
}

export function localRelayStatus(): RelayAdminStatus {
  const running = Boolean(flag.__orionLocalSignal);
  const topics = new Set<string>();
  for (const item of live().values()) for (const topic of item.topics) topics.add(topic);
  return {
    running,
    port: PORT,
    local: running ? joinUrl(`ws://127.0.0.1:${PORT}`) : "",
    network: running ? lanBases().filter((url) => !url.includes("127.0.0.1")).map(joinUrl) : [],
    paused: Boolean(flag.__orionLocalPaused),
    encryption: "Join key required. Frames are ML-DSA-65 signed and sealed with AES-GCM.",
    people: running ? peopleNow() : [],
    autoConnect: autoConnect("local"),
    logs: accessLogs("local"),
    stats: {
      connected: live().size,
      accepted: flag.__orionLocalAccepted || 0,
      refused: flag.__orionLocalRefused || 0,
      bytesIn: flag.__orionLocalBytesIn || 0,
      bytesOut: flag.__orionLocalBytesOut || 0,
      startedAt: flag.__orionLocalStartedAt || 0,
      revokedAt: flag.__orionLocalRevokedAt || 0,
      topics: topics.size,
    },
  };
}

export function localPeerUrls() {
  return localRelayStatus().local ? [localRelayStatus().local] : [];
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
  const expected = flag.__orionLocalKey || "";
  if (!expected || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

function sealText(text: string) {
  const key = crypto.createHash("sha256").update(localKey()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return JSON.stringify({ v: 1, iv: iv.toString("base64"), data: encrypted.toString("base64") });
}

function openText(raw: string) {
  try {
    const parsed = JSON.parse(raw) as { v?: number; iv?: string; data?: string; kem?: string; dsa?: string; sig?: string };
    if (parsed.v !== 2 || !parsed.iv || !parsed.data || !verifyFrameSig(parsed)) return "";
    const key = crypto.createHash("sha256").update(localKey()).digest();
    const packed = Buffer.from(parsed.data, "base64");
    if (packed.length < 17) return "";
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(parsed.iv, "base64"));
    decipher.setAuthTag(packed.subarray(packed.length - 16));
    return Buffer.concat([decipher.update(packed.subarray(0, packed.length - 16)), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

function acceptKey(key: string) {
  return crypto.createHash("sha1").update(key + GUID).digest("base64");
}

function encodeText(text: string) {
  const data = Buffer.from(text);
  const head = data.length < 126
    ? Buffer.from([0x81, data.length])
    : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]);
  return Buffer.concat([head, data]);
}

function writeFrame(person: Live, frame: Buffer) {
  if (person.socket.destroyed) return;
  person.socket.write(frame);
  person.bytesOut += frame.length;
  flag.__orionLocalBytesOut = (flag.__orionLocalBytesOut || 0) + frame.length;
}

function attachSocket(socket: net.Socket, rooms: Map<string, Set<net.Socket>>) {
  let buffer = Buffer.alloc(0);
  let opened = false;
  let person: Live | null = null;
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
      const address = cleanRemote(socket);
      const who: RelayWho = whoFromHead(head);
      if (flag.__orionLocalPaused || !accepted) {
        flag.__orionLocalRefused = (flag.__orionLocalRefused || 0) + 1;
        noteAccess("local", address, false, denyReason({ paused: Boolean(flag.__orionLocalPaused), websocket: Boolean(key), key: offered, accepted }), who);
        socket.write(flag.__orionLocalPaused ? "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n" : "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      noteAccess("local", address, true, denyReason({ paused: false, websocket: true, key: offered, accepted: true }), who);
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${acceptKey(key || "")}\r\n\r\n`,
      );
      opened = true;
      person = {
        id: crypto.randomBytes(4).toString("hex"),
        socket,
        address: cleanRemote(socket),
        name: who.name,
        device: who.device,
        connectedAt: Date.now(),
        lastSeen: Date.now(),
        bytesIn: 0,
        bytesOut: 0,
        topics: new Set(),
      };
      live().set(person.id, person);
      flag.__orionLocalAccepted = (flag.__orionLocalAccepted || 0) + 1;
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
      if (person) {
        person.lastSeen = Date.now();
        person.bytesIn += payload.length;
        flag.__orionLocalBytesIn = (flag.__orionLocalBytesIn || 0) + payload.length;
      }
      handleFrame(person, rooms, opcode, payload);
    }
  });
  const drop = () => {
    if (!person) return;
    live().delete(person.id);
    for (const topic of person.topics) rooms.get(topic)?.delete(socket);
    person = null;
  };
  socket.on("close", drop);
  socket.on("error", () => {
    drop();
    socket.destroy();
  });
}

function handleFrame(person: Live | null, rooms: Map<string, Set<net.Socket>>, opcode: number, payload: Buffer) {
  if (!person) return;
  if (opcode === 8) {
    person.socket.end();
    return;
  }
  if (opcode === 9) {
    writeFrame(person, Buffer.concat([Buffer.from([0x8a, payload.length]), payload]));
    return;
  }
  if (opcode !== 1) return;
  const opened = openText(payload.toString("utf8"));
  if (!opened) return;
  let message: { type?: string; topic?: string; payload?: unknown; name?: string; device?: string; kem?: string; dsa?: string; sig?: string };
  try {
    message = JSON.parse(opened) as { type?: string; topic?: string; payload?: unknown; name?: string; device?: string; kem?: string; dsa?: string; sig?: string };
  } catch {
    return;
  }
  if (message.type === "hello") {
    const signed = verifyRelayWho(message);
    if (signed) {
      person.name = signed.name;
      person.device = signed.device;
    }
    writeFrame(person, encodeText(sealText(JSON.stringify({ type: "peers", urls: [] }))));
    return;
  }
  const topic = typeof message.topic === "string" ? message.topic.slice(0, 200) : "";
  if (!topic) return;
  if (message.type === "subscribe") {
    person.topics.add(topic);
    const set = rooms.get(topic) || new Set<net.Socket>();
    set.add(person.socket);
    rooms.set(topic, set);
    return;
  }
  if (message.type === "unsubscribe") {
    person.topics.delete(topic);
    rooms.get(topic)?.delete(person.socket);
    return;
  }
  if (message.type !== "publish") return;
  const text = sealText(JSON.stringify({ topic, payload: message.payload ?? null }));
  const frame = encodeText(text);
  for (const peer of rooms.get(topic) || []) {
    if (peer === person.socket || peer.destroyed) continue;
    const other = [...live().values()].find((item) => item.socket === peer);
    if (other) writeFrame(other, frame);
    else peer.write(frame);
  }
}

export function startLocalSignal() {
  if (flag.__orionLocalSignal) return localRelayStatus();
  flag.__orionLocalKey = undefined;
  flag.__orionLocalSignal = true;
  flag.__orionLocalStartedAt = Date.now();
  localKey();
  const rooms = new Map<string, Set<net.Socket>>();
  const server = net.createServer((socket) => attachSocket(socket, rooms));
  flag.__orionLocalServer = server;
  server.on("error", () => {
    flag.__orionLocalSignal = false;
    flag.__orionLocalServer = undefined;
  });
  server.listen(PORT, "0.0.0.0");
  return localRelayStatus();
}

export function stopLocalSignal() {
  dropAll();
  const server = flag.__orionLocalServer;
  flag.__orionLocalServer = undefined;
  flag.__orionLocalSignal = false;
  if (!server) return Promise.resolve(localRelayStatus());
  return new Promise<ReturnType<typeof localRelayStatus>>((resolve) => {
    server.close(() => resolve(localRelayStatus()));
  });
}

function dropAll() {
  for (const person of live().values()) person.socket.destroy();
  live().clear();
}

export function revokeLocalSignal() {
  flag.__orionLocalKey = crypto.randomBytes(16).toString("hex");
  setRelayKey("local", flag.__orionLocalKey);
  flag.__orionLocalRevokedAt = Date.now();
  dropAll();
  return localRelayStatus();
}

export function pauseLocalSignal(paused: boolean) {
  flag.__orionLocalPaused = paused;
  return localRelayStatus();
}

export function dropLocalPerson(id: string) {
  const person = live().get(id);
  if (person) person.socket.destroy();
  live().delete(id);
  return localRelayStatus();
}

export function dropLocalPeople() {
  dropAll();
  return localRelayStatus();
}

export function dropIdleLocalPeople() {
  const cutoff = Date.now() - IDLE_MS;
  for (const person of live().values()) {
    if (person.lastSeen < cutoff) person.socket.destroy();
  }
  return localRelayStatus();
}
