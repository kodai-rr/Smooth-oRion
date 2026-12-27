import assert from "node:assert/strict";
import test from "node:test";
import { redactText, redactUrl, tracesToCsv } from "./net-trace.ts";

test("network traces redact tokens in routes and summaries", () => {
  const place = redactUrl("https://api.x.com/2/oauth2/token?access_token=secret-token&client_id=abc");
  assert.equal(place.host, "api.x.com");
  assert.match(place.route, /access_token=%5Bredacted%5D|access_token=\[redacted\]/);
  assert.equal(place.route.includes("secret-token"), false);
  assert.equal(redactText("Authorization: Bearer secret-token").includes("secret-token"), false);
});

test("CSV export includes host, IP, status, and duration", () => {
  const csv = tracesToCsv([{
    id: "1",
    at: Date.parse("2026-12-26T12:00:00Z"),
    dir: "out",
    category: "http",
    method: "GET",
    host: "feeds.bbci.co.uk",
    ip: "151.101.0.81",
    route: "/news/world/rss.xml",
    status: 200,
    ms: 84,
    summary: "GET feeds.bbci.co.uk/news/world/rss.xml → 200 · 84 ms",
  }]);
  assert.match(csv, /feeds\.bbci\.co\.uk/);
  assert.match(csv, /151\.101\.0\.81/);
  assert.match(csv, /200/);
  assert.match(csv, /84/);
});
