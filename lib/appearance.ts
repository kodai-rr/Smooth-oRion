export type Accent = "cyan" | "amber" | "green" | "violet";
export type Density = "comfortable" | "compact";
export type Motion = "full" | "subtle" | "reduced";

export type Appearance = {
  accent: Accent;
  density: Density;
  motion: Motion;
};

export const APPEARANCE_KEY = "smooth-orion-appearance";
export const APPEARANCE_EVENT = "orion-appearance";

const DEFAULTS: Appearance = { accent: "cyan", density: "comfortable", motion: "full" };

export function readAppearance(): Appearance {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(APPEARANCE_KEY) || "null") as Partial<Appearance> | null;
    return {
      accent: parsed?.accent === "amber" || parsed?.accent === "green" || parsed?.accent === "violet" ? parsed.accent : "cyan",
      density: parsed?.density === "compact" ? "compact" : "comfortable",
      motion: parsed?.motion === "subtle" || parsed?.motion === "reduced" ? parsed.motion : "full",
    };
  } catch {
    return DEFAULTS;
  }
}

export function applyAppearance(next: Appearance) {
  if (typeof document === "undefined") return next;
  const root = document.documentElement;
  root.dataset.accent = next.accent;
  root.dataset.density = next.density;
  root.dataset.motion = next.motion;
  return next;
}

export function saveAppearance(next: Appearance) {
  if (typeof window === "undefined") return next;
  window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  applyAppearance(next);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: next }));
  return next;
}
