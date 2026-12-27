import assert from "node:assert/strict";
import test from "node:test";
import {
  alertExpired,
  alertFromZone,
  animationForCause,
  baselineZones,
  causeLabel,
  classifyGdelt,
  classifyQuake,
  classifyStorm,
  classifyVolcano,
  cueForZone,
  dangerColor,
  mergeSafetyZones,
  nextLiveAlert,
  shouldShowAlert,
  zoneAt,
  zoneById,
  zonesToGeoJSON,
} from "./safety-zones.ts";

test("danger colours match the Ground safety palette", () => {
  assert.equal(dangerColor("safe"), "#22c55e");
  assert.equal(dangerColor("caution"), "#f59e0b");
  assert.equal(dangerColor("danger"), "#ef4444");
});

test("quake, storm, volcano, and GDELT signals classify into danger levels", () => {
  assert.equal(classifyQuake(6.2), "danger");
  assert.equal(classifyQuake(5.1), "caution");
  assert.equal(classifyQuake(3.2), "safe");
  assert.equal(classifyStorm("Hurricane", 80), "danger");
  assert.equal(classifyStorm("Tropical Storm", 45), "caution");
  assert.equal(classifyVolcano("WATCH", "ORANGE"), "danger");
  assert.equal(classifyVolcano("ADVISORY", "YELLOW"), "caution");
  assert.deepEqual(classifyGdelt("19", "4", -10), { level: "danger", cause: "armed-conflict" });
  assert.deepEqual(classifyGdelt("14", "3", -2), { level: "caution", cause: "civil-unrest" });
  assert.equal(classifyGdelt("01", "1", 0), null);
});

test("cause labels, animations, and sound cues stay aligned", () => {
  assert.equal(causeLabel("armed-conflict"), "Armed Conflict");
  assert.equal(causeLabel("safe-baseline"), "Safe Baseline");
  assert.equal(animationForCause("armed-conflict", "danger"), "radar");
  assert.equal(animationForCause("seismic", "caution"), "seismic");
  assert.equal(animationForCause("volcanic", "danger"), "seismic");
  assert.equal(animationForCause("severe-storm", "danger"), "vortex");
  assert.equal(animationForCause("civil-unrest", "caution"), "halo");
  assert.equal(animationForCause("safe-baseline", "safe"), "none");
  assert.equal(cueForZone({ cause: "armed-conflict", level: "danger" }), "conflict");
  assert.equal(cueForZone({ cause: "seismic", level: "caution" }), "seismic");
  assert.equal(cueForZone({ cause: "severe-storm", level: "caution" }), "caution");
  assert.equal(cueForZone({ cause: "safe-baseline", level: "safe" }), "safe");
});

test("the built-in baseline always includes green, amber, and red zones", () => {
  const zones = baselineZones();
  assert.ok(zones.some((zone) => zone.level === "safe"));
  assert.ok(zones.some((zone) => zone.level === "caution"));
  assert.ok(zones.some((zone) => zone.level === "danger"));
  assert.ok(zones.every((zone) => zone.source.includes("baseline")));
  const ukraine = zoneById(zones, "base-ukraine");
  assert.equal(ukraine?.cause, "armed-conflict");
  assert.equal(zoneAt(zones, 48.8, 31.4)?.id, "base-ukraine");
  assert.ok(zones.every((zone) => zone.ring.length >= 48));
  assert.ok(zones.every((zone) => {
    const unique = new Set(zone.ring.map(([lon, lat]) => `${lon.toFixed(3)},${lat.toFixed(3)}`));
    return unique.size >= 24;
  }));
});

test("safety GeoJSON draws layered organic auras instead of four-corner boxes", () => {
  const picture = zonesToGeoJSON(baselineZones());
  assert.equal(picture.features.length, baselineZones().length * 2);
  assert.ok(picture.features.every((feature) => feature.geometry.coordinates[0].length >= 48));
  assert.ok(picture.features.some((feature) => feature.properties.band === "aura"));
  assert.ok(picture.features.some((feature) => feature.properties.band === "core"));
  const ukraine = picture.features.find((feature) => feature.properties.id === "base-ukraine" && feature.properties.band === "aura");
  const ring = ukraine?.geometry.coordinates[0] ?? [];
  const lons = ring.map(([lon]) => lon);
  const lats = ring.map(([, lat]) => lat);
  const width = Math.max(...lons) - Math.min(...lons);
  const height = Math.max(...lats) - Math.min(...lats);
  const corners = ring.filter(([lon, lat]) => (
    (Math.abs(lon - Math.min(...lons)) < 0.05 || Math.abs(lon - Math.max(...lons)) < 0.05)
    && (Math.abs(lat - Math.min(...lats)) < 0.05 || Math.abs(lat - Math.max(...lats)) < 0.05)
  ));
  assert.ok(width > 8 && height > 4);
  assert.ok(corners.length < 8);
});

test("live overlays merge onto the baseline without dropping standing regions", () => {
  const live = {
    ...baselineZones()[0],
    id: "quake:demo",
    name: "M 6.4 Demo",
    level: "danger" as const,
    cause: "seismic" as const,
    live: true,
    source: "USGS Earthquake Hazards Program",
  };
  const merged = mergeSafetyZones(baselineZones(), [live]);
  assert.ok(merged.some((zone) => zone.id === "base-ukraine"));
  assert.equal(zoneById(merged, "quake:demo")?.cause, "seismic");
});

test("alert state shows danger picks, expires, and raises a new live high-severity zone", () => {
  const ukraine = zoneById(baselineZones(), "base-ukraine");
  const iceland = zoneById(baselineZones(), "base-iceland");
  assert.ok(ukraine && iceland);
  assert.equal(shouldShowAlert(ukraine), true);
  assert.equal(shouldShowAlert(iceland), false);
  const alert = alertFromZone(ukraine, 1_000);
  assert.equal(alert.name, "Ukraine");
  assert.equal(alertExpired(alert, 1_000 + 7_999), false);
  assert.equal(alertExpired(alert, 1_000 + 8_000), true);
  const live = { ...ukraine, id: "gdelt:live", live: true, name: "Live clash" };
  const first = nextLiveAlert(new Set(), [live], 5_000);
  assert.equal(first?.zoneId, "gdelt:live");
  assert.equal(nextLiveAlert(new Set(["gdelt:live"]), [live], 6_000), null);
});
