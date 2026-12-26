import assert from "node:assert/strict";
import test from "node:test";
import { grokPayload, webhookToken, webhookUrl } from "./grok-webhook.ts";

test("webhook URL accepts a public HTTPS routine and rejects IP or plain HTTP", () => {
  assert.equal(
    webhookUrl("https://api2.cursor.sh/automations/webhook/routine-1"),
    "https://api2.cursor.sh/automations/webhook/routine-1",
  );
  assert.equal(webhookUrl("http://api2.cursor.sh/automations/webhook/routine-1"), null);
  assert.equal(webhookUrl("https://127.0.0.1/automations/webhook/routine-1"), null);
  assert.equal(webhookUrl("https://192.168.1.8/hook"), null);
  assert.equal(webhookUrl("https://localhost/hook"), null);
  assert.equal(webhookUrl("https://user:pass@api2.cursor.sh/automations/webhook/routine-1"), null);
});

test("bearer token rejects short or spaced values", () => {
  assert.equal(webhookToken("crsr_example_token"), "crsr_example_token");
  assert.equal(webhookToken("short"), null);
  assert.equal(webhookToken("has a space"), null);
});

test("payload names the studio source and trims the text", () => {
  assert.deepEqual(grokPayload({ kind: "draft", title: " Studio ", text: "  Hello   there " }), {
    source: "smooth-orion",
    kind: "draft",
    title: "Studio",
    text: "Hello there",
  });
});
