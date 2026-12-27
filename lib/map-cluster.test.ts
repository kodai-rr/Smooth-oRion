import assert from "node:assert/strict";
import test from "node:test";
import { clusterPins } from "./map-cluster.ts";

test("nearby aircraft cluster and nearby cameras cluster at low zoom", () => {
  const items = [
    { id: "flight:1", lat: 40, lon: -70, layer: "flight" },
    { id: "flight:2", lat: 40.1, lon: -70.1, layer: "flight" },
    { id: "camera:kilauea-west", lat: 19.4, lon: -155.3, layer: "camera" },
    { id: "camera:kilauea-panorama", lat: 19.41, lon: -155.29, layer: "camera" },
  ];
  const pins = clusterPins(items, (item) => ({ x: item.lon * 10, y: item.lat * 10 }), { zoom: 4, radius: 20 });
  const flights = pins.filter((pin) => pin.layer === "flight");
  const cameras = pins.filter((pin) => pin.layer === "camera");
  assert.equal(flights.length, 1);
  assert.equal(flights[0].count, 2);
  assert.equal(cameras.length, 1);
  assert.equal(cameras[0].count, 2);
});

test("cameras split into separate pins when zoomed in", () => {
  const items = [
    { id: "camera:kilauea-west", lat: 19.4, lon: -155.3, layer: "camera" },
    { id: "camera:kilauea-panorama", lat: 19.41, lon: -155.29, layer: "camera" },
  ];
  const pins = clusterPins(items, (item) => ({ x: item.lon * 40, y: item.lat * 40 }), { zoom: 9, radius: 20 });
  assert.equal(pins.length, 2);
});

test("a selected aircraft stays unclustered", () => {
  const items = [
    { id: "flight:1", lat: 40, lon: -70, layer: "flight" },
    { id: "flight:2", lat: 40.05, lon: -70.02, layer: "flight" },
  ];
  const pins = clusterPins(items, (item) => ({ x: item.lon * 10, y: item.lat * 10 }), { zoom: 4, radius: 20, selectedId: "flight:1" });
  assert.equal(pins.some((pin) => pin.id === "flight:1" && pin.count === 1), true);
});
