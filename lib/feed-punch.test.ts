import assert from "node:assert/strict";
import test from "node:test";
import { resetFeedPunchSession, sessionFeedPunch } from "./feed-punch.ts";

const store = new Map<string, string>();

Object.defineProperty(globalThis, "window", {
  value: {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    },
  },
  configurable: true,
});

test("feed punch stays on one line for a visit and advances after the app is closed", () => {
  store.clear();
  resetFeedPunchSession();
  assert.equal(sessionFeedPunch("empty", 5), 0);
  assert.equal(sessionFeedPunch("empty", 5), 0);
  resetFeedPunchSession();
  assert.equal(sessionFeedPunch("empty", 5), 1);
  resetFeedPunchSession();
  assert.equal(sessionFeedPunch("empty", 5), 2);
});
