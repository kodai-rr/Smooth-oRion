import { env, pipeline } from "@huggingface/transformers";

type HearTask = "transcribe" | "translate";

type HearRequest = {
  id: number;
  task: HearTask;
  samples: Float32Array;
  model: string;
  revision: string;
};

type Pipe = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text?: string; language?: string } | string>;

const wasm = env.backends.onnx.wasm as { numThreads?: number; proxy?: boolean };
wasm.numThreads = 1;
wasm.proxy = false;
env.allowLocalModels = false;

let pipe: Promise<Pipe> | null = null;
let active = "";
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
    if (request.task === "translate") options.language = "english";
    const result = await ready(request.samples, options);
    const text = (typeof result === "string" ? result : result.text || "").replace(/\s+/g, " ").trim();
    const language = typeof result === "string" ? "" : String(result.language || "");
    post({ type: "result", id: request.id, text, language });
  } catch (error) {
    pipe = null;
    const message = error instanceof Error && error.message ? error.message : "The speech model did not load.";
    post({ type: "error", id: request.id, message });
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

self.onmessage = (event: MessageEvent<HearRequest>) => {
  const request = event.data;
  if (!request || typeof request.id !== "number" || !(request.samples instanceof Float32Array)) return;
  waiting.push(request);
  if (waiting.length > 1) waiting.splice(0, waiting.length - 1);
  void drain();
};
