const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createShellServer, mapTileTarget } = require("./serve.cjs");

test("routes street and satellite tiles to the matching Esri service", () => {
  assert.equal(
    mapTileTarget(new URL("http://127.0.0.1/api/tile?kind=street&z=4&x=3&y=6")),
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/4/6/3",
  );
  assert.equal(
    mapTileTarget(new URL("http://127.0.0.1/api/tile?kind=satellite&z=4&x=3&y=6")),
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/4/6/3",
  );
});

test("rejects invalid and out-of-range map tile requests", () => {
  for (const query of [
    "kind=other&z=4&x=3&y=6",
    "kind=street&z=19&x=3&y=6",
    "kind=street&z=2&x=4&y=0",
    "kind=street&z=2&x=0&y=4",
    "kind=street&z=1%2F..&x=0&y=0",
    "kind=street&z=-1&x=0&y=0",
  ]) {
    assert.equal(mapTileTarget(new URL(`http://127.0.0.1/api/tile?${query}`)), "");
  }
});

test("serves the map tile route and rejects malformed requests before proxying", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "smooth-orion-map-test-"));
  const { server, port } = await createShellServer(root, 0);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/tile?kind=street&z=2&x=4&y=0`);
    assert.equal(response.status, 400);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});
