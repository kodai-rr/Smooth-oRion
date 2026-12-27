import assert from "node:assert/strict";
import test from "node:test";
import { placeForHeadline } from "./headline-place.ts";
import { isLocalRequest, wantsLocalOnly } from "./airgap.ts";
import { pinBrief, loadBrief, unpinBrief } from "./mission-brief.ts";

test("headlines resolve to a live map region", () => {
  const kyiv = placeForHeadline("Russia bombards Kyiv after Christmas cease-fire ends");
  assert.equal(kyiv?.label, "Ukraine");
  assert.equal(kyiv?.box, "europe");
  const cuba = placeForHeadline("Dominican Republic seizes Cuba-bound fuel shipment");
  assert.equal(cuba?.box, "americas");
  assert.equal(placeForHeadline("Man City beat Newcastle"), null);
});

test("local-only mode treats this app as local and reads the request header", () => {
  assert.equal(isLocalRequest("/api/news", "http://localhost:3000"), true);
  assert.equal(isLocalRequest("https://feeds.bbci.co.uk/news/world/rss.xml", "http://localhost:3000"), false);
  assert.equal(wantsLocalOnly(new Request("http://localhost:3000/api/news", { headers: { "x-orion-local-only": "1" } })), true);
  assert.equal(wantsLocalOnly(new Request("http://localhost:3000/api/news")), false);
});

test("mission brief pins stay unique and removable", () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem(key: string) { return store.has(key) ? store.get(key)! : null; },
      setItem(key: string, value: string) { store.set(key, String(value)); },
    },
  });
  pinBrief({ kind: "headline", id: "1", title: "Kyiv", detail: "BBC" });
  pinBrief({ kind: "sky", id: "europe", title: "Europe", detail: "Sola Skimer" });
  pinBrief({ kind: "headline", id: "1", title: "Kyiv again", detail: "BBC" });
  assert.equal(loadBrief().length, 2);
  unpinBrief("sky", "europe");
  assert.equal(loadBrief()[0]?.title, "Kyiv again");
});
