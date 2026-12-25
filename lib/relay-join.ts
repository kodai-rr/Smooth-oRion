export type JoinKind = "local" | "personal" | "custom";

export type JoinCredential = {
  url: string;
  host: string;
  port: string;
  key: string;
  kind: JoinKind;
};

export type JoinResult = {
  ok: boolean;
  kind: JoinKind | "";
  url: string;
  message: string;
};

const LOCAL_PORT = "47831";
const PERSONAL_PORT = "47832";

function privateHost(host: string) {
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

/** Read a pasted join address. Local and personal relays require the key in the address. */
export function parseJoinCredential(raw: string): JoinCredential | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "ws:" && url.protocol !== "wss:") return null;
    if (!url.hostname) return null;
    if (url.protocol === "ws:" && !privateHost(url.hostname)) return null;
    const key = url.searchParams.get("key") || "";
    const port = url.port || (url.protocol === "wss:" ? "443" : "80");
    const kind: JoinKind = port === LOCAL_PORT ? "local" : port === PERSONAL_PORT ? "personal" : "custom";
    if ((kind === "local" || kind === "personal") && !key) return null;
    return { url: trimmed, host: url.hostname, port, key, kind };
  } catch {
    return null;
  }
}

export function loopbackJoinUrl(credential: JoinCredential) {
  if (credential.kind !== "local" && credential.kind !== "personal") return "";
  if (!credential.key) return "";
  const port = credential.kind === "local" ? LOCAL_PORT : PERSONAL_PORT;
  return `ws://127.0.0.1:${port}/?key=${encodeURIComponent(credential.key)}`;
}

async function sealFrame(secret: string, text: string) {
  const { signFrame } = await import("./pqc-identity");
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
    const { verifyFrameSig } = await import("./pqc-id");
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

async function probeLocal(url: string, key: string) {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let socket: WebSocket;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* The probe socket is already closed. */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4000);
    try {
      socket = new WebSocket(url);
    } catch {
      finish(false);
      return;
    }
    socket.addEventListener("open", () => {
      void import("./relay-who").then(({ signedClientWho }) => signedClientWho()).then((who) => sealFrame(key, JSON.stringify({ type: "hello", ...who }))).then((frame) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(frame);
      });
    });
    socket.addEventListener("message", (event) => {
      void openFrame(key, String(event.data)).then((plain) => {
        if (!plain) return;
        try {
          const message = JSON.parse(plain) as { type?: string };
          if (message.type === "peers") finish(true);
        } catch {
          // The relay sent a frame this join check does not use.
        }
      });
    });
    socket.addEventListener("error", () => finish(false));
  });
}

async function probePersonal(url: string) {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let socket: WebSocket;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* The probe socket is already closed. */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4000);
    try {
      socket = new WebSocket(url);
    } catch {
      finish(false);
      return;
    }
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify(["REQ", "join-check", { kinds: [1], since: Math.floor(Date.now() / 1000) }]));
    });
    socket.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(String(event.data)) as unknown;
        if (Array.isArray(message) && message[0] === "EOSE" && message[1] === "join-check") finish(true);
      } catch {
        // The relay sent a frame this join check does not use.
      }
    });
    socket.addEventListener("error", () => finish(false));
  });
}

async function probeCustom(url: string) {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let socket: WebSocket;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* The probe socket is already closed. */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4000);
    try {
      socket = new WebSocket(url);
    } catch {
      finish(false);
      return;
    }
    socket.addEventListener("open", () => finish(true));
    socket.addEventListener("error", () => finish(false));
    socket.addEventListener("close", () => finish(false));
  });
}

async function probeCredential(credential: JoinCredential) {
  if (credential.kind === "local") return probeLocal(credential.url, credential.key);
  if (credential.kind === "personal") return probePersonal(credential.url);
  return probeCustom(credential.url);
}

async function thisComputerMatch(credential: JoinCredential) {
  const path = credential.kind === "personal" ? "/api/personal-relay" : "/api/local-relay";
  try {
    const response = await fetch(path);
    if (!response.ok) return "";
    const body = await response.json() as { local?: string; network?: string[] };
    const urls = [body.local, ...(body.network || [])].filter((item): item is string => Boolean(item));
    if (urls.includes(credential.url)) return body.local || loopbackJoinUrl(credential);
    const loop = loopbackJoinUrl(credential);
    if (loop && urls.some((item) => item.includes(`key=${credential.key}`))) return body.local || loop;
    return "";
  } catch {
    return "";
  }
}

function successMessage(kind: JoinKind) {
  if (kind === "local") return "Connected to the local relay.";
  if (kind === "personal") return "Connected to the personal relay.";
  return "Connected to the relay.";
}

/** Try the pasted credentials. A local address on this computer may answer on loopback. */
export async function joinRelayCredential(raw: string, whoName = ""): Promise<JoinResult> {
  const credential = parseJoinCredential(raw);
  if (!credential) {
    return { ok: false, kind: "", url: "", message: "Paste the join address that includes the key." };
  }
  const { readyRelayUrl } = await import("./relay-who");
  const named = { ...credential, url: await readyRelayUrl(credential.url, whoName) };
  if (await probeCredential(named)) {
    return { ok: true, kind: credential.kind, url: credential.url, message: successMessage(credential.kind) };
  }
  const fallback = await thisComputerMatch(credential);
  if (fallback && fallback !== credential.url) {
    const retry = { ...credential, url: await readyRelayUrl(fallback, whoName), host: "127.0.0.1" };
    if (await probeCredential(retry)) {
      return { ok: true, kind: credential.kind, url: fallback, message: successMessage(credential.kind) };
    }
  }
  return { ok: false, kind: credential.kind, url: credential.url, message: "That relay did not connect. The credentials were refused or the relay did not answer." };
}
