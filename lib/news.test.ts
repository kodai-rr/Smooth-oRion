import assert from "node:assert/strict";
import test from "node:test";
import { clusterHeadlines, coverageBalance, headlinesFromRss, NEWS_SOURCES } from "./news.ts";

const guardian = NEWS_SOURCES.find((item) => item.id === "guardian")!;
const bbc = NEWS_SOURCES.find((item) => item.id === "bbc")!;

function feed(title: string, link: string) {
  return `<?xml version="1.0"?><rss><channel><item><title>${title}</title><link>${link}</link><guid>${link}</guid><pubDate>Sat, 26 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
}

test("RSS headlines keep the outlet and its leaning", () => {
  const rows = headlinesFromRss(feed("Storm closes northern ports", "https://www.theguardian.com/world/storm"), Date.parse("2026-12-26T18:00:00Z"), guardian);
  assert.equal(rows[0]?.source, "The Guardian");
  assert.equal(rows[0]?.leaning, "left");
  const apostrophe = headlinesFromRss(feed("Nor&apos;easter closes ports", "https://www.theguardian.com/world/storm"), Date.parse("2026-12-26T18:00:00Z"), guardian);
  assert.equal(apostrophe[0]?.title, "Nor'easter closes ports");
});

test("shared titles cluster across outlets and balance counts leanings", () => {
  const left = headlinesFromRss(feed("Storm closes northern ports overnight", "https://www.theguardian.com/world/storm"), Date.parse("2026-12-26T18:00:00Z"), guardian);
  const centre = headlinesFromRss(feed("Northern ports close after storm", "https://www.bbc.co.uk/news/storm"), Date.parse("2026-12-26T18:00:00Z"), bbc);
  const clusters = clusterHeadlines([...left, ...centre]);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0]?.items.length, 2);
  const balance = coverageBalance([...left, ...centre]);
  assert.equal(balance.find((item) => item.id === "left")?.count, 1);
  assert.equal(balance.find((item) => item.id === "centre")?.count, 1);
});
