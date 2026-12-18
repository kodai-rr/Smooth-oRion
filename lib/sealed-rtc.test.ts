import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { pushBounded } from "./ice-queue.ts";

test("an ICE queue drops the oldest candidate instead of growing", () => {
  const queue: number[] = [];
  for (let index = 0; index < 40; index += 1) pushBounded(queue, index, 32);
  assert.equal(queue.length, 32);
  assert.equal(queue[0], 8);
  assert.equal(queue.at(-1), 39);
});

test("local discovery does not call a Smooth Orion API route", () => {
  const source = readFileSync(new URL("./local-peers.ts", import.meta.url), "utf8");
  assert.equal(source.includes("/api/"), false);
});

test("a peer without an ML-KEM key is rejected and the signal socket stays on loopback", () => {
  const sealed = readFileSync(new URL("./sealed-rtc.ts", import.meta.url), "utf8");
  assert.equal(sealed.includes('throw new Error("This peer has no ML-KEM key.")'), true);
  assert.equal(sealed.includes("else this.emitRaw(event)"), false);
  const signal = readFileSync(new URL("./local-signal-server.ts", import.meta.url), "utf8");
  assert.equal(signal.includes('server.listen(PORT, "127.0.0.1")'), true);
  assert.equal(signal.includes("0.0.0.0"), false);
});
