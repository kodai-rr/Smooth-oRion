import assert from "node:assert/strict";
import test from "node:test";
import { clusterHeadlines, coverageBalance, decodeRssText, headlinesFromRss, imageFromHtml, NEWS_SOURCES, safeNewsImage } from "./news.ts";

const guardian = NEWS_SOURCES.find((item) => item.id === "guardian")!;
const bbc = NEWS_SOURCES.find((item) => item.id === "bbc")!;
const npr = NEWS_SOURCES.find((item) => item.id === "npr")!;

function feed(title: string, link: string, extra = "") {
  return `<?xml version="1.0"?><rss><channel><item><title>${title}</title><link>${link}</link><guid>${link}</guid><pubDate>Sat, 26 Dec 2026 12:00:00 GMT</pubDate>${extra}</item></channel></rss>`;
}

test("RSS headlines keep the outlet and its leaning", () => {
  const rows = headlinesFromRss(feed("Storm closes northern ports", "https://www.theguardian.com/world/storm"), Date.parse("2026-12-26T18:00:00Z"), guardian);
  assert.equal(rows[0]?.source, "The Guardian");
  assert.equal(rows[0]?.leaning, "left");
  const apostrophe = headlinesFromRss(feed("Nor&apos;easter closes ports", "https://www.theguardian.com/world/storm"), Date.parse("2026-12-26T18:00:00Z"), guardian);
  assert.equal(apostrophe[0]?.title, "Nor'easter closes ports");
});

test("RSS titles and summaries decode named and numeric entities", () => {
  assert.equal(decodeRssText("Nor&apos;easter &amp; travel &#8217;alert&#x27;"), "Nor'easter & travel ’alert'");
  assert.equal(decodeRssText("Fish &amp;amp; chips &quot;tonight&quot;"), "Fish & chips \"tonight\"");
  const rows = headlinesFromRss(
    feed("Serbia&#8217;s leader says it&#8217;s &#8216;ready&#8217;", "https://nypost.com/world/serbia", "<description>Officials said &quot;wait&quot; after the Nor&amp;apos;easter.</description>"),
    Date.parse("2026-12-26T18:00:00Z"),
    npr,
  );
  assert.equal(rows[0]?.title, "Serbia’s leader says it’s ‘ready’");
  assert.equal(rows[0]?.summary, "Officials said \"wait\" after the Nor'easter.");
});

test("RSS items keep a safe story image from media tags or description markup", () => {
  const media = headlinesFromRss(
    feed("Storm closes northern ports", "https://www.theguardian.com/world/storm", '<media:content width="140" url="https://i.guim.co.uk/img/media/story.jpg?width=140&amp;quality=85" medium="image" />'),
    Date.parse("2026-12-26T18:00:00Z"),
    guardian,
  );
  assert.match(media[0]?.image || "", /^https:\/\/i\.guim\.co\.uk\/img\/media\/story\.jpg\?/);
  assert.match(media[0]?.image || "", /width=960/);
  const thumb = headlinesFromRss(
    feed("Storm closes northern ports", "https://www.bbc.co.uk/news/storm", '<media:thumbnail width="240" height="135" url="https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/story.jpg"/>'),
    Date.parse("2026-12-26T18:00:00Z"),
    bbc,
  );
  assert.equal(thumb[0]?.image, "https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/story.jpg");
  const enclosure = headlinesFromRss(
    feed("Storm closes northern ports", "https://www.theguardian.com/world/storm", '<enclosure url="https://cdn.example.com/storm.jpg" type="image/jpeg" length="1200" />'),
    Date.parse("2026-12-26T18:00:00Z"),
    guardian,
  );
  assert.equal(enclosure[0]?.image, "https://cdn.example.com/storm.jpg");
  const described = headlinesFromRss(
    feed("Nor&apos;easter closes ports", "https://feeds.npr.org/story", "<description><![CDATA[<img src='https://npr.brightspotcdn.com/story.jpg' /><img src='https://media.npr.org/include/images/tracking/npr-rss-pixel.png?story=1' />]]></description>"),
    Date.parse("2026-12-26T18:00:00Z"),
    npr,
  );
  assert.equal(described[0]?.image, "https://npr.brightspotcdn.com/story.jpg");
  assert.equal(safeNewsImage("javascript:alert(1)"), "");
  assert.equal(safeNewsImage("https://127.0.0.1/story.jpg"), "");
  assert.equal(safeNewsImage("http://cdn.example.com/story.jpg"), "https://cdn.example.com/story.jpg");
  assert.equal(
    imageFromHtml('<meta property="og:image" content="https://www.aljazeera.com/wp-content/uploads/2026/12/story.jpg?resize=1920%2C1080&amp;quality=80" />'),
    "https://www.aljazeera.com/wp-content/uploads/2026/12/story.jpg?resize=1920%2C1080&quality=80",
  );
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
