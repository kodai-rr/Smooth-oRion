import { isTranslateLang, type TranslateLang } from "./live-translation/languages";

export const LANG_KEY = "smooth-orion-lang";
export const LANG_EVENT = "orion-main-lang";

export function loadMainLang(): TranslateLang | "" {
  if (typeof window === "undefined") return "";
  try {
    const value = window.localStorage.getItem(LANG_KEY) || "";
    return isTranslateLang(value) ? value : "";
  } catch {
    return "";
  }
}

export function saveMainLang(value: string) {
  if (!isTranslateLang(value)) return;
  window.localStorage.setItem(LANG_KEY, value);
  window.dispatchEvent(new Event(LANG_EVENT));
}

export function guessMainLang(): TranslateLang {
  if (typeof navigator === "undefined") return "en";
  const raw = (navigator.language || "en").trim().toLowerCase();
  if (raw.startsWith("fil") || raw.startsWith("tl")) return "fil";
  const short = raw.slice(0, 2);
  return isTranslateLang(short) ? short : "en";
}

export function preferredLang(): TranslateLang {
  return loadMainLang() || guessMainLang();
}
