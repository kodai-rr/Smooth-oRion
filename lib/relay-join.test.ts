import assert from "node:assert/strict";
import test from "node:test";
import { loopbackJoinUrl, parseJoinCredential } from "./relay-join.ts";

test("join credentials need a private relay address and a key", () => {
  assert.equal(parseJoinCredential(""), null);
  assert.equal(parseJoinCredential("ws://192.168.1.42:47831"), null);
  assert.equal(parseJoinCredential("https://relay.example/?key=abc"), null);
  const local = parseJoinCredential("ws://192.168.1.42:47831/?key=fc20bf8623b4cd9099c09ee2882e8147");
  assert.equal(local?.kind, "local");
  assert.equal(local?.key, "fc20bf8623b4cd9099c09ee2882e8147");
  const personal = parseJoinCredential("ws://127.0.0.1:47832/?key=912a93660a272347def84d9cd6eef410");
  assert.equal(personal?.kind, "personal");
  assert.equal(loopbackJoinUrl(personal!), "ws://127.0.0.1:47832/?key=912a93660a272347def84d9cd6eef410");
});
