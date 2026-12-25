import assert from "node:assert/strict";
import test from "node:test";
import { insertMention, mentionNames, mentionQuery, mentionsPerson, splitMentions } from "./mentions.ts";

test("mentions are read from posts and replies", () => {
  assert.deepEqual(mentionNames("Hello @noodle46 and @boba21."), ["noodle46", "boba21"]);
  assert.equal(mentionsPerson("Ping @Boba21 please", ["boba21"]), true);
  assert.equal(mentionsPerson("email@boba21.test", ["boba21"]), false);
  assert.equal(mentionsPerson("no tags here", ["boba21"]), false);
});

test("mention text is split for display and picking", () => {
  assert.deepEqual(splitMentions("Hi @noodle46"), [
    { text: "Hi ", mention: false },
    { text: "@noodle46", mention: true },
  ]);
  assert.equal(mentionQuery("Reply to @noo"), "noo");
  assert.equal(insertMention("Reply to @noo", "noodle46"), "Reply to @noodle46 ");
});
