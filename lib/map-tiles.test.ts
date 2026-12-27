import assert from "node:assert/strict";
import test from "node:test";
import { focusZoom, mapLibreStyle, mergeSolaStyle, tileCredit, tileSources, tileUrlTemplate } from "./map-tiles.ts";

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

test("MapLibre styles keep one Esri proxy source and fade tiles in", () => {
  const tactical = mapLibreStyle("tactical");
  const satellite = mapLibreStyle("satellite");
  assert.equal(tactical.sources.basemap.tiles[0], tileUrlTemplate("tactical"));
  assert.match(tactical.sources.basemap.tiles[0], /kind=street/);
  assert.match(satellite.sources.basemap.tiles[0], /kind=satellite/);
  const satellitePaint = satellite.layers[1].paint as { "raster-fade-duration": number; "raster-saturation": number };
  assert.equal(satellitePaint["raster-fade-duration"], 0);
  assert.equal(satellitePaint["raster-saturation"], 0);
});

test("merged vector styles keep one map and toggle satellite without a reload", () => {
  const dark = {
    version: 8,
    sprite: "https://example.test/sprite",
    glyphs: "https://example.test/fonts/{fontstack}/{range}.pbf",
    sources: { protomaps: { type: "vector", tiles: ["https://example.test/{z}/{x}/{y}.mvt"] } },
    layers: [
      { id: "background", type: "background" },
      { id: "water", type: "fill", source: "protomaps" },
    ],
  };
  const light = {
    version: 8,
    sources: { protomaps: { type: "vector", tiles: ["https://example.test/{z}/{x}/{y}.mvt"] } },
    layers: [
      { id: "background", type: "background" },
      { id: "water", type: "fill", source: "protomaps" },
    ],
  };
  const tactical = mergeSolaStyle(dark, light, "tactical");
  const satellite = mergeSolaStyle(dark, light, "satellite");
  const minimal = mergeSolaStyle(dark, light, "minimal");
  const visibility = (style: ReturnType<typeof mergeSolaStyle>, id: string) => (style.layers.find((layer) => layer.id === id) as { layout: { visibility: string } }).layout.visibility;
  assert.equal(visibility(tactical, "water"), "visible");
  assert.equal(visibility(tactical, "satellite"), "none");
  assert.equal(visibility(satellite, "satellite"), "visible");
  assert.equal(visibility(satellite, "water"), "none");
  assert.equal(visibility(minimal, "min-water"), "visible");
  assert.equal(visibility(minimal, "water"), "none");
  assert.match(tileCredit("tactical"), /CARTO/);
});

test("clicking a camera or flight focuses closer than the regional view", () => {
  assert.equal(focusZoom("camera"), 10);
  assert.equal(focusZoom("flight"), 8);
  assert.equal(focusZoom("military"), 8);
  assert.ok(focusZoom("camera") > focusZoom("flight"));
});
