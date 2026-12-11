// SPDX-License-Identifier: Apache-2.0

import { whisperLanguage, type TranslateLang } from "./languages";

export const WHISPER_MODEL = "Xenova/whisper-base";
export const WHISPER_REVISION = "64da57285918e20e";

export type Heard = {
  text: string;
  language: string;
};

type Pipe = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text?: string; language?: string } | string>;

let loading: Promise<Pipe> | null = null;
let activeModel = "";

async function recognizer(model: string, onProgress: (note: string) => void) {
  if (loading && activeModel === model) return loading;
  activeModel = model;
  loading = (async () => {
    const quota = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    const free = quota && quota.quota && quota.usage != null ? quota.quota - quota.usage : Number.POSITIVE_INFINITY;
    if (free < 250_000_000) throw new Error("This device does not have enough free storage for the speech model.");
    const transformers = await import("@huggingface/transformers");
    transformers.env.allowLocalModels = false;
    transformers.env.backends.onnx.wasm.numThreads = 1;
    onProgress("Downloading the speech model. The broadcast keeps playing.");
    const pipe = await transformers.pipeline("automatic-speech-recognition", model, {
      dtype: "q8",
      revision: model === WHISPER_MODEL ? WHISPER_REVISION : undefined,
      progress_callback: (event: { status?: string; progress?: number; file?: string }) => {
        if (event.status === "progress" && event.file) onProgress(`Speech model ${Math.round(event.progress || 0)}%`);
        if (event.status === "done") onProgress("Checking the speech model.");
      },
    });
    return pipe as unknown as Pipe;
  })();
  try {
    return await loading;
  } catch (error) {
    loading = null;
    throw error;
  }
}

export async function hearBroadcast(samples: Float32Array, model: string, onProgress: (note: string) => void): Promise<Heard> {
  const pipe = await recognizer(model, onProgress);
  const result = await pipe(samples, { sampling_rate: 16_000, return_timestamps: false, task: "transcribe" });
  const text = (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
  const language = typeof result === "string" ? "" : String(result.language || "");
  return { text, language };
}

export async function hearEnglish(samples: Float32Array, model: string, onProgress: (note: string) => void) {
  const pipe = await recognizer(model, onProgress);
  const result = await pipe(samples, { sampling_rate: 16_000, return_timestamps: false, task: "translate", language: "english" });
  return (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
}

export async function translateText(text: string, target: TranslateLang, source: string) {
  const name = target === "sw" ? "Swahili" : "Filipino";
  const heard = whisperLanguage(source) || source || "the original language";
  const response = await fetch("/api/grok", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "translate",
      text: text.slice(0, 800),
      target: name,
      source: heard,
    }),
  });
  const body = await response.json().catch(() => ({})) as { text?: string; error?: string };
  if (!response.ok) throw new Error(body.error || "The translation did not finish.");
  return (body.text || "").replace(/\s+/g, " ").trim();
}
