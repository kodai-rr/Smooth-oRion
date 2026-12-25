import assert from "node:assert/strict";
import test from "node:test";
import { dangerTagsForPost, flagDangerousPost } from "./danger-flag.ts";

test("ordinary links are not flagged", () => {
  assert.deepEqual(flagDangerousPost("Notes from today https://example.com/help"), []);
  assert.deepEqual(flagDangerousPost("See https://github.com/login for the project."), []);
});

test("other users' dangerous links get the matching tags", () => {
  const phishing = flagDangerousPost("Reset here https://paypa1-secure.example/login");
  assert.equal(phishing.some((flag) => flag.tag === "phishing activity"), true);
  assert.equal(phishing.some((flag) => flag.tag === "lookalike domain"), true);
  const encoded = flagDangerousPost("Open https://xn--pple-43d.example/account");
  assert.equal(encoded.some((flag) => flag.tag === "lookalike domain"), true);
  assert.match(phishing.find((flag) => flag.tag === "phishing activity")?.why || "", /paypa1-secure\.example/);

  const shortener = flagDangerousPost("Open https://bit.ly/orion-check");
  assert.equal(shortener.some((flag) => flag.tag === "suspicious shortener"), true);

  const malware = flagDangerousPost("Download https://files.example/setup.exe");
  assert.equal(malware.some((flag) => flag.tag === "malware"), true);

  const unsafe = flagDangerousPost("Go to https://user:secret@example.com/");
  assert.equal(unsafe.some((flag) => flag.tag === "unsafe link"), true);
});

test("the current user's own posts are not tagged", () => {
  assert.deepEqual(dangerTagsForPost("Reset here https://paypa1-secure.example/login", true), []);
  assert.equal(dangerTagsForPost("Reset here https://paypa1-secure.example/login", false).length > 0, true);
});
