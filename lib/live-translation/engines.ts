// SPDX-License-Identifier: Apache-2.0

export const WHISPER_MODEL = "Xenova/whisper-base";
export const WHISPER_REVISION = "64da57285918e20e";

export type Heard = {
  text: string;
  language: string;
};

type LoadProgress = (progress: number | null) => void;
type HearTask = "transcribe" | "translate";

type Reply = {
  type: "progress" | "result" | "error";
  id: number;
  progress?: number;
  text?: string;
  language?: string;
  message?: string;
};

type Pending = {
  resolve: (value: Heard) => void;
  reject: (error: Error) => void;
  onProgress: LoadProgress;
};

let worker: Worker | null = null;
let broken = false;
let nextId = 0;
const pending = new Map<number, Pending>();

function failAll(message: string) {
  broken = true;
  worker?.terminate();
  worker = null;
  for (const job of pending.values()) job.reject(new Error(message));
  pending.clear();
}

function speechWorker() {
  if (broken) throw new Error("The speech model did not load.");
  if (worker) return worker;
  const thread = new Worker(new URL("speech-worker.js", window.location.href), { type: "module" });
  thread.onmessage = (event: MessageEvent<Reply>) => {
    const reply = event.data;
    const job = pending.get(reply?.id);
    if (!job) return;
    if (reply.type === "progress") {
      job.onProgress(typeof reply.progress === "number" ? reply.progress : 0);
      return;
    }
    pending.delete(reply.id);
    job.onProgress(null);
    if (reply.type === "result") {
      job.resolve({
        text: (reply.text || "").replace(/\s+/g, " ").trim(),
        language: reply.language || "",
      });
      return;
    }
    job.reject(new Error(reply.message || "The speech model did not load."));
  };
  thread.onerror = () => failAll("The speech model did not load.");
  worker = thread;
  return thread;
}

function ask(samples: Float32Array, task: HearTask, model: string, onProgress: LoadProgress, language = "", nllb = "") {
  const quota = navigator.storage?.estimate ? navigator.storage.estimate() : null;
  const thread = speechWorker();
  const id = ++nextId;
  const copy = new Float32Array(samples);
  return new Promise<Heard>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    void Promise.resolve(quota).then((estimate) => {
      const free = estimate && estimate.quota && estimate.usage != null ? estimate.quota - estimate.usage : Number.POSITIVE_INFINITY;
      const need = nllb ? 800_000_000 : 250_000_000;
      if (free < need) {
        pending.delete(id);
        reject(new Error(nllb ? "This device does not have enough free storage for that subtitle language." : "This device does not have enough free storage for the speech model."));
        return;
      }
      thread.postMessage({ id, task, samples: copy, model, revision: model === WHISPER_MODEL ? WHISPER_REVISION : "", language, nllb }, [copy.buffer]);
    }).catch((error) => {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error("The speech model did not load."));
    });
  });
}

export async function hearBroadcast(samples: Float32Array, model: string, onProgress: LoadProgress, language = ""): Promise<Heard> {
  return ask(samples, "transcribe", model, onProgress, language);
}

export async function hearEnglish(samples: Float32Array, model: string, onProgress: LoadProgress, language = "") {
  const heard = await ask(samples, "translate", model, onProgress, language);
  return heard.text;
}

export async function hearInLanguage(samples: Float32Array, model: string, onProgress: LoadProgress, language: string, nllb: string) {
  const heard = await ask(samples, "transcribe", model, onProgress, language, nllb);
  return heard.text;
}

export function translateRoomText(text: string, source: string, target: string, onProgress: LoadProgress) {
  const thread = speechWorker();
  const id = ++nextId;
  return new Promise<string>((resolve, reject) => {
    pending.set(id, {
      resolve: (heard) => resolve(heard.text),
      reject,
      onProgress,
    });
    thread.postMessage({ id, task: "text", text: text.slice(0, 500), source, target, samples: new Float32Array() });
  });
}
