import assert from "node:assert/strict";
import test from "node:test";
import { screenIsActive, visibleRatio } from "./visible-play.ts";

test("a preview counts as on screen only when enough of it is in the viewport", () => {
  const view = { width: 1000, height: 800 };
  assert.equal(visibleRatio({ top: 100, bottom: 300, left: 0, right: 400, width: 400, height: 200 }, view), 1);
  assert.equal(visibleRatio({ top: 700, bottom: 900, left: 0, right: 400, width: 400, height: 200 }, view), 0.5);
  assert.equal(visibleRatio({ top: 820, bottom: 1020, left: 0, right: 400, width: 400, height: 200 }, view), 0);
  assert.equal(visibleRatio({ top: -200, bottom: 0, left: 0, right: 400, width: 400, height: 200 }, view), 0);
});

test("a hidden document is not an active screen", () => {
  assert.equal(screenIsActive({ visibilityState: "visible" }), true);
  assert.equal(screenIsActive({ visibilityState: "hidden" }), false);
});
