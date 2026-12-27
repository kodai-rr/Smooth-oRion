import assert from "node:assert/strict";
import test from "node:test";
import {
  bearingDeg,
  flightEtaLabel,
  formatEtaBadge,
  haversineKm,
  launchEtaLabel,
  launchTrajectory,
  satelliteEtaLabel,
  shipEtaLabel,
} from "./route-eta.ts";

test("haversine and bearing follow a northbound hop", () => {
  const from = { lat: 10, lon: 20 };
  const to = { lat: 11, lon: 20 };
  assert.ok(haversineKm(from, to) > 110 && haversineKm(from, to) < 112);
  assert.ok(Math.abs(bearingDeg(from, to)) < 1);
});

test("flight ETA badges use live speed and remaining distance", () => {
  const label = flightEtaLabel({
    from: { lat: 51.5, lon: -0.1 },
    to: { lat: 40.64, lon: -73.78 },
    speedMs: 237.6,
  });
  assert.match(label, /^ETA /);
  assert.match(label, /kt$/);
});

test("ship, satellite, and launch badges stay readable", () => {
  assert.match(shipEtaLabel([{ lat: 51.5, lon: 3.5 }, { lat: 49.8, lon: -4.5 }], { lat: 51.5, lon: 3.5 }), /18 kt/);
  assert.equal(formatEtaBadge({ minutes: 14, knots: 462 }), "ETA 14m · 462 kt");
  assert.equal(formatEtaBadge({ minutes: null, knots: 400 }), "");
  assert.equal(formatEtaBadge({ minutes: 15 * 24 * 60, kind: "launch" }), "ETA 15d · launch");
  assert.match(satelliteEtaLabel(92, Date.now() - 10 * 60_000), /pass/);
  assert.match(launchEtaLabel(Date.now() + 42 * 60_000), /launch/);
  assert.equal(launchTrajectory(28.5, -80.6).length, 7);
});
