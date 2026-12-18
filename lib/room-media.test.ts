import assert from "node:assert/strict";
import test from "node:test";
import { attachName, encodeWav, inspectRoomFile, roomBlobType } from "./room-media.ts";

test("a camera photo is a jpeg and the old share kinds are rejected", () => {
  const photo = new Uint8Array(32);
  photo[0] = 0xff;
  photo[1] = 0xd8;
  photo[2] = 0xff;
  photo[30] = 0xff;
  photo[31] = 0xd9;
  assert.deepEqual(inspectRoomFile(photo, "photo"), { ok: true, mime: "image/jpeg" });
  for (const kind of ["picture", "sticker", "gif", "video"]) {
    assert.equal(inspectRoomFile(photo, kind).ok, false);
  }
});

test("a microphone clip is a wav and a short clip is rejected", () => {
  const samples = new Float32Array(16000);
  for (let index = 0; index < samples.length; index += 1) samples[index] = Math.sin(index / 12) * 0.4;
  const voice = encodeWav(samples, 16000);
  assert.deepEqual(inspectRoomFile(voice, "voice"), { ok: true, mime: "audio/wav" });
  assert.equal(inspectRoomFile(encodeWav(samples.subarray(0, 100), 16000), "voice").ok, false);
  assert.equal(inspectRoomFile(voice, "gif").ok, false);
});

test("an attached file keeps a plain name and a size limit", () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  assert.deepEqual(inspectRoomFile(bytes, "file"), { ok: true, mime: "application/octet-stream" });
  assert.equal(attachName("../notes/report (final).pdf"), "report final.pdf");
  assert.equal(roomBlobType("clip.webm", "application/octet-stream"), "video/webm");
  assert.equal(roomBlobType("clip.mp4", "application/octet-stream"), "video/mp4");
  assert.equal(roomBlobType("photo.jpg", "image/jpeg"), "image/jpeg");
  assert.equal(inspectRoomFile(new Uint8Array(2_000_001), "file").ok, false);
});
