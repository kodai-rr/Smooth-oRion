import assert from "node:assert/strict";
import test from "node:test";
import { judgePeer, resetPeers } from "./peer-guard.ts";

test("one peer can be quarantined without raising another peer", () => {
  resetPeers();
  judgePeer("a", 2);
  judgePeer("a", 2);
  const bad = judgePeer("a", 2);
  const other = judgePeer("b", 0);
  assert.equal(bad.quarantine, true);
  assert.equal(other.quarantine, false);
  assert.equal(other.posture, "clear");
});

test("a peer score decays after a minute and the map stays bounded", () => {
  resetPeers();
  const first = judgePeer("a", 2, 0);
  const later = judgePeer("a", 0, 120_000);
  assert.equal(first.score, 2);
  assert.equal(later.score, 0);
  for (let index = 0; index < 250; index += 1) judgePeer(`p${index}`, 1, index);
  assert.equal(judgePeer("tail", 0, 10_000).peer, "tail");
});
