export type Accent = "cyan" | "amber" | "green" | "violet";
export type Density = "comfortable" | "compact";
export type Motion = "full" | "subtle" | "reduced";
export type Theme = "orion" | "matrix" | "cockpit" | "daylight" | "crimson";

export type Appearance = {
  theme: Theme;
  accent: Accent;
  density: Density;
  motion: Motion;
};

export const APPEARANCE_KEY = "smooth-orion-appearance";
export const APPEARANCE_EVENT = "orion-appearance";

export const THEMES: { id: Theme; label: string; detail: string; swatch: [string, string, string] }[] = [
  { id: "orion", label: "Orion Dark", detail: "Cosmic midnight indigo and electric cyan", swatch: ["#07091a", "#38bdf8", "#eef4ff"] },
  { id: "matrix", label: "Matrix", detail: "Obsidian black and phosphor green", swatch: ["#050806", "#3eff9a", "#d8ffe8"] },
  { id: "cockpit", label: "Cockpit Amber", detail: "Avionics amber on charcoal", swatch: ["#16120c", "#ffc46b", "#fff4dc"] },
  { id: "daylight", label: "Daylight Slate", detail: "Calm high-contrast light surfaces", swatch: ["#e8eef3", "#0b6f86", "#12202b"] },
  { id: "crimson", label: "Tactical Crimson", detail: "Graphite with restrained coral", swatch: ["#141416", "#ff6b6b", "#f6ecec"] },
];

const DEFAULTS: Appearance = { theme: "orion", accent: "cyan", density: "comfortable", motion: "full" };

export function isTheme(value: unknown): value is Theme {
  return value === "orion" || value === "matrix" || value === "cockpit" || value === "daylight" || value === "crimson";
}

export function themeAccent(theme: Theme): Accent {
  if (theme === "matrix") return "green";
  if (theme === "cockpit") return "amber";
  if (theme === "crimson") return "violet";
  return "cyan";
}

export function readAppearance(): Appearance {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(APPEARANCE_KEY) || "null") as Partial<Appearance> | null;
    const theme = isTheme(parsed?.theme) ? parsed.theme : "orion";
    return {
      theme,
      accent: parsed?.accent === "amber" || parsed?.accent === "green" || parsed?.accent === "violet" || parsed?.accent === "cyan"
        ? parsed.accent
        : themeAccent(theme),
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
  root.dataset.theme = next.theme;
  root.dataset.accent = next.accent;
  root.dataset.density = next.density;
  root.dataset.motion = next.motion;
  root.style.colorScheme = next.theme === "daylight" ? "light" : "dark";
  return next;
}

export function saveAppearance(next: Appearance) {
  if (typeof window === "undefined") return next;
  window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  applyAppearance(next);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: next }));
  return next;
}

export function saveTheme(theme: Theme) {
  const current = readAppearance();
  return saveAppearance({ ...current, theme, accent: themeAccent(theme) });
}
