import { preferredLang } from "./app-lang";
import { guessSourceLang } from "./guess-lang";
import { isTranslateLang, type TranslateLang } from "./live-translation/languages";

export { guessSourceLang };

export const TRANSLATE_KEY = "smooth-orion-dm-translate";
export const TRANSLATE_EVENT = "orion-dm-translate";

export type DmTranslatePrefs = {
  auto: boolean;
  from: TranslateLang;
  to: TranslateLang;
};

export function defaultTranslatePrefs(): DmTranslatePrefs {
  const to = preferredLang();
  return { auto: true, from: to === "en" ? "fil" : "en", to };
}

export function loadTranslatePrefs(): DmTranslatePrefs {
  const fallback = defaultTranslatePrefs();
  if (typeof window === "undefined") return fallback;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TRANSLATE_KEY) || "null") as Partial<DmTranslatePrefs> | null;
    if (!parsed || typeof parsed !== "object") return fallback;
    return {
      auto: parsed.auto !== false,
      from: typeof parsed.from === "string" && isTranslateLang(parsed.from) ? parsed.from : fallback.from,
      to: typeof parsed.to === "string" && isTranslateLang(parsed.to) ? parsed.to : fallback.to,
    };
  } catch {
    return fallback;
  }
}

export function saveTranslatePrefs(prefs: { auto: boolean; from: string; to: string }) {
  const next: DmTranslatePrefs = {
    auto: prefs.auto !== false,
    from: isTranslateLang(prefs.from) ? prefs.from : defaultTranslatePrefs().from,
    to: isTranslateLang(prefs.to) ? prefs.to : defaultTranslatePrefs().to,
  };
  window.localStorage.setItem(TRANSLATE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(TRANSLATE_EVENT));
  return next;
}
