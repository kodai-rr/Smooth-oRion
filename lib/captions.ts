import { completeChat } from "./llm";
import { defaultModel, envKeyName, safeModel, safeProvider, type ProviderId } from "./models";
import type { SessionData } from "./types";

export const CAPTION_LANGS = [
  ["en", "English"],
  ["zh", "Chinese"],
  ["ms", "Malay"],
  ["ta", "Tamil"],
  ["fil", "Filipino"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["pt", "Portuguese"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["ar", "Arabic"],
  ["hi", "Hindi"],
  ["id", "Indonesian"],
  ["vi", "Vietnamese"],
  ["th", "Thai"],
] as const;

export type CaptionLang = (typeof CAPTION_LANGS)[number][0];

export type CaptionKeys = {
  groq: string;
  openai: string;
  gemini: string;
  chat: { provider: ProviderId; apiKey: string; model: string } | null;
};

type Bridge = {
  httpPost?: (url: string, body: string, contentType: string, authorization: string, apiKey: string) => string | Promise<string>;
  httpPostB64?: (url: string, body: string, contentType: string, authorization: string, apiKey: string) => string | Promise<string>;
};

const MISSING = "Captions need a Groq, OpenAI, or Gemini key in Account.";

export function captionLabel(value: string) {
  const id = value.trim().toLowerCase().slice(0, 8);
  return CAPTION_LANGS.find((item) => item[0] === id)?.[1] || "English";
}

export function captionLangId(value: string): CaptionLang {
  const id = value.trim().toLowerCase().slice(0, 8);
  return CAPTION_LANGS.find((item) => item[0] === id)?.[0] || "en";
}

export function captionKeys(data: SessionData, env: (name: string) => string): CaptionKeys {
  const saved = (id: ProviderId) => {
    const stored = id === "xai" ? data.xaiApiKey : data.providerKeys?.[id as "groq"];
    return stored?.trim() || env(envKeyName(id));
  };
  const preferred = safeProvider(data.provider);
  const order: ProviderId[] = [preferred, "groq", "openai", "gemini", "xai", "openrouter", "anthropic"];
  const chatId = order.find((id, index) => order.indexOf(id) === index && saved(id)) || null;
  const model = chatId === "gemini" && data.model?.trim() ? safeModel(data.model, "gemini") : chatId ? (chatId === preferred ? safeModel(data.model, chatId) : defaultModel(chatId)) : "";
  return {
    groq: saved("groq"),
    openai: saved("openai"),
    gemini: saved("gemini"),
    chat: chatId ? { provider: chatId, apiKey: saved(chatId), model } : null,
  };
}

export async function captionFromAudio(keys: CaptionKeys, bytes: Uint8Array, mime: string, lang: string) {
  const label = captionLabel(lang);
  const type = mime.split(";")[0].trim() || "audio/webm";
  if (keys.groq || keys.openai) {
    const heard = await transcribe(keys, bytes, type);
    if (!heard) return "";
    return translate(keys, heard, label);
  }
  if (keys.gemini) return geminiCaption(keys.gemini, keys.chat?.provider === "gemini" ? keys.chat.model : "gemini-3.5-flash-lite", bytes, type, label);
  throw new Error(MISSING);
}

async function transcribe(keys: CaptionKeys, bytes: Uint8Array, mime: string) {
  const groq = Boolean(keys.groq);
  const boundary = `orion${Date.now().toString(36)}`;
  const body = multipart(boundary, groq ? "whisper-large-v3-turbo" : "whisper-1", bytes, mime);
  const url = groq ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions";
  const payload = await postBytes(url, body, `multipart/form-data; boundary=${boundary}`, `Bearer ${groq ? keys.groq : keys.openai}`);
  const text = typeof payload.text === "string" ? payload.text.replace(/\s+/g, " ").trim() : "";
  return text.slice(0, 800);
}

async function translate(keys: CaptionKeys, transcript: string, label: string) {
  const chat = keys.chat;
  if (!chat) throw new Error(MISSING);
  try {
    const text = await completeChat(chat, [
      { role: "system", content: `You write on-screen captions. Translate the transcript into ${label}. Return only the spoken words in ${label}. If there is no speech, return an empty reply.` },
      { role: "user", content: transcript },
    ]);
    return clean(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("empty reply")) return "";
    throw error;
  }
}

async function geminiCaption(key: string, model: string, bytes: Uint8Array, mime: string, label: string) {
  const payload = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      contents: [{
        role: "user",
        parts: [
          { text: `Write an on-screen caption. Listen to this audio and return only the spoken words in ${label}. If there is no speech, return an empty reply.` },
          { inline_data: { mime_type: mime, data: bytesToBase64(bytes) } },
        ],
      }],
    },
  );
  const parts = payload.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((part) => part.text || "").join(" ") : "";
  return clean(text);
}

function clean(text: string) {
  return text.replace(/\s+/g, " ").replace(/^["']|["']$/g, "").trim().slice(0, 240);
}

function multipart(boundary: string, model: string, bytes: Uint8Array, mime: string) {
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n${model}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\njson\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="clip.webm"\r\nContent-Type: ${mime}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const out = new Uint8Array(head.length + bytes.length + tail.length);
  out.set(head, 0);
  out.set(bytes, head.length);
  out.set(tail, head.length + bytes.length);
  return out;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function bridge() {
  if (typeof window === "undefined") return null;
  const shell = (window as Window & { SmoothOrion?: Bridge }).SmoothOrion;
  return shell?.httpPost ? shell : null;
}

async function postBytes(url: string, bytes: Uint8Array, contentType: string, authorization: string) {
  const shell = bridge();
  if (shell?.httpPostB64) {
    const packed = await shell.httpPostB64(url, bytesToBase64(bytes), contentType, authorization, "");
    return unpack(packed);
  }
  const response = await fetch(url, { method: "POST", headers: { Authorization: authorization, "Content-Type": contentType }, body: bytes as BufferSource });
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string }; text?: string };
  if (!response.ok) throw new Error(payload.error?.message || "The caption service rejected that clip.");
  return payload;
}

async function postJson(url: string, body: unknown) {
  const shell = bridge();
  const raw = JSON.stringify(body);
  if (shell?.httpPost) return unpack(await shell.httpPost(url, raw, "application/json", "", ""));
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: raw });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown> & { error?: { message?: string } };
  if (!response.ok) throw new Error(payload.error?.message || "The caption service rejected that clip.");
  return payload as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
}

function unpack(packed: string) {
  const first = packed.indexOf("\n");
  const second = packed.indexOf("\n", first + 1);
  const status = Number(packed.slice(0, first));
  const encoded = second >= 0 ? packed.slice(second + 1) : "";
  const text = encoded ? atob(encoded) : "";
  const payload = text ? JSON.parse(text) as { error?: { message?: string }; text?: string; candidates?: { content?: { parts?: { text?: string }[] } }[] } : {};
  if (!status || status >= 400) throw new Error(payload.error?.message || text.slice(0, 180) || "The caption service rejected that clip.");
  return payload;
}
