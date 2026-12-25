import assert from "node:assert/strict";
import test from "node:test";
import { attachName, encodeWav, fileCaption, inspectRoomFile, readFileToken, roomBlobType } from "./room-media.ts";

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

test("an attached file keeps a plain name and is not rejected for size", () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  assert.deepEqual(inspectRoomFile(bytes, "file"), { ok: true, mime: "application/octet-stream" });
  assert.equal(attachName("../notes/report (final).pdf"), "report final.pdf");
  assert.equal(roomBlobType("clip.webm", "application/octet-stream"), "video/webm");
  assert.equal(roomBlobType("clip.mp4", "application/octet-stream"), "video/mp4");
  assert.equal(roomBlobType("photo.jpg", "image/jpeg"), "image/jpeg");
  assert.equal(inspectRoomFile(new Uint8Array(2_000_001), "file").ok, true);
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(inspectRoomFile(png, "photo"), { ok: true, mime: "image/png" });
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00]);
  assert.deepEqual(inspectRoomFile(gif, "photo"), { ok: true, mime: "image/gif" });
  assert.deepEqual(inspectRoomFile(gif, "file"), { ok: true, mime: "image/gif" });
  assert.deepEqual(readFileToken("A caption file:0123456789abcdef:photo"), { id: "0123456789abcdef", kind: "photo", hash: "" });
  assert.equal(fileCaption("A caption file:0123456789abcdef:photo"), "A caption");
  assert.equal(fileCaption("file:0123456789abcdef:file"), "");
});
