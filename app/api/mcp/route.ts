import { NextResponse } from "next/server";
import { bearerToken, handleMcp, type McpRequest } from "@/lib/mcp-bridge";
import { limited, safeEqual } from "@/lib/security";
import { readSession, sessionIdForMcpToken, writeSession } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return NextResponse.json({ error: "Send the scoped MCP token." }, { status: 401 });
  if (limited(`mcp:${token.slice(0, 12)}`, 60, 60_000)) {
    return NextResponse.json({ error: "Too many MCP requests. Wait a minute." }, { status: 429 });
  }
  const id = await sessionIdForMcpToken(token);
  if (!id) return NextResponse.json({ error: "That MCP token is not active." }, { status: 401 });
  const data = await readSession(id);
  if (!data?.mcpEnabled || !data.mcpToken || !safeEqual(data.mcpToken, token)) {
    return NextResponse.json({ error: "That MCP token is not active." }, { status: 401 });
  }
  const message = (await request.json().catch(() => null)) as McpRequest | null;
  if (!message || typeof message !== "object") {
    return NextResponse.json({ error: "Send a JSON-RPC request." }, { status: 400 });
  }
  const reply = await handleMcp(message, data, (next) => writeSession(id, next));
  if (!reply) return new NextResponse(null, { status: 202 });
  return NextResponse.json(reply, { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return NextResponse.json({ error: "POST JSON-RPC to this MCP endpoint." }, { status: 405 });
}
