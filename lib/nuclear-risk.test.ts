import assert from "node:assert/strict";
import test from "node:test";
import {
  animationForTier,
  baselineBunkers,
  baselineNuclearZones,
  bunkerById,
  bunkerKindLabel,
  mergeBunkers,
  nuclearAt,
  nuclearById,
  nuclearColor,
  nuclearToGeoJSON,
  overpassQuery,
  parseOverpassBunkers,
  tierLabel,
  validBBox,
} from "./nuclear-risk.ts";

test("nuclear colours and labels match the public informational model", () => {
  assert.equal(nuclearColor("strategic"), "#f43f5e");
  assert.equal(nuclearColor("fallout"), "#f59e0b");
  assert.equal(nuclearColor("refuge"), "#10b981");
  assert.equal(tierLabel("strategic"), "High Strategic Attack Risk");
  assert.equal(tierLabel("refuge"), "Nuclear War Safe / Refuge Zone");
  assert.equal(animationForTier("strategic"), "radiation");
  assert.equal(animationForTier("fallout"), "fallout");
  assert.equal(animationForTier("refuge"), "refuge");
  assert.equal(bunkerKindLabel("rock-shelter"), "Rock / underground civil shelter");
});

test("the built-in model includes strategic, fallout, and refuge auras", () => {
  const zones = baselineNuclearZones();
  assert.ok(zones.some((zone) => zone.tier === "strategic"));
  assert.ok(zones.some((zone) => zone.tier === "fallout"));
  assert.ok(zones.some((zone) => zone.tier === "refuge"));
  assert.ok(zones.every((zone) => zone.source.includes("informational")));
  assert.ok(zones.every((zone) => zone.ring.length >= 48));
  assert.equal(nuclearById(zones, "nuke-nz")?.tier, "refuge");
  assert.equal(nuclearAt(zones, -41.2, 172.8)?.id, "nuke-nz");
  assert.equal(nuclearAt(zones, 64.9, -18.6)?.tier, "refuge");
});

test("nuclear GeoJSON draws layered organic auras instead of four-corner boxes", () => {
  const picture = nuclearToGeoJSON(baselineNuclearZones());
  assert.equal(picture.features.length, baselineNuclearZones().length * 3);
  assert.ok(picture.features.every((feature) => feature.geometry.coordinates[0].length >= 48));
  assert.ok(picture.features.some((feature) => feature.properties.band === "halo"));
  assert.ok(picture.features.some((feature) => feature.properties.band === "aura"));
  assert.ok(picture.features.some((feature) => feature.properties.band === "core"));
  const iceland = picture.features.find((feature) => feature.properties.id === "nuke-iceland" && feature.properties.band === "aura");
  const ring = iceland?.geometry.coordinates[0] ?? [];
  const lons = ring.map(([lon]) => lon);
  const lats = ring.map(([, lat]) => lat);
  const corners = ring.filter(([lon, lat]) => (
    (Math.abs(lon - Math.min(...lons)) < 0.05 || Math.abs(lon - Math.max(...lons)) < 0.05)
    && (Math.abs(lat - Math.min(...lats)) < 0.05 || Math.abs(lat - Math.max(...lats)) < 0.05)
  ));
  assert.ok(corners.length < 8);
});

test("public bunker baseline covers the requested civil-defense networks", () => {
  const bunkers = baselineBunkers();
  assert.ok(bunkers.length >= 24);
  assert.ok(bunkers.some((item) => item.region.includes("Switzerland")));
  assert.ok(bunkers.some((item) => item.region.includes("Helsinki")));
  assert.ok(bunkers.some((item) => item.region.includes("Stockholm")));
  assert.ok(bunkers.some((item) => item.region.includes("Singapore")));
  assert.ok(bunkers.some((item) => item.region.includes("Seoul")));
  assert.ok(bunkers.some((item) => item.kind === "mamad"));
  assert.ok(bunkers.some((item) => item.id === "bunker-ca-diefenbunker"));
  assert.equal(bunkerById(bunkers, "bunker-ch-sonnenberg")?.kind, "civil-defense");
});

test("Overpass parsing and merge keep the built-in baseline", () => {
  const live = parseOverpassBunkers({
    elements: [
      { type: "node", id: 11, lat: 47.0432, lon: 8.3071, tags: { name: "Near Sonnenberg", amenity: "shelter", shelter_type: "bomb_shelter" } },
      { type: "way", id: 22, center: { lat: 52.5, lon: 13.4 }, tags: { military: "bunker", name: "Berlin bunker" } },
      { type: "node", id: 33, tags: { name: "Missing coords" } },
    ],
  });
  assert.equal(live.length, 2);
  assert.equal(live[1].kind, "military-bunker");
  const merged = mergeBunkers(baselineBunkers(), live);
  assert.ok(merged.some((item) => item.id === "bunker-ch-sonnenberg"));
  assert.ok(merged.some((item) => item.id === "osm:way:22"));
  assert.equal(merged.some((item) => item.name === "Near Sonnenberg"), false);
  assert.match(overpassQuery(46, 7, 48, 9), /shelter_type"="bomb_shelter"/);
  assert.equal(validBBox(46, 7, 48, 9), true);
  assert.equal(validBBox(-10, -20, 40, 40), false);
});
