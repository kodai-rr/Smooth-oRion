import { cueForZone, type SafetyCue, type SafetyZone } from "./safety-zones";

const SOUND_KEY = "smooth-orion-safety-sound";

let context: AudioContext | null = null;
let muted = false;
let unlocked = false;

function audioContext() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  return context;
}

export function safetySoundOn() {
  if (typeof window === "undefined") return true;
  const stored = window.localStorage.getItem(SOUND_KEY);
  if (stored === "off") return false;
  return true;
}

export function setSafetySoundOn(on: boolean) {
  muted = !on;
  if (typeof window !== "undefined") window.localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  return on;
}

export function unlockSafetyAudio() {
  const ctx = audioContext();
  if (!ctx) return false;
  muted = !safetySoundOn();
  if (ctx.state === "suspended") void ctx.resume();
  unlocked = true;
  return true;
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, gainValue: number, type: OscillatorType = "sine") {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  osc.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function rumble(ctx: AudioContext, start: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(48, start);
  osc.frequency.exponentialRampToValueAtTime(28, start + 0.42);
  filter.type = "lowpass";
  filter.frequency.value = 140;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.08, start + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.46);
  osc.start(start);
  osc.stop(start + 0.5);
}

export function playSafetyCue(cue: SafetyCue) {
  if (typeof window === "undefined" || muted || !safetySoundOn()) return;
  const ctx = audioContext();
  if (!ctx || !unlocked) return;
  const now = ctx.currentTime;
  if (cue === "conflict") {
    tone(ctx, 92, now, 0.22, 0.07, "triangle");
    tone(ctx, 138, now + 0.16, 0.18, 0.045, "sine");
    return;
  }
  if (cue === "seismic") {
    rumble(ctx, now);
    tone(ctx, 523, now + 0.12, 0.2, 0.04, "sine");
    return;
  }
  if (cue === "caution") {
    tone(ctx, 880, now, 0.12, 0.045, "sine");
    tone(ctx, 1320, now + 0.08, 0.16, 0.03, "triangle");
    return;
  }
  tone(ctx, 659, now, 0.14, 0.04, "sine");
  tone(ctx, 784, now + 0.1, 0.18, 0.035, "sine");
}

export function playZoneCue(zone: Pick<SafetyZone, "cause" | "level">) {
  playSafetyCue(cueForZone(zone));
}

function geiger(ctx: AudioContext, start: number) {
  for (let tick = 0; tick < 5; tick += 1) {
    const when = start + tick * 0.055 + (tick % 2) * 0.012;
    tone(ctx, 1680 + tick * 40, when, 0.028, 0.035, "square");
  }
}

export function playNuclearCue(kind: "strategic" | "fallout" | "refuge" | "bunker") {
  if (typeof window === "undefined" || muted || !safetySoundOn()) return;
  const ctx = audioContext();
  if (!ctx || !unlocked) return;
  const now = ctx.currentTime;
  if (kind === "strategic") {
    geiger(ctx, now);
    tone(ctx, 196, now + 0.28, 0.22, 0.04, "triangle");
    return;
  }
  if (kind === "fallout") {
    tone(ctx, 311, now, 0.18, 0.04, "sawtooth");
    tone(ctx, 247, now + 0.12, 0.22, 0.03, "triangle");
    return;
  }
  if (kind === "bunker") {
    tone(ctx, 392, now, 0.16, 0.045, "sine");
    tone(ctx, 523, now + 0.14, 0.18, 0.04, "sine");
    tone(ctx, 659, now + 0.28, 0.22, 0.035, "triangle");
    return;
  }
  tone(ctx, 587, now, 0.16, 0.035, "sine");
  tone(ctx, 740, now + 0.12, 0.2, 0.03, "sine");
}
