import { captionFromAudio, captionKeys } from "@/lib/captions";
import { completeChat } from "@/lib/llm";
import { modelLabel, modelTier, PROVIDER_IDS, safeModel, safeProvider, type ProviderId } from "@/lib/models";
import { addressKeyFromHex, fromHex, generateAddressKey, kemWithKey, openAddresses, toHex, type AddressKey } from "@/lib/pqc-address";
import { bump, emptyStats } from "@/lib/stats";
import type { SessionData } from "@/lib/types";
import { claimName, hydrateRecovery, keptHandle, localRecovery, releaseName, relinquishLostName, restoreName } from "@/lib/name-chain";

const SESSION_KEY = "smooth-orion-android-session";
const RECOVERY_KEY = "smooth-orion-name-recovery";
const SK_NAME = "smooth-orion-mlkem768-sk";
const PK_NAME = "smooth-orion-mlkem768-pk";

type VaultMsg = {
  id?: string;
  op?: string;
  action?: string;
  body?: string;
  text?: string;
  kemOp?: string;
  hex?: string;
  audio?: string;
  mime?: string;
  lang?: string;
};

type Rpc = { secretLoad: (name: string) => Promise<string>; secretSave: (name: string, body: string) => Promise<string> };

let session: SessionData = {};
let address: AddressKey | null = null;
const wait = new Map<string, (value: string) => void>();
let rpcN = 0;

function ask(op: string, fields: Record<string, string>) {
  const id = `v${++rpcN}`;
  return new Promise<string>((resolve) => {
    wait.set(id, resolve);
    const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
    host?.postMessage(JSON.stringify({ id, op, ...fields }));
  });
}

function installRpc() {
  const bridge: Rpc = {
    secretLoad: (name) => ask("secretRead", { name }),
    secretSave: (name, body) => ask("secretWrite", { name, body }),
  };
  (window as unknown as { SmoothOrion?: Rpc }).SmoothOrion = bridge;
  const host = (window as unknown as { VaultHost?: { onmessage: ((event: MessageEvent) => void) | null } }).VaultHost;
  if (!host) return;
  host.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as { id?: string; result?: string };
      const done = msg.id ? wait.get(msg.id) : undefined;
      if (!done) return;
      wait.delete(msg.id || "");
      done(msg.result || "");
    } catch {
      // A vault reply that is not JSON is ignored.
    }
  };
}

async function readSecret(name: string) {
  const packed = JSON.parse(await ask("secretRead", { name }) || "{\"ok\":false}") as { ok?: boolean; value?: string };
  if (!packed.ok) return null;
  return typeof packed.value === "string" ? packed.value : "";
}

async function writeSecret(name: string, value: string) {
  return await ask("secretWrite", { name, body: value }) === "1";
}

function idb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("vault")) open.result.createObjectStore("vault");
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction("vault").objectStore("vault").get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

function dropDb(name: string) {
  return new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

function hexBytes(hex: string) {
  return fromHex(hex);
}

async function migrateWrappedAddress() {
  let db: IDBDatabase | null = null;
  try {
    db = await idb("smooth-orion-identity");
    const record = await idbGet<{ v: number; iv: string; ct: string; pk: string }>(db, "record");
    const aes = await idbGet<CryptoKey>(db, "wrap");
    if (!record || !aes || record.v !== 2) return null;
    const secret = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: hexBytes(record.iv) }, aes, hexBytes(record.ct)));
    return { sk: toHex(secret), pk: record.pk };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function migrateDeviceSecret(name: string) {
  let db: IDBDatabase | null = null;
  try {
    db = await idb("smooth-orion-device");
    const record = await idbGet<{ iv: string; ct: string }>(db, name);
    const aes = await idbGet<CryptoKey>(db, "wrap");
    if (!record || !aes) return "";
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: hexBytes(record.iv) }, aes, hexBytes(record.ct));
    return new TextDecoder().decode(plain);
  } catch {
    return "";
  } finally {
    db?.close();
  }
}

