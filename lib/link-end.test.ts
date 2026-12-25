import assert from "node:assert/strict";
import test from "node:test";
import { linkEndReason } from "./link-end.ts";
import { relayPlan } from "./relay-plan.ts";

const publicRelays = ["wss://relay.one.example", "wss://relay.two.example", "http://nope.example"];

test("each relay type stays on its own path", () => {
  assert.deepEqual(relayPlan("local", ["wss://mine.example"], publicRelays), { path: "local", urls: ["ws://127.0.0.1:47831"] });
  assert.deepEqual(relayPlan("nostr", ["wss://mine.example"], publicRelays).path, "public");
  assert.deepEqual(relayPlan("nostr", [], publicRelays).urls, ["wss://relay.one.example", "wss://relay.two.example"]);
  assert.deepEqual(relayPlan("custom", ["wss://mine.example", "https://bad.example"], publicRelays), { path: "custom", urls: ["wss://mine.example"] });
  assert.equal(relayPlan("custom", [], publicRelays).path, "refused");
  assert.equal(relayPlan("custom", ["https://relay.example"], publicRelays).path, "refused");
  assert.equal(relayPlan("nostr", [], []).path, "refused");
});

test("a peer connection says what happened and recommends a step in the app", () => {
  const offline = linkEndReason({ online: false, mode: "nostr", relayOpen: true, ice: "failed" });
  assert.equal(offline.happened, "The peer connection ended. This device is offline.");
  assert.equal(offline.action, "local");
  assert.equal(offline.recommend.includes("Wi-Fi"), false);
  const custom = linkEndReason({ online: true, mode: "custom", relayOpen: false, ice: "failed" });
  assert.equal(custom.action, "public");
  assert.equal(custom.recommend, "Use Public relays.");
  const localDown = linkEndReason({ online: true, mode: "local", relayOpen: false });
  assert.equal(localDown.action, "public");
  const left = linkEndReason({ online: true, mode: "local", relayOpen: true, ice: "closed" });
  assert.equal(left.action, "none");
  assert.equal(left.recommend, "This room stays open.");
  const noPath = linkEndReason({ online: true, mode: "nostr", relayOpen: true, ice: "failed" });
  assert.equal(noPath.action, "local");
});
