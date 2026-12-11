// SPDX-License-Identifier: Apache-2.0

import { RollingPcm, hasSpeech, resample, windowId } from "./audio";
import { listenToBroadcast, stopBroadcastListen } from "./capture";
import { WHISPER_MODEL, hearBroadcast, hearEnglish, hearInLanguage } from "./engines";
import { freeStationLine, nllbCode } from "./languages";
import { OrderedTranslations, normalizeSpeech, spokenCaption } from "./text";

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
  progress: number | null;
  transcript: TranslationLine[];
};

const WINDOW = 16_000 * 1.5;
const SHORTEST = 16_000 * 0.6;
const OVERLAP = 4_000;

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
  private working = false;
  private failed = false;
  private blockNote = "";

  constructor(
    private readonly media: HTMLMediaElement,
    private readonly target: () => string,
    private readonly publish: (status: TranslationStatus) => void,
    private readonly blocked: () => "" | "muted" | "wait" = () => "",
    private readonly spoken: () => string = () => "",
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
    this.timer = window.setInterval(() => void this.tick(), 200);
  }

  stop() {
    this.closed = true;
    window.clearInterval(this.timer);
    this.stopListen?.();
    this.stopListen = null;
    stopBroadcastListen();
  }

  private status(note: string, line = "", heard = "", progress: number | null = null): TranslationStatus {
    return { note, line, heard, progress, transcript: this.transcript };
  }

  private async tick() {
    if (this.closed || this.working || this.failed) return;
    const block = this.blocked();
    if (block === "muted") {
      if (this.blockNote !== "muted") {
        this.blockNote = "muted";
        this.publish(this.status("Unmute the stream so subtitles can hear it."));
      }
      return;
    }
    if (block === "wait" || this.media.paused) return;
    this.blockNote = "";
    const end = this.buffer.origin + this.buffer.length;
    if (this.speechFrom === 0) this.speechFrom = end;
    const recent = this.buffer.slice(Math.max(this.buffer.origin, end - 16_000), end);
    const speaking = hasSpeech(recent);
    if (speaking) this.quietSince = 0;
    else if (!this.quietSince) this.quietSince = Date.now();
    const ready = end - this.speechFrom >= WINDOW || (this.quietSince && Date.now() - this.quietSince > 200 && end - this.speechFrom >= SHORTEST);
    if (!ready) return;
    const start = this.speechFrom;
    const samples = this.buffer.slice(start, end);
    this.speechFrom = Math.max(end - OVERLAP, start + 1);
    this.quietSince = 0;
    if (!hasSpeech(samples)) return;
    const id = windowId(start, end);
    if (!this.queue.remember(id)) return;
    const target = this.target();
    this.working = true;
    try {
      await this.finish(id, samples, target);
    } finally {
      this.working = false;
    }
  }

  private report(progress: number | null) {
    if (this.closed || progress == null) return;
    this.publish(this.status("", "", "", progress));
  }

  private async finish(id: string, samples: Float32Array, target: string) {
    try {
      const hint = this.spoken();
      const mode = freeStationLine(target, "");
      const report = (progress: number | null) => this.report(progress);
      let text = "";
      let sourceText = "";
      if (mode === "english") {
        text = await hearEnglish(samples, this.model, report, hint);
        sourceText = text;
      } else if (mode === "translate" && nllbCode(target)) {
        text = await hearInLanguage(samples, this.model, report, hint, nllbCode(target));
        sourceText = text;
      } else {
        const heard = await hearBroadcast(samples, this.model, report, hint);
        text = heard.text;
        sourceText = heard.text;
      }
      text = spokenCaption(text);
      if (!text || normalizeSpeech(text) === this.lastText) {
        this.publish({ note: "", line: "", heard: "", progress: null, transcript: this.transcript });
        return;
      }
      this.lastText = normalizeSpeech(text);
      if (this.closed || this.target() !== target) return;
      const line = { id, at: Date.now(), source: sourceText, text, language: target };
      this.transcript = [...this.transcript.slice(-1), line];
      this.publish({ note: "", line: text, heard: "", progress: null, transcript: this.transcript });
    } catch (error) {
      if (this.closed) return;
      this.failed = true;
      window.clearInterval(this.timer);
      const message = error instanceof Error && error.message ? error.message : "Translation failed. The broadcast is still playing.";
      this.publish(this.status(message));
    }
  }
}
