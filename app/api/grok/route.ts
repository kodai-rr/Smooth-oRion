import { NextResponse } from "next/server";
import { cleanPost, complete, draftMessages, GrokError, streamChat, type ChatTurn } from "@/lib/grok";
import { credentials, withSession } from "@/lib/session";
import { scrub } from "@/lib/security";
import { bump } from "@/lib/stats";
import { authorizedToken, createPost, rememberPost, XError } from "@/lib/x";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TONES = new Set(["plain", "sharp", "warm", "witty", "bold"]);

function asTurns(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 30) return null;
  const turns: ChatTurn[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const role = (item as { role?: string }).role;
    const content = (item as { content?: string }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const trimmed = content.trim();
    if (!trimmed || trimmed.length > 8000) return null;
    turns.push({ role, content: trimmed });
  }
  if (turns[turns.length - 1]?.role !== "user") return null;
  return turns;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    mode?: string;
    messages?: unknown;
    idea?: string;
    tone?: string;
    existing?: string;
    publish?: boolean;
  } | null;

  if (!body) return NextResponse.json({ error: "Missing request." }, { status: 400 });

  return withSession(async (session) => {
  const creds = credentials(session.data);
  if (!creds.xaiApiKey) {
    return NextResponse.json(
      { error: "Add a Grok API key in Account. X does not need to be connected." },
      { status: 400 },
    );
  }

  try {
    if (body.mode === "chat") {
      const turns = asTurns(body.messages);
      if (!turns) return NextResponse.json({ error: "Send a conversation to Grok." }, { status: 400 });
      const stream = await streamChat(creds.xaiApiKey, creds.model, turns);
      bump(session.data, "replies");
      await session.save(session.data);
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform, no-store",
          Connection: "keep-alive",
        },
      });
    }

    if (body.mode === "draft") {
      const idea = (body.idea || "").trim().slice(0, 2000);
      const existing = (body.existing || "").trim().slice(0, 4000);
      const tone = TONES.has(body.tone || "") ? (body.tone as string) : "plain";
      if (!idea && !existing) {
        return NextResponse.json({ error: "Give Grok an idea, or a draft to refine." }, { status: 400 });
      }
      const text = cleanPost(await complete(creds.xaiApiKey, creds.model, draftMessages(idea, tone, existing)));
      if (!text) return NextResponse.json({ error: "Grok returned an empty post." }, { status: 502 });
      bump(session.data, "drafts");
      await session.save(session.data);

      if (!body.publish) return NextResponse.json({ text, post: null, postError: null });
      if (!session.data.x?.accessToken) {
        return NextResponse.json({
          text,
          post: null,
          postError: "Draft is ready. Connect X to publish it.",
        });
      }

      try {
        const token = await authorizedToken(session.data, creds);
        const id = await createPost(token, text);
        const post = rememberPost(session.data, id, text);
        await session.save(session.data);
        return NextResponse.json({ text, post, postError: null });
      } catch (error) {
        await session.save(session.data);
        const postError = error instanceof Error ? error.message : "X did not accept the post.";
        return NextResponse.json({ text, post: null, postError: scrub(postError, creds.xaiApiKey) });
      }
    }

    return NextResponse.json({ error: "Unknown Grok mode." }, { status: 400 });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Grok failed.";
    const message = scrub(
      raw === "fetch failed" ? "Could not reach Grok. Check your connection and API key." : raw,
      creds.xaiApiKey,
    );
    const status = error instanceof GrokError || error instanceof XError ? error.status : 502;
    return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 502 });
  }
  });
}
