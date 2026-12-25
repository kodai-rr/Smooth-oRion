import assert from "node:assert/strict";
import test from "node:test";
import { natLabel, peerLinkCopy, qualityLabel, qualityRank, rttCopy } from "./net-measure.ts";

test("quality uses the measured round trip", () => {
  assert.equal(qualityRank(18, 2), "excellent");
  assert.equal(qualityRank(72, 1), "good");
  assert.equal(qualityRank(140, 1), "fair");
  assert.equal(qualityRank(260, 1), "poor");
  assert.equal(qualityLabel(18, 2), "Excellent · 18 ms");
  assert.equal(qualityLabel(72, 1), "Good · 72 ms");
  assert.equal(qualityLabel(140, 1), "Fair · 140 ms");
  assert.equal(qualityLabel(260, 1), "Poor · 260 ms");
  assert.equal(qualityLabel(null, 2), "Measuring…");
  assert.equal(qualityLabel(null, 0), "No peer link");
  assert.equal(qualityRank(null, 0), "none");
});

test("peer link and RTT stay clear when nobody is connected", () => {
  assert.equal(peerLinkCopy(0, null), "No peer connected");
  assert.equal(rttCopy(0, null), "No peer connected");
  assert.equal(peerLinkCopy(0, null, true), "Waiting for your friend");
  assert.equal(rttCopy(0, null, true), "Waiting for your friend");
  assert.equal(peerLinkCopy(1, null), "Measuring…");
  assert.equal(rttCopy(1, null), "Measuring…");
  assert.equal(peerLinkCopy(1, 18.4), "Stable · 18 ms");
  assert.equal(rttCopy(1, 18.4), "18 ms");
  assert.equal(peerLinkCopy(1, 520), "Slow · 520 ms");
});

test("NAT follows the ICE candidate types that were gathered", () => {
  assert.equal(natLabel(["host"]), "Direct");
  assert.equal(natLabel(["host", "srflx"]), "Mapped");
  assert.equal(natLabel(["relay", "srflx"]), "Relay");
  assert.equal(natLabel([]), "");
});
