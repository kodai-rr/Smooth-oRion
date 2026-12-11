import { completeChat } from "./llm";
import { defaultModel, envKeyName, safeModel, safeProvider, type ProviderId } from "./models";
import type { SessionData } from "./types";

export const CAPTION_LANGS = [
  ["ar", "Arabic"],
  ["bn", "Bengali"],
  ["zh", "Chinese"],
  ["nl", "Dutch"],
  ["en", "English"],
  ["fil", "Filipino"],
  ["fr", "French"],
  ["de", "German"],
  ["el", "Greek"],
  ["he", "Hebrew"],
  ["hi", "Hindi"],
  ["id", "Indonesian"],
  ["it", "Italian"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["ms", "Malay"],
  ["fa", "Persian"],
  ["pl", "Polish"],
  ["pt", "Portuguese"],
  ["ro", "Romanian"],
  ["ru", "Russian"],
  ["es", "Spanish"],
  ["sw", "Swahili"],
  ["ta", "Tamil"],
  ["th", "Thai"],
  ["tr", "Turkish"],
  ["uk", "Ukrainian"],
  ["ur", "Urdu"],
  ["vi", "Vietnamese"],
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

export type CaptionLine = { text: string; heard: string; note?: string };

const HEARD_NAMES: Record<string, string> = {
  en: "English", english: "English",
  fil: "Filipino", tl: "Filipino", filipino: "Filipino", tagalog: "Filipino",
  fr: "French", french: "French",
  sw: "Swahili", swahili: "Swahili",
  zh: "Chinese", chinese: "Chinese",
  ms: "Malay", malay: "Malay",
  ta: "Tamil", tamil: "Tamil",
  es: "Spanish", spanish: "Spanish",
  de: "German", german: "German",
  pt: "Portuguese", portuguese: "Portuguese",
  ja: "Japanese", japanese: "Japanese",
  ko: "Korean", korean: "Korean",
  ar: "Arabic", arabic: "Arabic",
  hi: "Hindi", hindi: "Hindi",
  id: "Indonesian", indonesian: "Indonesian",
  vi: "Vietnamese", vietnamese: "Vietnamese",
  th: "Thai", thai: "Thai",
  el: "Greek", greek: "Greek",
  ru: "Russian", russian: "Russian",
  it: "Italian", italian: "Italian",
  tr: "Turkish", turkish: "Turkish",
  pl: "Polish", polish: "Polish",
  nl: "Dutch", dutch: "Dutch",
  uk: "Ukrainian", ukrainian: "Ukrainian",
  bn: "Bengali", bengali: "Bengali",
  ur: "Urdu", urdu: "Urdu",
  fa: "Persian", persian: "Persian", farsi: "Persian",
  he: "Hebrew", iw: "Hebrew", hebrew: "Hebrew",
  ro: "Romanian", romanian: "Romanian",
};

export function heardName(code: string) {
  const key = code.trim().toLowerCase();
  if (!key) return "";
  return HEARD_NAMES[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

export async function captionFromAudio(keys: CaptionKeys, bytes: Uint8Array, mime: string, lang: string): Promise<CaptionLine> {
  const original = !lang || lang === "orig";
  const label = original ? "" : captionLabel(lang);
  const type = mime.split(";")[0].trim() || "audio/webm";
  if (keys.groq || keys.openai) {
    const heard = await transcribe(keys, bytes, type);
    const name = heardName(heard.language);
    if (!heard.text) return { text: "", heard: name };
    if (original || name === label) return { text: heard.text, heard: name };
    try {
      return { text: await translate(keys, heard.text, name, label), heard: name };
    } catch {
      return { text: heard.text, heard: name, note: "Showing the original words. Translation failed." };
    }
  }
  if (keys.gemini) return geminiCaption(keys.gemini, keys.chat?.provider === "gemini" ? keys.chat.model : "gemini-3.5-flash-lite", bytes, type, label);
  throw new Error(MISSING);
}

async function transcribe(keys: CaptionKeys, bytes: Uint8Array, mime: string) {
  const groq = Boolean(keys.groq);
  const url = groq ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions";
  const model = groq ? "whisper-large-v3-turbo" : "whisper-1";
  const ask = async (format: "verbose_json" | "json") => {
    const boundary = `orion${Date.now().toString(36)}`;
    const body = multipart(boundary, model, bytes, mime, format);
    return postBytes(url, body, `multipart/form-data; boundary=${boundary}`, `Bearer ${groq ? keys.groq : keys.openai}`);
  };
  try {
    const payload = await ask("verbose_json");
    return {
      text: spoken(typeof payload.text === "string" ? payload.text : ""),
      language: typeof payload.language === "string" ? payload.language : "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!/response_format|verbose/i.test(message)) throw error;
    const payload = await ask("json");
    return { text: spoken(typeof payload.text === "string" ? payload.text : ""), language: "" };
  }
}

async function translate(keys: CaptionKeys, transcript: string, heard: string, label: string) {
  const chat = keys.chat;
  if (!chat) throw new Error(MISSING);
  const from = heard ? `The transcript is in ${heard}. ` : "";
  try {
    const text = await completeChat(chat, [
      { role: "system", content: `You write on-screen captions. ${from}Translate the transcript into ${label}. Return only the spoken words in ${label}. If it is already in ${label}, return it unchanged. If there is no speech, return an empty reply.` },
      { role: "user", content: transcript },
    ]);
    return clean(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("empty reply")) return "";
    throw error;
  }
}

async function geminiCaption(key: string, model: string, bytes: Uint8Array, mime: string, label: string): Promise<CaptionLine> {
  const ask = label
    ? `Listen to this audio. Detect the spoken language. Reply with JSON only: {"heard":"<language name>","text":"<spoken words translated into ${label}>"}. If there is no speech, use an empty text.`
    : `Listen to this audio. Detect the spoken language. Reply with JSON only: {"heard":"<language name>","text":"<spoken words in that language>"}. If there is no speech, use an empty text.`;
  const payload = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      contents: [{
        role: "user",
        parts: [
          { text: ask },
          { inline_data: { mime_type: mime, data: bytesToBase64(bytes) } },
        ],
      }],
    },
  );
  const parts = payload.candidates?.[0]?.content?.parts;
  const raw = Array.isArray(parts) ? parts.map((part) => part.text || "").join(" ") : "";
  return readGemini(raw);
}

function clipFile(mime: string) {
  if (mime.includes("mp4")) return "clip.m4a";
  if (mime.includes("ogg")) return "clip.ogg";
  if (mime.includes("wav")) return "clip.wav";
  return "clip.webm";
}

function spoken(text: string) {
  const value = text.replace(/\s+/g, " ").trim();
  if (!value || /^(\[[^\]]+\]|\([^)]+\))$/.test(value)) return "";
  return value.slice(0, 800);
}

function clean(text: string) {
  return text.replace(/\s+/g, " ").replace(/^["']|["']$/g, "").trim().slice(0, 240);
}

function readGemini(raw: string): CaptionLine {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1)) as { text?: string; heard?: string };
      return { text: clean(typeof parsed.text === "string" ? parsed.text : ""), heard: heardName(typeof parsed.heard === "string" ? parsed.heard : "") };
    } catch {
      // The model returned a caption line instead of JSON.
    }
  }
  return { text: clean(trimmed), heard: "" };
}

function multipart(boundary: string, model: string, bytes: Uint8Array, mime: string, format: "verbose_json" | "json") {
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n${model}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\n${format}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${clipFile(mime)}"\r\nContent-Type: ${mime}\r\n\r\n`,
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
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string }; text?: string; language?: string };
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
  const payload = text ? JSON.parse(text) as { error?: { message?: string }; text?: string; language?: string; candidates?: { content?: { parts?: { text?: string }[] } }[] } : {};
  if (!status || status >= 400) throw new Error(payload.error?.message || text.slice(0, 180) || "The caption service rejected that clip.");
  return payload;
}
