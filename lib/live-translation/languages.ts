// SPDX-License-Identifier: Apache-2.0

export const TRANSLATE_LANGS = [
  ["en", "English", "eng_Latn"],
  ["sw", "Swahili", "swh_Latn"],
  ["fil", "Filipino", "tgl_Latn"],
] as const;

export type TranslateLang = (typeof TRANSLATE_LANGS)[number][0];

const WHISPER_NAMES: Record<string, string> = {
  en: "english",
  sw: "swahili",
  tl: "tagalog",
  fil: "tagalog",
};

export function isTranslateLang(value: string): value is TranslateLang {
  return TRANSLATE_LANGS.some(([id]) => id === value);
}

export function translateLabel(value: string) {
  return TRANSLATE_LANGS.find(([id]) => id === value)?.[1] || "English";
}

export function nllbCode(value: string) {
  return TRANSLATE_LANGS.find(([id]) => id === value)?.[2] || "";
}

export function whisperLanguage(code: string) {
  const key = code.trim().toLowerCase();
  return WHISPER_NAMES[key] || "";
}

export function sameTarget(source: string, target: TranslateLang) {
  const heard = source.trim().toLowerCase();
  if (!heard) return false;
  if (target === "en") return heard === "en" || heard === "english";
  if (target === "sw") return heard === "sw" || heard === "swahili";
  return heard === "tl" || heard === "fil" || heard === "tagalog";
}

const SPOKEN: Record<string, readonly string[]> = {
  ar: ["ar", "arabic"],
  bn: ["bn", "bengali"],
  zh: ["zh", "chinese"],
  nl: ["nl", "dutch"],
  en: ["en", "english"],
  fil: ["fil", "tl", "filipino", "tagalog"],
  fr: ["fr", "french"],
  de: ["de", "german"],
  el: ["el", "greek"],
  he: ["he", "iw", "hebrew"],
  hi: ["hi", "hindi"],
  id: ["id", "indonesian"],
  it: ["it", "italian"],
  ja: ["ja", "japanese"],
  ko: ["ko", "korean"],
  ms: ["ms", "malay"],
  fa: ["fa", "persian", "farsi"],
  pl: ["pl", "polish"],
  pt: ["pt", "portuguese"],
  ro: ["ro", "romanian"],
  ru: ["ru", "russian"],
  es: ["es", "spanish"],
  sw: ["sw", "swahili"],
  ta: ["ta", "tamil"],
  th: ["th", "thai"],
  tr: ["tr", "turkish"],
  uk: ["uk", "ukrainian"],
  ur: ["ur", "urdu"],
  vi: ["vi", "vietnamese"],
};

export function speaksLanguage(heard: string, target: string) {
  if (!target || target === "orig") return true;
  const names = SPOKEN[target];
  if (!names) return false;
  return names.includes(heard.trim().toLowerCase());
}

/** Station lines stay on the on-device speech model. English uses its translate task. Other languages are not sent to a paid translator. */
export function freeStationLine(target: string, heard: string): "keep" | "english" {
  const choice = target.trim().toLowerCase();
  if (!choice || choice === "orig" || speaksLanguage(heard, choice)) return "keep";
  if (choice === "en") return "english";
  return "keep";
}
