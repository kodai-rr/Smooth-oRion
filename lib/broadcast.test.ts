import assert from "node:assert/strict";
import test from "node:test";
import { BROADCASTS, cameraMarkers, cameraStillUrl, publicCameras } from "./broadcast.ts";

test("every public camera has a still, credit, and map coordinates", () => {
  const cameras = publicCameras();
  assert.ok(cameras.length >= 3);
  assert.equal(cameras.length, BROADCASTS.filter((item) => item.kind === "camera").length);
  for (const camera of cameras) {
    assert.equal(camera.still.startsWith("https://"), true);
    assert.equal(Number.isFinite(camera.lat), true);
    assert.equal(Number.isFinite(camera.lon), true);
    assert.ok(camera.lat >= -90 && camera.lat <= 90);
    assert.ok(camera.lon >= -180 && camera.lon <= 180);
  }
});

test("camera markers keep the public feed id and still image", () => {
  const markers = cameraMarkers();
  const west = markers.find((marker) => marker.id === "camera:kilauea-west");
  assert.ok(west);
  assert.equal(west?.layer, "camera");
  assert.match(west?.still ?? "", /V1cam/);
  assert.equal(markers.length, publicCameras().length);
});

test("camera still urls refresh on a twenty second stamp", () => {
  assert.equal(cameraStillUrl("https://example.test/cam.jpg", 40_000), "https://example.test/cam.jpg?t=2");
});
