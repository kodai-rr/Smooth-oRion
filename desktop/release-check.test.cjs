const assert = require("node:assert/strict");
const test = require("node:test");
const { externalWebLink } = require("./release-check.cjs");

test("external web links allow HTTP and HTTPS URLs", () => {
  assert.equal(externalWebLink("https://example.com/news?id=7"), "https://example.com/news?id=7");
  assert.equal(externalWebLink("http://example.com/article"), "http://example.com/article");
});

test("external web links reject unsafe schemes and embedded credentials", () => {
  assert.equal(externalWebLink("javascript:alert(1)"), "");
  assert.equal(externalWebLink("file:///etc/passwd"), "");
  assert.equal(externalWebLink("https://user:secret@example.com/"), "");
  assert.equal(externalWebLink("not a URL"), "");
});
