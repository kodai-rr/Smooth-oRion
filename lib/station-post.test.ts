import assert from "node:assert/strict";
import test from "node:test";
import { readStationToken, stationCaption, stationPostText, stationPostTitle } from "./station-post.ts";

test("a stream post keeps the caption and the station token", () => {
  const text = stationPostText("Night sky over the pad", "nasa-tv");
  assert.equal(text, "Night sky over the pad — station:nasa-tv");
  assert.equal(readStationToken(text), "nasa-tv");
  assert.equal(stationCaption("Night sky over the pad — station:nasa-tv"), "Night sky over the pad");
  assert.equal(readStationToken("station:free:DWNews"), "free:DWNews");
  assert.equal(stationPostTitle("", "npr"), "NPR");
  assert.equal(readStationToken("hello there"), "");
  assert.equal(readStationToken("station:goes"), "goes");
  assert.equal(readStationToken("station:archive:NightlyNews"), "archive:NightlyNews");
  assert.equal(readStationToken("station:commons:12345"), "commons:12345");
});
