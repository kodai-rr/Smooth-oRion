import assert from "node:assert/strict";
import test from "node:test";
import {
  activityAutosaveOn,
  activityLogDownload,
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
  noteActivity({ kind: "post", dir: "out", text: "Posted Account alert", detail: "Global Chat" });
  assert.equal(loadActivityLog().length, 1);
  assert.equal(store.has("smooth-orion-activity-log"), false);
  assert.equal(saveActivityLog(), true);
  resetActivityLogForTests();
  assert.equal(loadActivityLog()[0]?.text, "Posted Account alert");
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

test("small observed actions stay in the log and the download includes saved rows", () => {
  store.clear();
  resetActivityLogForTests();
  setActivityAutosave(true);
  noteActivity({ kind: "click", dir: "local", text: "Clicked Dashboard" });
  noteActivity({ kind: "navigation", dir: "local", text: "Opened Dashboard" });
  noteActivity({ kind: "input", dir: "local", text: "Typed in Search", detail: "4 characters" });
  saveActivityLog();
  const file = activityLogDownload();
  assert.equal(file.saved.length, 3);
  assert.equal(file.session.some((item) => item.kind === "click"), true);
  assert.equal(file.saved[2]?.text, "Typed in Search");
});
