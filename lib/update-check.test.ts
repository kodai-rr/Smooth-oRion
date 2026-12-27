import assert from "node:assert/strict";
import test from "node:test";
import {
  UPDATE_CHECK_TTL_MS,
  cachedUpdateStatus,
  markAutoUpdateCheck,
  resetUpdateCheckForTests,
  shouldSkipAutoUpdateCheck,
} from "./update-check.ts";

test("release checks reuse a fresh cache and share one in-flight request", async () => {
  resetUpdateCheckForTests();
  let calls = 0;
  const load = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { current: "3.0.0", calls };
  };
  const [first, second] = await Promise.all([
    cachedUpdateStatus(load, false, 1_000),
    cachedUpdateStatus(load, false, 1_000),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.calls, 1);
  assert.equal(second.calls, 1);
  const cached = await cachedUpdateStatus(load, false, 1_000 + UPDATE_CHECK_TTL_MS - 1);
  assert.equal(calls, 1);
  assert.equal(cached.calls, 1);
  const forced = await cachedUpdateStatus(load, true, 1_000 + 5);
  assert.equal(calls, 2);
  assert.equal(forced.calls, 2);
  const expired = await cachedUpdateStatus(load, false, Date.now() + UPDATE_CHECK_TTL_MS + 1);
  assert.equal(calls, 3);
  assert.equal(expired.calls, 3);
});

test("automatic release checks stay skipped for an hour in this session", () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem(key: string) {
        return store.has(key) ? store.get(key)! : null;
      },
      setItem(key: string, value: string) {
        store.set(key, String(value));
      },
    },
  });
  const started = Date.parse("2026-12-27T01:00:00Z");
  markAutoUpdateCheck(started);
  assert.equal(shouldSkipAutoUpdateCheck(started + 60_000), true);
  assert.equal(shouldSkipAutoUpdateCheck(started + UPDATE_CHECK_TTL_MS), false);
});
