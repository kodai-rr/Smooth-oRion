import assert from "node:assert/strict";
import test from "node:test";
import {
  activityAutosaveOn,
  activityLogDownload,
  isDiagnosticEntry,
  isFrameworkNoise,
  loadActivityLog,
  noteActivity,
  resetActivityLogForTests,
  saveActivityLog,
  setActivityAutosave,
} from "./activity-log.ts";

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

Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });
Object.defineProperty(globalThis, "localStorage", { value: memory, configurable: true });

test("the activity log keeps real events and autosaves them on request", () => {
  store.clear();
  resetActivityLogForTests();
  setActivityAutosave(true);
  noteActivity({ kind: "session", dir: "local", text: "App opened", detail: "This device started Smooth Orion" });
  assert.equal(loadActivityLog().length, 1);
  assert.equal(store.has("smooth-orion-activity-log"), false);
  assert.equal(saveActivityLog(), true);
  resetActivityLogForTests();
  assert.equal(loadActivityLog()[0]?.text, "App opened");
});

test("turning autosave off keeps the choice and skips the close save", () => {
  store.clear();
  resetActivityLogForTests();
  setActivityAutosave(true);
  noteActivity({ kind: "connection", dir: "local", text: "Global Chat connected" });
  saveActivityLog();
  setActivityAutosave(false);
  resetActivityLogForTests();
  assert.equal(activityAutosaveOn(), false);
  noteActivity({ kind: "message", dir: "in", text: "Message from lumen49" });
  assert.equal(saveActivityLog(), false);
  resetActivityLogForTests();
  const saved = loadActivityLog();
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.text, "Global Chat connected");
});

test("click, typing, and navigation noise stay out of the activity log", () => {
  store.clear();
  resetActivityLogForTests();
  setActivityAutosave(true);
  noteActivity({ kind: "click", dir: "local", text: "Clicked Dashboard" });
  noteActivity({ kind: "navigation", dir: "local", text: "Opened Dashboard" });
  noteActivity({ kind: "input", dir: "local", text: "Typed in Search", detail: "4 characters" });
  noteActivity({ kind: "session", dir: "local", text: "App opened", detail: "This device started Smooth Orion" });
  saveActivityLog();
  const file = activityLogDownload();
  assert.equal(loadActivityLog().some((item) => item.kind === "click" || item.text.startsWith("Clicked ")), false);
  assert.equal(file.saved.length, 1);
  assert.equal(file.saved[0]?.text, "App opened");
  assert.equal(isDiagnosticEntry({ kind: "click", text: "Clicked Check now" }), false);
  assert.equal(isDiagnosticEntry({ kind: "network", text: "GET localhost/api/news", status: 200 }), true);
});

test("network rows keep host, status, and duration without a secret", () => {
  store.clear();
  resetActivityLogForTests();
  noteActivity({
    kind: "network",
    dir: "out",
    text: "GET feeds.bbci.co.uk/news/world/rss.xml",
    detail: "200 · 84 ms",
    host: "feeds.bbci.co.uk",
    ip: "151.101.0.81",
    method: "GET",
    route: "/news/world/rss.xml",
    status: 200,
    ms: 84,
    category: "http",
    summary: "GET /news/world/rss.xml returned 200",
  });
  const row = loadActivityLog()[0];
  assert.equal(row?.host, "feeds.bbci.co.uk");
  assert.equal(row?.ip, "151.101.0.81");
  assert.equal(row?.status, 200);
  assert.equal(row?.ms, 84);
  assert.equal(JSON.stringify(row).includes("Bearer"), false);
});

test("framework static and RSC fetches stay out of the activity log", () => {
  assert.equal(isFrameworkNoise("/_next/static/webpack abc", "GET localhost/_next/static/webpack"), true);
  assert.equal(isFrameworkNoise("/?_rsc=miJR7yIJ5Lpl", "GET localhost/?_rsc=miJR7yIJ5Lpl"), true);
  assert.equal(isFrameworkNoise("/api/update", "GET localhost/api/update"), false);
  assert.equal(isFrameworkNoise("/api/news", "GET localhost/api/news"), false);
});
