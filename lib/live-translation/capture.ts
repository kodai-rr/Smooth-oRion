// SPDX-License-Identifier: Apache-2.0

const WORKLET = `
class OrionCapture extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const input = inputs[0] && inputs[0][0];
    const output = outputs[0] && outputs[0][0];
    if (input && output) {
      output.set(input);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.port.postMessage(copy);
    }
    return true;
  }
}
registerProcessor("orion-broadcast-capture", OrionCapture);
`;

let context: AudioContext | null = null;
let workletReady: Promise<void> | null = null;
let worklet: AudioWorkletNode | null = null;
let active: HTMLMediaElement | null = null;
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

function audioContext() {
  if (context) return context;
  const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  context = new Ctx();
  return context;
}

async function ensureWorklet(ctx: AudioContext) {
  if (!workletReady) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    workletReady = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
  }
  await workletReady;
  if (!worklet) worklet = new AudioWorkletNode(ctx, "orion-broadcast-capture");
  return worklet;
}

function sourceFor(media: HTMLMediaElement) {
  const ctx = audioContext();
  const existing = sources.get(media);
  if (existing) return existing;
  const created = ctx.createMediaElementSource(media);
  sources.set(media, created);
  return created;
}

function playThrough(media: HTMLMediaElement) {
  const ctx = audioContext();
  const source = sources.get(media);
  if (!source) return;
  source.disconnect();
  source.connect(ctx.destination);
}

export async function listenToBroadcast(media: HTMLMediaElement, onSamples: (samples: Float32Array, rate: number) => void) {
  const ctx = audioContext();
  if (ctx.state === "suspended") await ctx.resume();
  const tap = await ensureWorklet(ctx);
  if (active && active !== media) playThrough(active);
  const source = sourceFor(media);
  source.disconnect();
  tap.disconnect();
  source.connect(tap);
  tap.connect(ctx.destination);
  active = media;
  const handler = (event: MessageEvent<Float32Array>) => {
    if (event.data instanceof Float32Array) onSamples(event.data, ctx.sampleRate);
  };
  tap.port.addEventListener("message", handler);
  tap.port.start();
  return () => {
    tap.port.removeEventListener("message", handler);
  };
}

export function stopBroadcastListen() {
  if (active) playThrough(active);
  try {
    worklet?.disconnect();
  } catch {
    // The tap is already disconnected.
  }
  active = null;
}
