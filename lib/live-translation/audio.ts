// SPDX-License-Identifier: Apache-2.0

export const SAMPLE_RATE = 16_000;

export function resample(input: Float32Array, fromRate: number, toRate = SAMPLE_RATE) {
  if (fromRate === toRate) return input;
  if (fromRate <= 0 || input.length === 0) return new Float32Array(0);
  const length = Math.max(1, Math.round(input.length * toRate / fromRate));
  const output = new Float32Array(length);
  const scale = (input.length - 1) / Math.max(1, length - 1);
  for (let index = 0; index < length; index += 1) {
    const position = index * scale;
    const left = Math.floor(position);
    const right = Math.min(input.length - 1, left + 1);
    const mix = position - left;
    output[index] = input[left] * (1 - mix) + input[right] * mix;
  }
  return output;
}

export function speechRatio(samples: Float32Array, threshold = 0.015) {
  if (samples.length === 0) return 0;
  const frame = Math.max(1, Math.round(SAMPLE_RATE * 0.02));
  let frames = 0;
  let hot = 0;
  for (let start = 0; start < samples.length; start += frame) {
    let energy = 0;
    const end = Math.min(samples.length, start + frame);
    for (let index = start; index < end; index += 1) energy += samples[index] * samples[index];
    frames += 1;
    if (Math.sqrt(energy / (end - start)) >= threshold) hot += 1;
  }
  return frames ? hot / frames : 0;
}

export function hasSpeech(samples: Float32Array) {
  return speechRatio(samples) >= 0.12;
}

export class RollingPcm {
  private parts: Float32Array[] = [];
  private dropped = 0;
  length = 0;

  private readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  push(samples: Float32Array) {
    if (samples.length === 0) return;
    this.parts.push(samples);
    this.length += samples.length;
    while (this.length > this.limit && this.parts.length > 1) {
      const removed = this.parts.shift();
      if (!removed) break;
      this.dropped += removed.length;
      this.length -= removed.length;
    }
  }

  slice(start: number, end: number) {
    const from = Math.max(0, start - this.dropped);
    const to = Math.max(from, Math.min(this.length, end - this.dropped));
    const output = new Float32Array(to - from);
    let cursor = 0;
    let offset = 0;
    for (const part of this.parts) {
      const partEnd = offset + part.length;
      if (partEnd > from && offset < to) {
        const readFrom = Math.max(0, from - offset);
        const readTo = Math.min(part.length, to - offset);
        output.set(part.subarray(readFrom, readTo), cursor);
        cursor += readTo - readFrom;
      }
      offset = partEnd;
    }
    return output;
  }

  get origin() {
    return this.dropped;
  }
}

export function windowId(start: number, end: number) {
  return `${start}-${end}`;
}

export type MediaMark = { index: number; time: number };

export const CAPTION_HOLD = 2.2;
export const CAPTION_LATE = 12;

export function mediaTimeAt(marks: MediaMark[], index: number, fallback: number) {
  if (!marks.length || !Number.isFinite(fallback)) return fallback;
  let previous = marks[0];
  if (index <= previous.index) return previous.time;
  for (const mark of marks) {
    if (mark.index >= index) {
      const span = mark.index - previous.index;
      if (span <= 0) return mark.time;
      const ratio = (index - previous.index) / span;
      return previous.time + (mark.time - previous.time) * ratio;
    }
    previous = mark;
  }
  return previous.time;
}

export function cueDecision(now: number, showAt: number, audioEnd: number): "wait" | "show" | "drop" {
  if (![now, showAt, audioEnd].every((value) => Number.isFinite(value))) return "show";
  if (now + 0.05 < showAt) return "wait";
  if (now > audioEnd + CAPTION_LATE) return "drop";
  return "show";
}
