// SPDX-License-Identifier: Apache-2.0

import { RollingPcm, hasSpeech, resample, windowId } from "./audio";
import { listenToBroadcast, stopBroadcastListen } from "./capture";
import { WHISPER_MODEL, hearBroadcast, hearEnglish, translateText } from "./engines";
import { sameTarget, type TranslateLang } from "./languages";
import { OrderedTranslations, normalizeSpeech } from "./text";

export type TranslationLine = {
  id: string;
  at: number;
  source: string;
  text: string;
  language: string;
};

export type TranslationStatus = {
  note: string;
  line: string;
  heard: string;
  transcript: TranslationLine[];
};

const WINDOW = 16_000 * 6;
const OVERLAP = 16_000;

export class LiveTranslationController {
  private buffer = new RollingPcm(16_000 * 30);
  private stopListen: (() => void) | null = null;
  private timer = 0;
  private closed = false;
  private speechFrom = 0;
  private quietSince = 0;
  private lastText = "";
  private queue = new OrderedTranslations();
  private transcript: TranslationLine[] = [];
  private model = WHISPER_MODEL;

  constructor(
    private readonly media: HTMLMediaElement,
    private readonly target: () => TranslateLang,
    private readonly publish: (status: TranslationStatus) => void,
  ) {}

  async start() {
    this.publish(this.status("Preparing translation. The broadcast keeps playing."));
    try {
      this.stopListen = await listenToBroadcast(this.media, (samples, rate) => {
        if (this.closed) return;
        this.buffer.push(resample(samples, rate));
      });
    } catch {
      this.publish(this.status("This stream cannot be translated from its audio. Playback was left on."));
      return;
    }
    this.timer = window.setInterval(() => void this.tick(), 700);
  }

  stop() {
    this.closed = true;
    window.clearInterval(this.timer);
    this.stopListen?.();
    this.stopListen = null;
    stopBroadcastListen();
  }

  private status(note: string, line = "", heard = ""): TranslationStatus {
    return { note, line, heard, transcript: this.transcript };
  }

  private async tick() {
    if (this.closed || this.media.paused) return;
    const end = this.buffer.origin + this.buffer.length;
    if (this.speechFrom === 0) this.speechFrom = end;
    const recent = this.buffer.slice(Math.max(this.buffer.origin, end - 16_000), end);
    const speaking = hasSpeech(recent);
    if (speaking) this.quietSince = 0;
    else if (!this.quietSince) this.quietSince = Date.now();
    const ready = end - this.speechFrom >= WINDOW || (this.quietSince && Date.now() - this.quietSince > 700 && end - this.speechFrom > 16_000);
    if (!ready) return;
    const start = this.speechFrom;
    const samples = this.buffer.slice(start, end);
    this.speechFrom = Math.max(end - OVERLAP, start + 1);
    this.quietSince = 0;
    if (!hasSpeech(samples)) return;
    const id = windowId(start, end);
    if (!this.queue.remember(id)) return;
    const target = this.target();
    void this.queue.enqueue(() => this.finish(id, samples, target));
  }

  private async finish(id: string, samples: Float32Array, target: TranslateLang) {
    try {
      const heard = await hearBroadcast(samples, this.model, (note) => this.publish(this.status(note)));
      const sourceText = heard.text;
      if (!sourceText || normalizeSpeech(sourceText) === this.lastText) return;
      this.lastText = normalizeSpeech(sourceText);
      let text = sourceText;
      if (!sameTarget(heard.language, target)) {
        const key = `${heard.language}|${target}|${normalizeSpeech(sourceText)}`;
        const saved = this.queue.cached(key);
        if (saved) text = saved;
        else if (target === "en") {
          text = await hearEnglish(samples, this.model, (note) => this.publish(this.status(note)));
        } else {
          const english = heard.language === "en" || heard.language === "english" ? sourceText : await hearEnglish(samples, this.model, (note) => this.publish(this.status(note)));
          text = await translateText(english || sourceText, target, heard.language);
        }
        if (text) this.queue.store(key, text);
      }
      if (!text || this.closed || this.target() !== target) return;
      const line = { id, at: Date.now(), source: sourceText, text, language: target };
      this.transcript = [...this.transcript, line].slice(-40);
      this.publish({ note: "", line: text, heard: sourceText, transcript: this.transcript });
    } catch (error) {
      if (this.closed) return;
      const message = error instanceof Error && error.message ? error.message : "Translation failed. The broadcast is still playing.";
      this.publish(this.status(message));
    }
  }
}
