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
