import assert from "node:assert/strict";
import test from "node:test";
import { applyAppearance, isTheme, readAppearance, saveAppearance, saveTheme, themeAccent } from "./appearance.ts";

const store = new Map<string, string>();
const memory = {
  getItem(key: string) {
    return store.has(key) ? store.get(key)! : null;
  },
  setItem(key: string, value: string) {
    store.set(key, String(value));
  },
  removeItem(key: string) {
    store.delete(key);
  },
};

const root = {
  dataset: {} as Record<string, string>,
  style: { colorScheme: "" },
};

Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });
Object.defineProperty(globalThis, "localStorage", { value: memory, configurable: true });
Object.defineProperty(globalThis, "document", { value: { documentElement: root }, configurable: true });
Object.defineProperty(globalThis, "CustomEvent", {
  value: class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  },
  configurable: true,
});
Object.defineProperty(globalThis, "dispatchEvent", { value: () => true, configurable: true });

test("appearance defaults to Orion Dark and keeps a saved theme", () => {
  store.clear();
  assert.equal(readAppearance().theme, "orion");
  saveTheme("matrix");
  assert.equal(readAppearance().theme, "matrix");
  assert.equal(readAppearance().accent, "green");
  assert.equal(themeAccent("cockpit"), "amber");
  assert.equal(isTheme("daylight"), true);
  assert.equal(isTheme("neon"), false);
});

test("applying a theme writes data-theme and a matching colour scheme", () => {
  applyAppearance({ theme: "daylight", accent: "cyan", density: "comfortable", motion: "full" });
  assert.equal(root.dataset.theme, "daylight");
  assert.equal(root.style.colorScheme, "light");
  saveAppearance({ theme: "crimson", accent: "violet", density: "compact", motion: "reduced" });
  assert.equal(root.dataset.theme, "crimson");
  assert.equal(root.dataset.density, "compact");
  assert.equal(root.style.colorScheme, "dark");
  assert.equal(JSON.parse(store.get("smooth-orion-appearance") || "{}").theme, "crimson");
});
