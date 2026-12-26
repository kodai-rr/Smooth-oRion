import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { authorizeUrl, pkcePair, SCOPES } from "./x-oauth.ts";
import { oembedUrl, postStatusUrl, previewFromOembed, shareIntentUrl } from "./x-share.ts";

test("PKCE pair uses an S256 challenge and a separate state", () => {
  const pair = pkcePair();
  assert.equal(pair.challenge, createHash("sha256").update(pair.verifier).digest("base64url"));
  assert.ok(pair.verifier.length >= 43);
  assert.notEqual(pair.verifier, pair.state);
});

test("authorize URL is OAuth 2.0 PKCE with offline access and no secret", () => {
  const url = new URL(authorizeUrl("publisher-client", "http://127.0.0.1:3001/api/x/callback", "challenge", "state"));
  assert.equal(url.origin + url.pathname, "https://x.com/i/oauth2/authorize");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), "challenge");
  assert.equal(url.searchParams.get("client_id"), "publisher-client");
  assert.equal(url.searchParams.get("scope"), SCOPES);
  assert.match(SCOPES, /offline\.access/);
  assert.equal(url.searchParams.get("client_secret"), null);
});

test("share intent and oEmbed stay on public X hosts", () => {
  assert.equal(postStatusUrl("https://twitter.com/Interior/status/507185938620219395"), "https://x.com/Interior/status/507185938620219395");
  assert.equal(postStatusUrl("https://example.com/Interior/status/1"), null);
  const intent = new URL(shareIntentUrl("Hello from the studio"));
  assert.equal(intent.origin + intent.pathname, "https://x.com/intent/post");
  assert.equal(intent.searchParams.get("text"), "Hello from the studio");
  const embed = new URL(oembedUrl("https://x.com/Interior/status/507185938620219395") || "");
  assert.equal(embed.origin + embed.pathname, "https://publish.x.com/oembed");
  assert.equal(embed.searchParams.get("omit_script"), "true");
});

test("oEmbed preview keeps text and drops markup", () => {
  const preview = previewFromOembed({
    author_name: "Interior",
    author_url: "https://x.com/Interior",
    url: "https://x.com/Interior/status/507185938620219395",
    html: `<blockquote><p lang="en">Hello &amp; welcome</p></blockquote><script>alert(1)</script>`,
  }, "https://x.com/Interior/status/507185938620219395");
  assert.equal(preview?.text, "Hello & welcome");
  assert.equal(preview?.authorName, "Interior");
});
