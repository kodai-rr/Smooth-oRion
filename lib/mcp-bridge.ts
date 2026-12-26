import type { SessionData } from "./types";

function postStatusUrl(value: string) {
  const match = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})(?:[/?#].*)?$/i.exec(value.trim());
  return match ? `https://x.com/${match[1]}/status/${match[2]}` : null;
}

function shareIntentUrl(text: string) {
  const url = new URL("https://x.com/intent/post");
  const body = text.replace(/\s+/g, " ").trim().slice(0, 25000);
  if (body) url.searchParams.set("text", body);
  return url.toString();
}

function previewText(html: string) {
  const paragraph = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  return (paragraph?.[1] || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

export type McpRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

const TOOLS = [
  {
    name: "smooth_orion_status",
    description: "Read whether this Smooth Orion studio has X connected and how many posts it saved. Does not return secrets.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "smooth_orion_recent_posts",
    description: "List posts this studio saved after publishing to X.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "smooth_orion_share_link",
    description: "Build a free X share link for a draft. This does not post.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "Draft text to share" } },
      required: ["text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "smooth_orion_preview_post",
    description: "Preview a public X post with the official oEmbed endpoint. No X API key is required.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "Public x.com or twitter.com status URL" } },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "smooth_orion_save_note",
    description: "Save a short note on this device for the person using Smooth Orion.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "Note text" } },
      required: ["text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;

export function mcpTools() {
  return TOOLS.map((tool) => ({ ...tool }));
}

export function bearerToken(header: string | null) {
  if (!header) return "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] || "";
}

export async function handleMcp(message: McpRequest, session: SessionData, save: (next: SessionData) => Promise<void>) {
  const id = message.id ?? null;
  const method = message.method || "";
  if (message.jsonrpc && message.jsonrpc !== "2.0") {
    return rpcError(id, -32600, "Send a JSON-RPC 2.0 request.");
  }
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "smooth-orion", version: "3.0.0" },
    });
  }
  if (method === "notifications/initialized" || method === "ping") {
    return method === "ping" ? rpcResult(id, {}) : null;
  }
  if (method === "tools/list") {
    return rpcResult(id, { tools: mcpTools() });
  }
  if (method === "tools/call") {
    const name = typeof message.params?.name === "string" ? message.params.name : "";
    const args = message.params?.arguments && typeof message.params.arguments === "object"
      ? message.params.arguments as Record<string, unknown>
      : {};
    try {
      const text = await callTool(name, args, session, save);
      return rpcResult(id, { content: [{ type: "text", text }], isError: false });
    } catch (error) {
      const text = error instanceof Error ? error.message : "That tool failed.";
      return rpcResult(id, { content: [{ type: "text", text }], isError: true });
    }
  }
  return rpcError(id, -32601, "That MCP method is not available.");
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  session: SessionData,
  save: (next: SessionData) => Promise<void>,
) {
  if (name === "smooth_orion_status") {
    return JSON.stringify({
      xConnected: Boolean(session.x?.user),
      xHandle: session.x?.user?.username || null,
      posts: session.posts?.length || 0,
      notes: session.notes?.length || 0,
      grokBot: Boolean(session.grokWebhookUrl && session.grokWebhookToken),
    });
  }
  if (name === "smooth_orion_recent_posts") {
    return JSON.stringify((session.posts || []).slice(0, 8).map((post) => ({
      text: post.text,
      url: post.url,
      createdAt: post.createdAt,
    })));
  }
  if (name === "smooth_orion_share_link") {
    const text = typeof args.text === "string" ? args.text : "";
    if (!text.trim()) throw new Error("Add the draft text.");
    return shareIntentUrl(text);
  }
  if (name === "smooth_orion_preview_post") {
    const url = typeof args.url === "string" ? postStatusUrl(args.url) : null;
    if (!url) throw new Error("Use a public X post URL.");
    const endpoint = new URL("https://publish.x.com/oembed");
    endpoint.searchParams.set("url", url);
    endpoint.searchParams.set("omit_script", "true");
    endpoint.searchParams.set("dnt", "true");
    const response = await fetch(endpoint, { redirect: "follow", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error("X did not return a preview for that post.");
    const payload = await response.json().catch(() => null) as { html?: string; author_name?: string } | null;
    const text = previewText(payload?.html || "");
    if (!text && !payload?.author_name) throw new Error("That preview did not include post text.");
    return JSON.stringify({ url, authorName: payload?.author_name || "X", text });
  }
  if (name === "smooth_orion_save_note") {
    const text = typeof args.text === "string" ? args.text.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
    if (!text) throw new Error("Write the note first.");
    const note = { id: `${Date.now().toString(16)}`, text, at: new Date().toISOString() };
    session.notes = [note, ...(session.notes || [])].slice(0, 20);
    await save(session);
    return JSON.stringify(note);
  }
  throw new Error("That tool is not available.");
}

function rpcResult(id: string | number | null, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: string | number | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
