import assert from "node:assert/strict";
import test from "node:test";
import { allowedCacheName, allowedTempKey, binOverLimit, updateFolderName } from "./app-storage-safe.ts";

test("recycle bin warning starts only above 1 GB", () => {
  assert.equal(binOverLimit(1024 * 1024 * 1024), false);
  assert.equal(binOverLimit(1024 * 1024 * 1024 + 1), true);
});

test("cache and temp cleanup stay on this app", () => {
  assert.equal(allowedCacheName("transformers-cache"), true);
  assert.equal(allowedCacheName("smooth-orion-shell"), true);
  assert.equal(allowedCacheName("other-app-cache"), false);
  assert.equal(allowedTempKey("smooth-orion-peer-samples"), true);
  assert.equal(allowedTempKey("smooth-orion-chat:friends-1"), false);
  assert.equal(updateFolderName("smooth-orion-v2.0.2"), true);
  assert.equal(updateFolderName("smooth-orion-tiles"), false);
  assert.equal(updateFolderName("../etc"), false);
  assert.equal(updateFolderName("smooth-orion-../../tmp"), false);
});
