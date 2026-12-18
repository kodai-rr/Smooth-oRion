import crypto from "node:crypto";
import net from "node:net";

const PORT = 47831;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const flag = globalThis as typeof globalThis & { __orionLocalSignal?: boolean };

function lanUrls() {
  return [`ws://127.0.0.1:${PORT}`];
}

export function localPeerUrls() {
  return lanUrls();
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

function attachSocket(socket: net.Socket, rooms: Map<string, Set<net.Socket>>) {
  let buffer = Buffer.alloc(0);
  let opened = false;
  const topics = new Set<string>();
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (!opened) {
      const end = buffer.indexOf("\r\n\r\n");
      if (end < 0) return;
      const head = buffer.subarray(0, end).toString("utf8");
      buffer = buffer.subarray(end + 4);
      const key = head.match(/Sec-WebSocket-Key:\s*(.+)/i)?.[1]?.trim();
      if (!key) {
        socket.destroy();
        return;
      }
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
      );
      opened = true;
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
      handleFrame(socket, rooms, topics, opcode, payload);
    }
  });
  socket.on("close", () => {
    for (const topic of topics) rooms.get(topic)?.delete(socket);
  });
  socket.on("error", () => socket.destroy());
}

function handleFrame(socket: net.Socket, rooms: Map<string, Set<net.Socket>>, topics: Set<string>, opcode: number, payload: Buffer) {
  if (opcode === 8) {
    socket.end();
    return;
  }
  if (opcode !== 1) return;
  let message: { type?: string; topic?: string; payload?: unknown };
  try {
    message = JSON.parse(payload.toString("utf8")) as { type?: string; topic?: string; payload?: unknown };
  } catch {
    return;
  }
  if (message.type === "hello") {
    const urls = lanUrls().filter((url) => /^ws:\/\/(?:\d{1,3}\.){3}\d{1,3}:\d{2,5}$/.test(url)).slice(0, 32);
    socket.write(encodeText(JSON.stringify({ type: "peers", urls })));
    return;
  }
  const topic = typeof message.topic === "string" ? message.topic.slice(0, 200) : "";
  if (!topic) return;
  if (message.type === "subscribe") {
    topics.add(topic);
    const set = rooms.get(topic) || new Set<net.Socket>();
    set.add(socket);
    rooms.set(topic, set);
    return;
  }
  if (message.type === "unsubscribe") {
    topics.delete(topic);
    rooms.get(topic)?.delete(socket);
    return;
  }
  if (message.type !== "publish") return;
  const text = JSON.stringify({ topic, payload: message.payload ?? null });
  const frame = encodeText(text);
  for (const peer of rooms.get(topic) || []) {
    if (peer === socket || peer.destroyed) continue;
    peer.write(frame);
  }
}

export function startLocalSignal() {
  if (flag.__orionLocalSignal) return;
  flag.__orionLocalSignal = true;
  const rooms = new Map<string, Set<net.Socket>>();
  const server = net.createServer((socket) => attachSocket(socket, rooms));
  server.on("error", () => undefined);
  server.listen(PORT, "127.0.0.1");
}