async function migrate() {
  let dropIdentity = false;
  let dropDevice = false;
  const storedRecovery = await readSecret("name-recovery");
  if (storedRecovery !== null) {
    if (storedRecovery) {
      localStorage.removeItem(RECOVERY_KEY);
      dropDevice = true;
    } else {
      const legacy = localStorage.getItem(RECOVERY_KEY) || await migrateDeviceSecret("name-recovery");
      if (!legacy || await writeSecret("name-recovery", legacy)) {
        localStorage.removeItem(RECOVERY_KEY);
        dropDevice = true;
      }
    }
  }
  const storedAddress = await readSecret("address");
  if (storedAddress !== null) {
    if (storedAddress) {
      localStorage.removeItem(SK_NAME);
      localStorage.removeItem(PK_NAME);
      dropIdentity = true;
    } else {
      let sk = localStorage.getItem(SK_NAME);
      let pk = localStorage.getItem(PK_NAME);
      if (!sk || !pk) {
        const wrapped = await migrateWrappedAddress();
        sk = wrapped?.sk || "";
        pk = wrapped?.pk || "";
      }
      if (!sk || !pk || await writeSecret("address", JSON.stringify({ sk, pk }))) {
        localStorage.removeItem(SK_NAME);
        localStorage.removeItem(PK_NAME);
        dropIdentity = true;
      }
    }
  }
  const storedSession = await readSecret("session");
  if (storedSession !== null) {
    const legacySession = localStorage.getItem(SESSION_KEY);
    if (!legacySession || storedSession || await writeSecret("session", legacySession)) localStorage.removeItem(SESSION_KEY);
  }
  if (dropIdentity) await dropDb("smooth-orion-identity");
  if (dropDevice) await dropDb("smooth-orion-device");
}

async function loadSession() {
  const raw = await readSecret("session");
  if (raw === null) return;
  if (!raw) {
    session = {};
    return;
  }
  try {
    const parsed = JSON.parse(raw) as SessionData;
    session = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    session = {};
  }
}

async function saveSession() {
  await writeSecret("session", JSON.stringify(session));
}

function savedKey(provider: ProviderId) {
  if (provider === "xai") return session.xaiApiKey?.trim() || "";
  return session.providerKeys?.[provider]?.trim() || "";
}

function present() {
  const provider = safeProvider(session.provider);
  const model = safeModel(session.model, provider);
  const key = savedKey(provider);
  const keys = Object.fromEntries(PROVIDER_IDS.map((id) => [id, Boolean(savedKey(id))]));
  return {
    grok: Boolean(session.xaiApiKey?.trim()),
    grokSource: session.xaiApiKey?.trim() ? "saved" : null,
    provider,
    model,
    modelLabel: modelLabel(provider, model),
    tier: modelTier(provider, model),
    llm: Boolean(key),
    llmSource: key ? "saved" : null,
    keys,
    savedKeys: keys,
    xConfigured: Boolean(session.xClientId?.trim()),
    xSource: session.xClientId?.trim() ? "saved" : null,
    xConnected: Boolean(session.x?.accessToken && session.x.user),
    spotifyConfigured: Boolean(session.spotifyClientId?.trim() && session.spotifyClientSecret?.trim()),
    spotifySource: session.spotifyClientId?.trim() ? "saved" : null,
    spotifyConnected: Boolean(session.spotify?.accessToken && session.spotify.user),
    spotifyUser: session.spotify?.user ?? null,
    googleConnected: Boolean(session.google?.sub && session.google.email),
    googleUser: session.google
      ? {
          sub: session.google.sub,
          email: session.google.email,
          name: session.google.name,
          picture: session.google.picture,
          linkedAt: session.google.linkedAt,
        }
      : null,
    user: session.x?.user ?? null,
    posts: session.posts ?? [],
    stats: session.stats ?? emptyStats(),
    callbackUrl: `${location.origin}/api/x/callback`,
    spotifyCallbackUrl: `${location.origin}/api/spotify/callback`,
    googleCallbackUrl: `${location.origin}/api/google/callback`,
    grokBotConfigured: Boolean(session.grokWebhookUrl && session.grokWebhookToken),
    mcpEnabled: Boolean(session.mcpEnabled && session.mcpToken),
    mcpUrl: `${location.origin}/api/mcp`,
    notes: session.notes ?? [],
  };
}

function secret(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  const next = value.trim();
  if (next.length < 6 || next.length > max) return "";
  return next;
}

