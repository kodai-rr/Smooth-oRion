import assert from "node:assert/strict";
import test from "node:test";
import { scanLink, stripTracking, stripTrackingInText } from "./safe-link.ts";

test("tracking tags are removed and ordinary query values stay", () => {
  assert.equal(stripTracking("https://example.com/path?utm_source=chat&id=7&fbclid=abc"), "https://example.com/path?id=7");
  assert.equal(stripTrackingInText("See https://example.com/?gclid=1&q=ok."), "See https://example.com/?q=ok.");
});

test("the scanner flags disguised and credential links", () => {
  assert.equal(scanLink("https://example.com/help").level, "safe");
  assert.equal(scanLink("https://user:secret@example.com/").level, "unsafe");
  assert.equal(scanLink("http://192.168.1.8/login").level, "caution");
});
