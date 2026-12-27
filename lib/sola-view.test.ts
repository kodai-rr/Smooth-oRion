import assert from "node:assert/strict";
import test from "node:test";
import { bodyParam, locationPill, parseSolaQuery, solaSearch } from "./sola-view.ts";

test("sola query defaults to ground when depth is missing", () => {
  assert.deepEqual(parseSolaQuery("view=eye"), { depth: "ground", body: "Earth", cam: "3d" });
});

test("sola query reads system, object, and ground depths", () => {
  assert.deepEqual(parseSolaQuery("view=eye&depth=system"), { depth: "system", body: "Sun", cam: "3d" });
  assert.deepEqual(parseSolaQuery("?view=eye&depth=obj&body=earth&cam=2d"), { depth: "obj", body: "Earth", cam: "2d" });
  assert.deepEqual(parseSolaQuery("view=eye&depth=obj&body=luna"), { depth: "obj", body: "Moon", cam: "3d" });
  assert.deepEqual(parseSolaQuery("view=eye&depth=ground"), { depth: "ground", body: "Earth", cam: "3d" });
});

test("sola search writes bookmarkable depth and body params", () => {
  assert.equal(solaSearch({ depth: "system", body: "Sun", cam: "3d" }), "view=eye&depth=system");
  assert.equal(solaSearch({ depth: "obj", body: "Earth", cam: "2d" }), "view=eye&depth=obj&body=earth&cam=2d");
  assert.equal(solaSearch({ depth: "ground", body: "Earth", cam: "3d" }, "view=eye&depth=obj&body=mars"), "view=eye&depth=ground");
  assert.equal(bodyParam("Moon"), "luna");
});

test("location pills name Sol, Earth, and Luna", () => {
  assert.equal(locationPill("system", "Sun"), "SOL");
  assert.equal(locationPill("obj", "Earth"), "EARTH · SOL 3");
  assert.equal(locationPill("obj", "Moon"), "LUNA · SOL 3A");
  assert.equal(locationPill("ground", "Earth"), "EARTH · GROUND");
});
