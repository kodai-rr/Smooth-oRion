import assert from "node:assert/strict";
import test from "node:test";
import { allowFriendInvite } from "./invite-gate.ts";

const open = {
  strangers: "none" as const,
  requests: true,
  discover: "room" as const,
  isFriend: false,
  isFollowed: false,
  blocked: false,
};

test("requests-only still accepts a friend request", () => {
  assert.equal(allowFriendInvite(open), true);
});

test("friends-only rejects a stranger and accepts a friend", () => {
  assert.equal(allowFriendInvite({ ...open, strangers: "friends" }), false);
  assert.equal(allowFriendInvite({ ...open, strangers: "friends", isFriend: true }), true);
});

test("followed accepts a followed person", () => {
  assert.equal(allowFriendInvite({ ...open, strangers: "followed" }), false);
  assert.equal(allowFriendInvite({ ...open, strangers: "followed", isFollowed: true }), true);
});

test("blocked, hidden, or requests-off always refuse", () => {
  assert.equal(allowFriendInvite({ ...open, blocked: true }), false);
  assert.equal(allowFriendInvite({ ...open, discover: "off" }), false);
  assert.equal(allowFriendInvite({ ...open, requests: false }), false);
});