function applySettings(body: Record<string, unknown>) {
  const provider = safeProvider(typeof body.provider === "string" ? body.provider : session.provider) as ProviderId;
  session.provider = provider;
  if (typeof body.model === "string") session.model = safeModel(body.model, provider);
  if (body.providerKey === null) {
    if (provider === "xai") delete session.xaiApiKey;
    else if (session.providerKeys) delete session.providerKeys[provider];
  } else if (typeof body.providerKey === "string") {
    const key = secret(body.providerKey, 400);
    if (key) {
      if (provider === "xai") session.xaiApiKey = key;
      else session.providerKeys = { ...session.providerKeys, [provider]: key };
    }
  }
  if (body.xClientId === null) delete session.xClientId;
  else if (typeof body.xClientId === "string" && secret(body.xClientId, 200)) session.xClientId = secret(body.xClientId, 200);
  if (body.xClientSecret === null) delete session.xClientSecret;
  else if (typeof body.xClientSecret === "string" && secret(body.xClientSecret, 300)) session.xClientSecret = secret(body.xClientSecret, 300);
  if (body.spotifyClientId === null) delete session.spotifyClientId;
  else if (typeof body.spotifyClientId === "string" && secret(body.spotifyClientId, 200)) session.spotifyClientId = secret(body.spotifyClientId, 200);
  if (body.spotifyClientSecret === null) delete session.spotifyClientSecret;
  else if (typeof body.spotifyClientSecret === "string" && secret(body.spotifyClientSecret, 300)) session.spotifyClientSecret = secret(body.spotifyClientSecret, 300);
}

async function ensureKey() {
  if (address) return address;
  const raw = await readSecret("address");
  if (raw) {
    const parsed = JSON.parse(raw) as { sk?: string; pk?: string };
    address = addressKeyFromHex(parsed.sk || "", parsed.pk || "");
    return address;
  }
  const created = generateAddressKey();
  const saved = await writeSecret("address", JSON.stringify({ sk: toHex(created.secretKey), pk: toHex(created.publicKey) }));
  if (!saved) throw new Error("The address key could not be saved.");
  address = created;
  return address;
}

function unpack(packed: string) {
  const first = packed.indexOf("\n");
  const second = packed.indexOf("\n", first + 1);
  const status = Number(packed.slice(0, first)) || 502;
  const type = packed.slice(first + 1, second) || "application/octet-stream";
  const binary = Uint8Array.from(atob(packed.slice(second + 1)), (char) => char.charCodeAt(0));
  return new Response(binary, { status, headers: { "Content-Type": type } });
}

function bytesFromB64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function onVault(msg: VaultMsg) {
  if (msg.op === "addressLoad" || msg.op === "addressMint") {
    const key = await ensureKey();
    return JSON.stringify({ ok: true, sealed: true, pk: toHex(key.publicKey) });
  }
  if (msg.op === "addressOpen") {
    const key = await ensureKey();
    const text = typeof msg.text === "string" ? msg.text.slice(0, 200_000) : "";
    return openAddresses(text, key.secretKey);
  }
  if (msg.op === "kem") {
    const key = await ensureKey();
    const op = msg.kemOp === "enc" ? "enc" : msg.kemOp === "dec" ? "dec" : "";
    if (!op || typeof msg.hex !== "string" || msg.hex.length > 8000) return "";
    const packed = kemWithKey(op, msg.hex, key);
    return packed ? JSON.stringify(packed) : "";
  }
  if (msg.op === "sessionView") return JSON.stringify(present());
  if (msg.op === "sessionPatch") {
    const body = JSON.parse(msg.body || "{}") as Record<string, unknown>;
    if (body.logout === "x") delete session.x;
    else if (body.logout === "spotify") delete session.spotify;
    else if (body.logout === "google") delete session.google;
    else applySettings(body);
    await saveSession();
    return JSON.stringify(present());
  }
  if (msg.op === "modelReply") return modelReply(msg.body || "{}");
  if (msg.op === "caption") return caption(msg.audio || "", msg.mime || "", msg.lang || "");
  if (msg.op === "nameOp") return nameOp(msg.action || "", msg.body || "{}");
  return "";
}

