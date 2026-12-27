import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import test from "node:test";
import { unzipFirst } from "./zip.ts";

function localZip(data: Uint8Array, method: 0 | 8) {
  const filename = new TextEncoder().encode("data.txt");
  const payload = method === 8 ? deflateRawSync(data) : data;
  const result = new Uint8Array(30 + filename.length + payload.length);
  const view = new DataView(result.buffer);

  view.setUint32(0, 0x04034b50, true);
  view.setUint16(8, method, true);
  view.setUint32(18, payload.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, filename.length, true);
  result.set(filename, 30);
  result.set(payload, 30 + filename.length);
  return result;
}

test("reads stored ZIP entries", async () => {
  const content = new TextEncoder().encode("stored feed");
  assert.equal(await unzipFirst(localZip(content, 0)), "stored feed");
});

test("inflates deflated ZIP entries in browser-compatible streams", async () => {
  const content = new TextEncoder().encode("deflated feed");
  assert.equal(await unzipFirst(localZip(content, 8)), "deflated feed");
});

test("rejects truncated ZIP entries", async () => {
  const content = new TextEncoder().encode("truncated feed");
  const zip = localZip(content, 8).subarray(0, 32);
  await assert.rejects(unzipFirst(zip), /Invalid zip/);
});
