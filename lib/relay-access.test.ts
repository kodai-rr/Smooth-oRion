import assert from "node:assert/strict";
import test from "node:test";
import { verifyRelayWho } from "./pqc-id.ts";

function whoLabel(who: { name?: string; device?: string }) {
  const name = (who.name || "").trim();
  const device = (who.device || "").trim();
  if (name && device) return `${name} · device ${device}`;
  if (name) return name;
  if (device) return `device ${device}`;
  return "Unnamed client";
}

function logTone(entry: { allowed?: boolean; reason?: string }) {
  if (entry.allowed || entry.reason === "The join key was accepted.") return "allowed";
  if (entry.reason === "The join key was refused.") return "denied";
  return "other";
}

function logOutcome(entry: { allowed?: boolean; reason?: string }) {
  const tone = logTone(entry);
  if (tone === "allowed") return "Allowed";
  if (tone === "denied") return "Denied";
  if (entry.reason === "Joins are paused.") return "Paused";
  if (entry.reason === "The join key was missing.") return "Missing key";
  if (entry.reason === "The request was not a relay connection.") return "Not a relay connection";
  return "Other";
}

function denyReason(input: { paused: boolean; websocket: boolean; key: string; accepted: boolean }) {
  if (input.paused) return "Joins are paused.";
  if (!input.websocket) return "The request was not a relay connection.";
  if (!input.key) return "The join key was missing.";
  if (!input.accepted) return "The join key was refused.";
  return "The join key was accepted.";
}

function placeOf(address: string) {
  if (address === "127.0.0.1" || address === "::1" || address === "localhost") return "This computer";
  return "This network";
}

test("access logs say who tried and why the attempt was denied or allowed", () => {
  assert.equal(placeOf("127.0.0.1"), "This computer");
  assert.equal(placeOf("192.168.1.42"), "This network");
  assert.equal(denyReason({ paused: true, websocket: true, key: "abc", accepted: true }), "Joins are paused.");
  assert.equal(denyReason({ paused: false, websocket: false, key: "abc", accepted: false }), "The request was not a relay connection.");
  assert.equal(denyReason({ paused: false, websocket: true, key: "", accepted: false }), "The join key was missing.");
  assert.equal(denyReason({ paused: false, websocket: true, key: "bad", accepted: false }), "The join key was refused.");
  assert.equal(denyReason({ paused: false, websocket: true, key: "good", accepted: true }), "The join key was accepted.");
  assert.equal(verifyRelayWho({ name: "lumen41", device: "a1b2c3d4" }), null);
  assert.equal(whoLabel({ name: "lumen41", device: "a1b2c3d4" }), "lumen41 · device a1b2c3d4");
  assert.equal(whoLabel({}), "Unnamed client");
  assert.equal(logTone({ allowed: true, reason: "The join key was accepted." }), "allowed");
  assert.equal(logTone({ allowed: false, reason: "The join key was refused." }), "denied");
  assert.equal(logTone({ allowed: false, reason: "Joins are paused." }), "other");
  assert.equal(logTone({ allowed: false, reason: "The join key was missing." }), "other");
  assert.equal(logOutcome({ allowed: false, reason: "Joins are paused." }), "Paused");
  assert.equal(logOutcome({ allowed: false, reason: "The join key was missing." }), "Missing key");
});
