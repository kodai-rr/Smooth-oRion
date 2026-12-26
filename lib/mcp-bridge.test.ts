import assert from "node:assert/strict";
import test from "node:test";
import { bearerToken, handleMcp, mcpTools } from "./mcp-bridge.ts";
import type { SessionData } from "./types.ts";

test("bearer parser accepts only a single token", () => {
  assert.equal(bearerToken("Bearer scoped-token"), "scoped-token");
  assert.equal(bearerToken("Basic abc"), "");
  assert.equal(bearerToken(null), "");
});

test("tool list stays scoped and marks reads", () => {
  const tools = mcpTools();
  assert.ok(tools.some((tool) => tool.name === "smooth_orion_status" && tool.annotations.readOnlyHint));
  assert.ok(tools.some((tool) => tool.name === "smooth_orion_save_note" && !tool.annotations.readOnlyHint));
  assert.equal(tools.some((tool) => tool.name.includes("secret")), false);
});

test("status tool does not return tokens", async () => {
  const session: SessionData = {
    x: { accessToken: "secret-access", expiresAt: Date.now() + 1000, user: { id: "1", name: "Ada", username: "ada" } },
    grokWebhookToken: "secret-webhook",
    mcpToken: "secret-mcp",
    posts: [],
  };
  const reply = await handleMcp(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "smooth_orion_status", arguments: {} } },
    session,
    async () => undefined,
  );
  const text = JSON.stringify(reply);
  assert.match(text, /ada/);
  assert.equal(text.includes("secret-access"), false);
  assert.equal(text.includes("secret-webhook"), false);
  assert.equal(text.includes("secret-mcp"), false);
});

test("initialize advertises tools", async () => {
  const reply = await handleMcp({ jsonrpc: "2.0", id: 2, method: "initialize", params: {} }, {}, async () => undefined);
  assert.equal((reply as { result: { serverInfo: { name: string } } }).result.serverInfo.name, "smooth-orion");
});
