import assert from "node:assert/strict";
import test from "node:test";
import { groundMaxPitch, groundMinZoom, groundProjection, groundSky } from "./sola-ground.ts";

test("ground 3D uses globe projection, pitch, and a lower zoom floor", () => {
  assert.equal(groundProjection("3d"), "globe");
  assert.equal(groundMaxPitch("3d"), 56);
  assert.ok(groundMinZoom("3d") < groundMinZoom("2d"));
  assert.equal((groundSky("3d") as { "sky-color": string })["sky-color"], "#020814");
});

test("ground 2D stays on flat mercator with no pitch", () => {
  assert.equal(groundProjection("2d"), "mercator");
  assert.equal(groundMaxPitch("2d"), 0);
  assert.equal(groundMinZoom("2d"), 2);
  assert.equal(groundSky("2d")["atmosphere-blend"], 0);
});
