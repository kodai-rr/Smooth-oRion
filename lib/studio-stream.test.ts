import assert from "node:assert/strict";
import test from "node:test";
import { readChatStream } from "./studio-stream.ts";

test("studio chat stream joins deltas and stops on done", async () => {
  const body = [
    "data: {\"delta\":\"Hello\"}",
    "",
    "data: {\"delta\":\" there\"}",
    "",
    "data: {\"done\":true}",
    "",
  ].join("\n");
  const response = new Response(body);
  const seen: string[] = [];
  const text = await readChatStream(response, (value) => seen.push(value));
  assert.equal(text, "Hello there");
  assert.deepEqual(seen, ["Hello", "Hello there"]);
});
