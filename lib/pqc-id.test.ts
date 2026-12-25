import assert from "node:assert/strict";
import test from "node:test";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { b64url, deviceIdFromKem, frameBody, noteBody, relayBody, toHex, verifyFrameSig, verifyNoteSig, verifyRelayWho } from "./pqc-id.ts";

function keys() {
  const kem = ml_kem768.keygen();
  const dsa = ml_dsa65.keygen();
  return { kem: toHex(kem.publicKey), dsa: b64url(dsa.publicKey), secret: dsa.secretKey };
}

test("a device id comes from the ML-KEM public key", () => {
  const row = keys();
  const device = deviceIdFromKem(row.kem);
  assert.equal(device.length, 8);
  assert.equal(deviceIdFromKem(row.kem), device);
  assert.equal(deviceIdFromKem("00"), "");
});

test("relay identity is accepted only with a matching ML-DSA signature", () => {
  const row = keys();
  const device = deviceIdFromKem(row.kem);
  const name = "lumen41";
  const sig = b64url(ml_dsa65.sign(relayBody({ name, device, kem: row.kem, dsa: row.dsa }), row.secret));
  assert.deepEqual(verifyRelayWho({ name, device, kem: row.kem, dsa: row.dsa, sig }), { name, device, kem: row.kem, dsa: row.dsa, sig });
  assert.equal(verifyRelayWho({ name, device, kem: row.kem, dsa: row.dsa, sig: "nope" }), null);
  assert.equal(verifyRelayWho({ name: "other", device, kem: row.kem, dsa: row.dsa, sig }), null);
  assert.equal(verifyRelayWho({ name, device: "ffffffff", kem: row.kem, dsa: row.dsa, sig }), null);
});

test("network frames and room notes need the device ML-DSA signature", () => {
  const row = keys();
  const device = deviceIdFromKem(row.kem);
  const iv = "abc";
  const data = "def";
  const frameSig = b64url(ml_dsa65.sign(frameBody(iv, data, row.kem, row.dsa), row.secret));
  assert.equal(verifyFrameSig({ iv, data, kem: row.kem, dsa: row.dsa, sig: frameSig }), true);
  assert.equal(verifyFrameSig({ iv, data, kem: row.kem, dsa: row.dsa, sig: "nope" }), false);
  const note = { kind: "chat", name: "lumen41", text: "hello", at: 1, device, kem: row.kem, dsa: row.dsa };
  const sig = b64url(ml_dsa65.sign(noteBody(note), row.secret));
  assert.equal(verifyNoteSig({ ...note, sig }), device);
  assert.equal(verifyNoteSig({ ...note, text: "changed", sig }), "");
  const sparse = { ...note, show: undefined, photo: undefined };
  const sparseSig = b64url(ml_dsa65.sign(noteBody(sparse), row.secret));
  assert.equal(verifyNoteSig({ ...note, sig: sparseSig }), device);
});