async function modelReply(raw: string) {
  const body = JSON.parse(raw) as { mode?: string; name?: string; messages?: { role?: string; content?: string }[] };
  const provider = safeProvider(session.provider);
  const call = { provider, apiKey: savedKey(provider), model: safeModel(session.model, provider) };
  if (!call.apiKey) return JSON.stringify({ error: "Add an API key for this model in Preferences. X does not need to be connected.", status: 400 });
  if (body.mode !== "standin") return JSON.stringify({ error: "That model action is not available on this phone.", status: 400 });
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 24) : "";
  const turns = (Array.isArray(body.messages) ? body.messages : []).flatMap((item) => {
    if ((item.role !== "user" && item.role !== "assistant") || typeof item.content !== "string") return [];
    return [{ role: item.role, content: item.content.trim() }];
  });
  if (!name || !turns.length) return JSON.stringify({ error: "Send the chat so far before asking for a reply.", status: 400 });
  try {
    const text = (await completeChat(call, [
      { role: "system", content: `You are ${name} in a live chat. Write the next message as ${name} only. First person, one short reply, plain text.` },
      ...turns,
    ])).replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) return JSON.stringify({ error: "The model returned an empty reply.", status: 502 });
    bump(session, "replies");
    await saveSession();
    return JSON.stringify({ text });
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : "The model failed.", status: 502 });
  }
}

async function caption(audio: string, mime: string, lang: string) {
  try {
    const bytes = bytesFromB64(audio);
    if (bytes.length < 800 || bytes.length > 500_000) return JSON.stringify({ error: "That clip is the wrong size.", status: 400 });
    const line = await captionFromAudio(captionKeys(session, () => ""), bytes, mime || "audio/webm", lang || "orig");
    return JSON.stringify(line);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Captions failed.";
    return JSON.stringify({ error: message, status: message.includes("key in Preferences") ? 400 : 502 });
  }
}

async function nameOp(action: string, raw: string) {
  const body = JSON.parse(raw || "{}") as { value?: string; token?: string };
  if (action === "reveal") {
    const token = localRecovery();
    if (token) {
      const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
      host?.postMessage(JSON.stringify({ event: "recovery", value: token }));
    }
    return "shown";
  }
  if (action === "status") {
    await hydrateRecovery();
    return JSON.stringify({ name: keptHandle() || "" });
  }
  if (action === "claim") {
    const result = await claimName(String(body.value || ""));
    if ("error" in result) return JSON.stringify(result);
    const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
    host?.postMessage(JSON.stringify({ event: "recovery", value: result.recovery }));
    return JSON.stringify({ name: result.name, block: result.block });
  }
  if (action === "restore") return JSON.stringify(await restoreName(String(body.token || "")));
  if (action === "release") return JSON.stringify(await releaseName());
  if (action === "relinquish") {
    const lost = await relinquishLostName();
    return JSON.stringify({ name: lost?.name || "" });
  }
  return JSON.stringify({ error: "That name action is not available." });
}

async function boot() {
  installRpc();
  const net = (window as unknown as { SmoothOrion: Rpc & { httpPost?: Function; httpPostB64?: Function } }).SmoothOrion;
  net.httpPost = (url: string, body: string, contentType: string, authorization: string, apiKey: string) => ask("httpPost", { url, body, contentType, authorization, apiKey });
  net.httpPostB64 = (url: string, body: string, contentType: string, authorization: string, apiKey: string) => ask("httpPostB64", { url, body, contentType, authorization, apiKey });
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || "GET").toUpperCase();
    if (method !== "POST") return nativeFetch(input, init);
    const target = new URL(raw);
    if (target.protocol !== "https:") return nativeFetch(input, init);
    const headers = new Headers(init?.headers);
    const payload = typeof init?.body === "string" ? init.body : "";
    return unpack(await ask("httpPost", {
      url: target.href,
      body: payload,
      contentType: headers.get("content-type") || "application/json",
      authorization: headers.get("authorization") || "",
      apiKey: headers.get("x-api-key") || "",
    }));
  };
  await migrate();
  await loadSession();
  await hydrateRecovery();
  try { await ensureKey(); } catch { /* The chat can retry when a call needs the key. */ }
  const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
  host?.postMessage(JSON.stringify({ event: "ready" }));
}

(window as unknown as { __orionVault?: (msg: VaultMsg) => void }).__orionVault = (msg) => {
  void onVault(msg).then((result) => {
    const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
    host?.postMessage(JSON.stringify({ id: msg.id, result }));
  }).catch(() => {
    const host = (window as unknown as { VaultHost?: { postMessage: (body: string) => void } }).VaultHost;
    host?.postMessage(JSON.stringify({ id: msg.id, result: "" }));
  });
};

void boot();
