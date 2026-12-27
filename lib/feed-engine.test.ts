import assert from "node:assert/strict";
import test from "node:test";
import { createFeedEngine } from "./feed-engine.ts";

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("SWR cache hits return the fresh value without reloading", async () => {
  let loads = 0;
  const engine = createFeedEngine();
  const spec = {
    id: "news",
    ttlMs: 1_000,
    staleMs: 4_000,
    timeoutMs: 200,
    fallback: "baseline",
    load: async () => {
      loads += 1;
      return `live-${loads}`;
    },
  };
  const first = await engine.load(spec);
  const second = await engine.load(spec);
  assert.equal(first.value, "live-1");
  assert.equal(second.value, "live-1");
  assert.equal(second.meta.freshness, "fresh");
  assert.equal(loads, 1);
});

test("stale-while-revalidate returns the cached value immediately", async () => {
  let now = 1_000;
  let loads = 0;
  const engine = createFeedEngine(() => now);
  const spec = {
    id: "quakes",
    ttlMs: 50,
    staleMs: 500,
    timeoutMs: 200,
    fallback: [] as string[],
    load: async () => {
      loads += 1;
      if (loads === 1) return ["first"];
      await wait(30);
      return ["second"];
    },
  };
  assert.deepEqual((await engine.load(spec)).value, ["first"]);
  now = 1_080;
  const stale = await engine.load(spec);
  assert.deepEqual(stale.value, ["first"]);
  assert.equal(stale.meta.freshness, "stale");
  await wait(50);
  const refreshed = await engine.load(spec);
  assert.deepEqual(refreshed.value, ["second"]);
  assert.equal(loads, 2);
});

test("in-flight requests to the same feed are coalesced", async () => {
  let loads = 0;
  const engine = createFeedEngine();
  const spec = {
    id: "flights",
    ttlMs: 10,
    timeoutMs: 400,
    fallback: "empty",
    load: async () => {
      loads += 1;
      await wait(40);
      return "picture";
    },
  };
  const [left, right] = await Promise.all([engine.load(spec), engine.load(spec)]);
  assert.equal(left.value, "picture");
  assert.equal(right.value, "picture");
  assert.equal(loads, 1);
});

test("timeouts fall back to the built-in baseline", async () => {
  const engine = createFeedEngine();
  const result = await engine.load({
    id: "storms",
    ttlMs: 20,
    timeoutMs: 20,
    fallback: ["baseline-storm"],
    load: (signal) => new Promise<string[]>((_, reject) => {
      signal.addEventListener("abort", () => reject(new Error("timeout")));
    }),
  });
  assert.deepEqual(result.value, ["baseline-storm"]);
  assert.equal(result.meta.freshness, "fallback");
  assert.equal(result.meta.lastError, "timeout");
});

test("circuit breaker opens after repeated failures and recovers", async () => {
  let now = 5_000;
  let loads = 0;
  let fail = true;
  const engine = createFeedEngine(() => now);
  const spec = {
    id: "gdelt",
    ttlMs: 10,
    staleMs: 10,
    timeoutMs: 80,
    failLimit: 2,
    openMs: 40,
    fallback: "baseline",
    load: async () => {
      loads += 1;
      if (fail) throw new Error("upstream");
      return "live";
    },
  };
  assert.equal((await engine.load(spec)).value, "baseline");
  now += 30;
  assert.equal((await engine.load(spec)).value, "baseline");
  assert.equal(engine.status().find((feed) => feed.id === "gdelt")?.circuit, "open");
  now += 10;
  const blocked = await engine.load(spec);
  assert.equal(blocked.value, "baseline");
  assert.equal(blocked.meta.circuit, "open");
  assert.equal(loads, 2);
  fail = false;
  now += 50;
  const recovered = await engine.load(spec);
  assert.equal(recovered.value, "live");
  assert.equal(recovered.meta.circuit, "closed");
  assert.equal(loads, 3);
});
