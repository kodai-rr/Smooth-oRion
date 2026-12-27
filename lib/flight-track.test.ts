import assert from "node:assert/strict";
import test from "node:test";
import { altitudeBand, appendTrail, headingPoint, routeFromStanding, routeLookupUrl } from "./flight-track.ts";

test("trails keep recent positions and skip repeats", () => {
  const history = new Map();
  appendTrail(history, "flight:1", { lat: 51.5, lon: -0.1 });
  appendTrail(history, "flight:1", { lat: 51.5, lon: -0.1 });
  appendTrail(history, "flight:1", { lat: 51.6, lon: -0.2 });
  assert.equal(history.get("flight:1")?.length, 2);
});

test("heading projection moves north when heading is zero", () => {
  const next = headingPoint(10, 20, 0, 111);
  assert.ok(next.lat > 10.9);
  assert.ok(Math.abs(next.lon - 20) < 0.01);
});

test("altitude bands split low, mid, and high traffic", () => {
  assert.equal(altitudeBand(1200), "low");
  assert.equal(altitudeBand(6000), "mid");
  assert.equal(altitudeBand(11000), "high");
});

test("route lookup uses standing data and does not invent airports", () => {
  assert.equal(routeLookupUrl("baw 117"), "https://vrs-standing-data.adsb.lol/routes/BA/BAW117.json");
  const missing = routeFromStanding(null, "ZZZ1");
  assert.equal(missing.found, false);
  assert.match(missing.label, /not on file/);
  const found = routeFromStanding({
    _airport_codes_iata: "LHR-JFK",
    _airports: [
      { iata: "LHR", name: "Heathrow", lat: 51.47, lon: -0.46 },
      { iata: "JFK", name: "Kennedy", lat: 40.64, lon: -73.78 },
    ],
  }, "BAW117");
  assert.equal(found.found, true);
  assert.equal(found.label, "LHR → JFK");
});
