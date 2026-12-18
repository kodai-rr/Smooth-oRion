// SPDX-License-Identifier: Apache-2.0

export const TRANSLATE_LANGS = [
  ["ar", "Arabic", "arb_Arab"],
  ["bn", "Bengali", "ben_Beng"],
  ["zh", "Chinese", "zho_Hans"],
  ["nl", "Dutch", "nld_Latn"],
  ["en", "English", "eng_Latn"],
  ["fil", "Filipino", "tgl_Latn"],
  ["fr", "French", "fra_Latn"],
  ["de", "German", "deu_Latn"],
  ["el", "Greek", "ell_Grek"],
  ["he", "Hebrew", "heb_Hebr"],
  ["hi", "Hindi", "hin_Deva"],
  ["id", "Indonesian", "ind_Latn"],
  ["it", "Italian", "ita_Latn"],
  ["ja", "Japanese", "jpn_Jpan"],
  ["ko", "Korean", "kor_Hang"],
  ["ms", "Malay", "zsm_Latn"],
  ["fa", "Persian", "pes_Arab"],
  ["pl", "Polish", "pol_Latn"],
  ["pt", "Portuguese", "por_Latn"],
  ["ro", "Romanian", "ron_Latn"],
  ["ru", "Russian", "rus_Cyrl"],
  ["es", "Spanish", "spa_Latn"],
  ["sw", "Swahili", "swh_Latn"],
  ["ta", "Tamil", "tam_Taml"],
  ["th", "Thai", "tha_Thai"],
  ["tr", "Turkish", "tur_Latn"],
  ["uk", "Ukrainian", "ukr_Cyrl"],
  ["ur", "Urdu", "urd_Arab"],
  ["vi", "Vietnamese", "vie_Latn"],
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

const WHISPER_TO_NLLB: Record<string, string> = {
  english: "eng_Latn",
  japanese: "jpn_Jpan",
  korean: "kor_Hang",
  chinese: "zho_Hans",
  arabic: "arb_Arab",
  bengali: "ben_Beng",
  dutch: "nld_Latn",
  french: "fra_Latn",
  german: "deu_Latn",
  greek: "ell_Grek",
  hebrew: "heb_Hebr",
  hindi: "hin_Deva",
  indonesian: "ind_Latn",
  italian: "ita_Latn",
  malay: "zsm_Latn",
  persian: "pes_Arab",
  polish: "pol_Latn",
  portuguese: "por_Latn",
  romanian: "ron_Latn",
  russian: "rus_Cyrl",
  spanish: "spa_Latn",
  swahili: "swh_Latn",
  tamil: "tam_Taml",
  thai: "tha_Thai",
  turkish: "tur_Latn",
  ukrainian: "ukr_Cyrl",
  urdu: "urd_Arab",
  vietnamese: "vie_Latn",
  tagalog: "tgl_Latn",
  filipino: "tgl_Latn",
};

export function nllbFromWhisper(name: string) {
  return WHISPER_TO_NLLB[name.trim().toLowerCase()] || "";
}

export function stationSpeech(label: string) {
  const text = label.toLowerCase();
  if (/anime|animax|aniplus|anione/.test(text)) return "japanese";
  if (/k-drama|kdrama|korean drama/.test(text)) return "korean";
  return "";
}

/** English uses the speech model's translate task. Other subtitle languages use the on-device NLLB model. Original speech is kept. */
export function freeStationLine(target: string, heard: string): "keep" | "english" | "translate" {
  const choice = target.trim().toLowerCase();
  if (!choice || choice === "orig" || speaksLanguage(heard, choice)) return "keep";
  if (choice === "en") return "english";
  if (nllbCode(choice)) return "translate";
  return "keep";
}
