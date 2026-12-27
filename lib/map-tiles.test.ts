import assert from "node:assert/strict";
import test from "node:test";
import { focusZoom, tileCredit, tileSources } from "./map-tiles.ts";

test("satellite tiles stay on Esri World Imagery with a same-kind proxy fallback", () => {
  const tiles = tileSources("satellite", 4, 3, 6);
  assert.match(tiles.href, /World_Imagery\/MapServer\/tile\/4\/6\/3$/);
  assert.equal(tiles.fallback, tiles.href);
  assert.match(tiles.proxy, /kind=satellite/);
  assert.match(tileCredit("satellite"), /Esri/);
});

test("street styles stay on one Esri street source", () => {
  const tiles = tileSources("radar", 5, 8, 12);
  assert.match(tiles.href, /World_Street_Map\/MapServer\/tile\/5\/12\/8$/);
  assert.equal(tiles.fallback, tiles.href);
  assert.doesNotMatch(tiles.fallback, /openstreetmap/);
});

test("clicking a camera or flight focuses closer than the regional view", () => {
  assert.equal(focusZoom("camera"), 10);
  assert.equal(focusZoom("flight"), 8);
  assert.equal(focusZoom("military"), 8);
  assert.ok(focusZoom("camera") > focusZoom("flight"));
});
