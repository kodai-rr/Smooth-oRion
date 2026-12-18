// SPDX-License-Identifier: Apache-2.0

import { CAPTION_HOLD, RollingPcm, cueDecision, hasSpeech, mediaTimeAt, resample, windowId, type MediaMark } from "./audio";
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
  caption?: "clear";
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
  private marks: MediaMark[] = [];
  private lastStamp = 0;
  private playhead: number | null = null;
  private cue: { text: string; showAt: number; audioEnd: number } | null = null;
  private cueTimer = 0;
  private showing = "";
  private visibleUntil = 0;
  private readonly onSeeked = () => {
    const to = this.media.currentTime;
    const from = this.playhead;
    if (from == null || !Number.isFinite(to)) return;
    if (this.jumped(from, to)) this.dropCue();
  };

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
      this.media.addEventListener("seeked", this.onSeeked);
      this.stopListen = await listenToBroadcast(this.media, (samples, rate) => {
        if (this.closed) return;
        this.buffer.push(resample(samples, rate));
        this.stamp();
      });
    } catch {
      this.publish(this.status("This stream cannot be translated from its audio. Playback was left on."));
      return;
    }
    if (this.closed) return;
    this.publish(this.status(""));
    this.timer = window.setInterval(() => void this.tick(), 200);
  }

  stop() {
    this.closed = true;
    window.clearInterval(this.timer);
    window.clearTimeout(this.cueTimer);
    this.media.removeEventListener("seeked", this.onSeeked);
    this.stopListen?.();
    this.stopListen = null;
    stopBroadcastListen();
  }

  private stamp() {
    const now = performance.now();
    if (now - this.lastStamp < 100) return;
    this.lastStamp = now;
    const time = this.media.currentTime;
    if (!Number.isFinite(time)) return;
    this.marks.push({ index: this.buffer.origin + this.buffer.length, time });
    const origin = this.buffer.origin;
    while (this.marks.length > 2 && this.marks[1].index < origin) this.marks.shift();
  }

  private dropCue() {
    this.marks = [];
    this.playhead = null;
    this.cue = null;
    this.visibleUntil = 0;
    window.clearTimeout(this.cueTimer);
    if (!this.showing) return;
    this.showing = "";
    this.publish({ note: "", line: "", heard: "", progress: null, caption: "clear", transcript: this.transcript });
  }

  private jumped(from: number, to: number) {
    return to < from - 2 || to > from + 10;
  }

  private followCue() {
    if (this.closed) return;
    window.clearTimeout(this.cueTimer);
    const now = this.media.currentTime;
    if (this.playhead != null && Number.isFinite(now) && this.jumped(this.playhead, now)) {
      this.dropCue();
      return;
    }
    if (Number.isFinite(now)) this.playhead = now;
    const cue = this.cue;
    if (!cue) {
      if (this.showing && (!Number.isFinite(now) || now >= this.visibleUntil)) {
        this.showing = "";
        this.publish({ note: "", line: "", heard: "", progress: null, caption: "clear", transcript: this.transcript });
      }
      return;
    }
    const action = cueDecision(now, cue.showAt, cue.audioEnd);
    if (action === "wait") {
      const delay = Number.isFinite(now) ? Math.min(400, Math.max(40, (cue.showAt - now) * 1000)) : 400;
      this.cueTimer = window.setTimeout(() => this.followCue(), delay);
      return;
    }
    if (action === "drop") {
      this.cue = null;
      if (this.showing && (!Number.isFinite(now) || now >= this.visibleUntil)) {
        this.showing = "";
        this.publish({ note: "", line: "", heard: "", progress: null, caption: "clear", transcript: this.transcript });
      }
      return;
    }
    if (this.showing !== cue.text) {
      const shownAt = Number.isFinite(now) ? now : cue.showAt;
      this.showing = cue.text;
      this.visibleUntil = Math.max(cue.audioEnd + 0.4, shownAt + CAPTION_HOLD);
      this.publish({ note: "", line: cue.text, heard: "", progress: null, transcript: this.transcript });
    }
    if (Number.isFinite(now) && now >= this.visibleUntil) {
      this.cue = null;
      this.showing = "";
      this.publish({ note: "", line: "", heard: "", progress: null, caption: "clear", transcript: this.transcript });
      return;
    }
    const delay = Number.isFinite(now) ? Math.min(400, Math.max(40, (this.visibleUntil - now) * 1000)) : 400;
    this.cueTimer = window.setTimeout(() => this.followCue(), delay);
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
    if (block === "wait" || this.media.paused) {
      if (this.blockNote !== "wait") {
        this.blockNote = "wait";
        this.publish(this.status(""));
      }
      return;
    }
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
    const showAt = mediaTimeAt(this.marks, start, this.media.currentTime);
    const audioEnd = mediaTimeAt(this.marks, end, this.media.currentTime);
    this.speechFrom = Math.max(end - OVERLAP, start + 1);
    this.quietSince = 0;
    if (!hasSpeech(samples)) return;
    const id = windowId(start, end);
    if (!this.queue.remember(id)) return;
    const target = this.target();
    this.working = true;
    try {
      await this.finish(id, samples, target, showAt, audioEnd);
    } finally {
      this.working = false;
    }
  }

  private report(progress: number | null) {
    if (this.closed || progress == null) return;
    this.publish(this.status("", "", "", progress));
  }

  private async finish(id: string, samples: Float32Array, target: string, showAt: number, audioEnd: number) {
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
      this.cue = { text, showAt, audioEnd: Math.max(audioEnd, showAt) };
      this.followCue();
    } catch (error) {
      if (this.closed) return;
      this.failed = true;
      window.clearInterval(this.timer);
      const message = error instanceof Error && error.message ? error.message : "Translation failed. The broadcast is still playing.";
      this.publish(this.status(message));
    }
  }
}
