import assert from "node:assert/strict";
import test from "node:test";
import { shareMark, shareableAddresses } from "./relay-share.ts";

test("this computer addresses cannot be shared, network addresses can", () => {
  assert.equal(shareMark("ws://127.0.0.1:47831/?key=abc").share, false);
  assert.equal(shareMark("ws://127.0.0.1:47831/?key=abc").label, "This computer only");
  assert.equal(shareMark("ws://192.168.1.42:47832/?key=abc").share, true);
  assert.equal(shareMark("ws://192.168.1.42:47832/?key=abc").label, "Can share");
  assert.equal(shareMark("ws://100.113.246.17:47831/?key=abc").note.includes("overlay"), true);
  assert.deepEqual(shareableAddresses([
    "ws://127.0.0.1:47831/?key=abc",
    "ws://192.168.1.42:47831/?key=abc",
  ]), ["ws://192.168.1.42:47831/?key=abc"]);
});
