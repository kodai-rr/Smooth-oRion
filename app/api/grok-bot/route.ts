import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { grokPayload, postGrokWebhook, webhookToken, webhookUrl } from "@/lib/grok-webhook";
import { originFrom, present, withSession } from "@/lib/session";
import { crossSite, limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    url?: string;
    token?: string;
    kind?: "draft" | "summary" | "task" | "test";
    title?: string;
    text?: string;
  } | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Send the Grok Bot settings as JSON." }, { status: 400 });
  }

  return withSession(async (session) => {
    if (limited(`grok-bot:${session.id}`, 20, 60_000)) {
      return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
    }
    const origin = originFrom(request);

    if (body.action === "save") {
      const url = webhookUrl(body.url || "");
      const token = body.token ? webhookToken(body.token) : session.data.grokWebhookToken || "";
      if (!url) return NextResponse.json({ error: "Paste the HTTPS webhook URL from the routine. IP addresses are not accepted." }, { status: 400 });
      if (!token) return NextResponse.json({ error: "Paste the routine bearer token." }, { status: 400 });
      session.data.grokWebhookUrl = url;
      session.data.grokWebhookToken = token;
      await session.save(session.data);
      return NextResponse.json(present(session.data, origin));
    }

    if (body.action === "clear") {
      delete session.data.grokWebhookUrl;
      delete session.data.grokWebhookToken;
      await session.save(session.data);
      return NextResponse.json(present(session.data, origin));
    }

    if (body.action === "mcp-on") {
      session.data.mcpEnabled = true;
      session.data.mcpToken = randomBytes(24).toString("base64url");
      await session.save(session.data);
      return NextResponse.json({
        ...present(session.data, origin),
        mcpToken: session.data.mcpToken,
      });
    }

    if (body.action === "mcp-off") {
      session.data.mcpEnabled = false;
      delete session.data.mcpToken;
      await session.save(session.data);
      return NextResponse.json(present(session.data, origin));
    }

    if (body.action === "test" || body.action === "send") {
      if (!session.data.grokWebhookUrl || !session.data.grokWebhookToken) {
        return NextResponse.json({ error: "Save the Grok Bot webhook in Account linking first." }, { status: 400 });
      }
      const kind = body.action === "test" ? "test" : body.kind === "summary" || body.kind === "task" ? body.kind : "draft";
      const text = body.action === "test" ? "Connection test from Smooth Orion." : (body.text || "");
      try {
        await postGrokWebhook(
          session.data.grokWebhookUrl,
          session.data.grokWebhookToken,
          grokPayload({ kind, title: body.title || "Smooth Orion", text }),
        );
        return NextResponse.json({ ok: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Grok Bot did not accept that request.";
        return NextResponse.json({ error: message }, { status: 502 });
      }
    }

    return NextResponse.json({ error: "Unknown Grok Bot action." }, { status: 400 });
  });
}
