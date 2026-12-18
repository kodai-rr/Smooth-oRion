import assert from "node:assert/strict";
import test from "node:test";
import { rememberSeal } from "./replay.ts";

test("the same sealed blob is accepted once", async () => {
  const token = `replay-${Date.now()}`;
  assert.equal(await rememberSeal(token), true);
  assert.equal(await rememberSeal(token), false);
});
