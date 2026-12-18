import { env, pipeline } from "@huggingface/transformers";
import { nllbFromWhisper } from "./languages";

const NLLB_MODEL = "Xenova/nllb-200-distilled-600M";

type HearTask = "transcribe" | "translate" | "text";

type HearRequest = {
  id: number;
  task: HearTask;
  samples: Float32Array;
  model: string;
  revision: string;
  language?: string;
  nllb?: string;
};

type Pipe = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text?: string; language?: string } | string>;

const wasm = env.backends.onnx.wasm as { numThreads?: number; proxy?: boolean };
wasm.numThreads = 1;
wasm.proxy = false;
env.allowLocalModels = false;

let pipe: Promise<Pipe> | null = null;
let active = "";
let translator: Promise<(text: string, options: Record<string, unknown>) => Promise<{ translation_text?: string }[] | { translation_text?: string }>> | null = null;
const files = new Map<string, number>();
let busy = false;
const waiting: HearRequest[] = [];

function post(message: Record<string, unknown>) {
  self.postMessage(message);
}

function load(request: HearRequest) {
  const key = `${request.model}@${request.revision}`;
  if (pipe && active === key) return pipe;
  active = key;
  files.clear();
  pipe = pipeline("automatic-speech-recognition", request.model, {
    dtype: "q8",
    revision: request.revision || undefined,
    progress_callback: (event: { status?: string; progress?: number; file?: string }) => {
      if (event.status !== "progress" || !event.file) return;
      files.set(event.file, Math.max(0, Math.min(100, event.progress || 0)));
      const values = [...files.values()];
      const progress = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
      post({ type: "progress", id: request.id, progress });
    },
  }).then((ready) => ready as unknown as Pipe);
  return pipe;
}

async function hear(request: HearRequest) {
  try {
    const ready = await load(request);
    const options: Record<string, unknown> = {
      sampling_rate: 16_000,
      return_timestamps: false,
      task: request.task,
    };
    if (request.language) options.language = request.language;
    const result = await ready(request.samples, options);
    let text = (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
    const language = typeof result === "string" ? "" : String(result.language || "");
    const target = request.nllb || "";
    const source = nllbFromWhisper(language) || nllbFromWhisper(request.language || "");
    if (text && target && source && source !== target) text = await translate(request.id, text, source, target);
    post({ type: "result", id: request.id, text, language });
  } catch (error) {
    pipe = null;
    const message = error instanceof Error && error.message ? error.message : "The speech model did not load.";
    post({ type: "error", id: request.id, message });
  }
}

function loadTranslator(id: number) {
  if (translator) return translator;
  files.clear();
  translator = pipeline("translation", NLLB_MODEL, {
    dtype: "q8",
    progress_callback: (event: { status?: string; progress?: number; file?: string }) => {
      if (event.status !== "progress" || !event.file) return;
      files.set(event.file, Math.max(0, Math.min(100, event.progress || 0)));
      const values = [...files.values()];
      const progress = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
      post({ type: "progress", id, progress });
    },
  }).then((ready) => ready as unknown as (text: string, options: Record<string, unknown>) => Promise<{ translation_text?: string }[] | { translation_text?: string }>);
  return translator;
}

async function translate(id: number, text: string, source: string, target: string) {
  try {
    const ready = await loadTranslator(id);
    const result = await ready(text, { src_lang: source, tgt_lang: target });
    const row = Array.isArray(result) ? result[0] : result;
    return (row?.translation_text || text).replace(/\s+/g, " ").trim();
  } catch (error) {
    translator = null;
    throw error;
  }
}

async function drain() {
  if (busy) return;
  const request = waiting.shift();
  if (!request) return;
  busy = true;
  await hear(request);
  busy = false;
  void drain();
}

self.onmessage = (event: MessageEvent<HearRequest & { text?: string; source?: string; target?: string }>) => {
  const request = event.data;
  if (request && request.task === "text" && typeof request.id === "number" && typeof request.text === "string" && request.source && request.target) {
    void translate(request.id, request.text, request.source, request.target)
      .then((text) => post({ type: "result", id: request.id, text, language: request.target }))
      .catch((error) => {
        const message = error instanceof Error && error.message ? error.message : "Translation failed.";
        post({ type: "error", id: request.id, message });
      });
    return;
  }
  if (!request || typeof request.id !== "number" || !(request.samples instanceof Float32Array)) return;
  waiting.push(request);
  if (waiting.length > 1) waiting.splice(0, waiting.length - 1);
  void drain();
};
