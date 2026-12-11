// SPDX-License-Identifier: Apache-2.0

export const WHISPER_MODEL = "Xenova/whisper-base";
export const WHISPER_REVISION = "64da57285918e20e";

export type Heard = {
  text: string;
  language: string;
};

type Pipe = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text?: string; language?: string } | string>;
type LoadProgress = (progress: number | null) => void;

let loading: Promise<Pipe> | null = null;
let activeModel = "";
let failedModel = "";

async function recognizer(model: string, onProgress: LoadProgress) {
  if (failedModel === model) throw new Error("The speech model did not load.");
  if (loading && activeModel === model) return loading;
  activeModel = model;
  loading = (async () => {
    const quota = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    const free = quota && quota.quota && quota.usage != null ? quota.quota - quota.usage : Number.POSITIVE_INFINITY;
    if (free < 250_000_000) throw new Error("This device does not have enough free storage for the speech model.");
    const transformers = await import("@huggingface/transformers");
    transformers.env.allowLocalModels = false;
    const wasm = transformers.env.backends.onnx.wasm as { numThreads?: number; proxy?: boolean };
    wasm.numThreads = 1;
    wasm.proxy = true;
    const files = new Map<string, number>();
    onProgress(0);
    const pipe = await transformers.pipeline("automatic-speech-recognition", model, {
      dtype: "q8",
      revision: model === WHISPER_MODEL ? WHISPER_REVISION : undefined,
      progress_callback: (event: { status?: string; progress?: number; file?: string }) => {
        if (event.status !== "progress" || !event.file) return;
        files.set(event.file, Math.max(0, Math.min(100, event.progress || 0)));
        const values = [...files.values()];
        onProgress(Math.round(values.reduce((sum, value) => sum + value, 0) / values.length));
      },
    });
    onProgress(null);
    return pipe as unknown as Pipe;
  })();
  try {
    return await loading;
  } catch (error) {
    loading = null;
    failedModel = model;
    throw error;
  }
}

export async function hearBroadcast(samples: Float32Array, model: string, onProgress: LoadProgress): Promise<Heard> {
  const pipe = await recognizer(model, onProgress);
  const result = await pipe(samples, { sampling_rate: 16_000, return_timestamps: false, task: "transcribe" });
  const text = (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
  const language = typeof result === "string" ? "" : String(result.language || "");
  return { text, language };
}

export async function hearEnglish(samples: Float32Array, model: string, onProgress: LoadProgress) {
  const pipe = await recognizer(model, onProgress);
  const result = await pipe(samples, { sampling_rate: 16_000, return_timestamps: false, task: "translate", language: "english" });
  return (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
}
