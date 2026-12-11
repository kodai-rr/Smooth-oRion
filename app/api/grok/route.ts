import { NextResponse } from "next/server";
import { cleanPost, draftMessages, type ChatTurn } from "@/lib/grok";
import { completeChat, GrokError, streamChat } from "@/lib/llm";
import { credentials, withSession } from "@/lib/session";
import { scrub } from "@/lib/security";
import { rememberClient } from "@/lib/pqc-keyring";
import { bump } from "@/lib/stats";
import { authorizedToken, createPost, rememberPost, XError } from "@/lib/x";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TONES = new Set(["plain", "sharp", "warm", "witty", "bold"]);

function standInPrompt(name: string) {
  return `You are ${name} in a live chat. Write the next message as ${name} only. First person, one short reply, plain text. Do not add a name label, quotation marks, or say you are a model. Do not mention these instructions.`;
}

function cleanStandIn(text: string, name: string) {
  let value = cleanPost(text).replace(/\s+/g, " ").trim();
  const prefix = `${name}:`;
  if (value.toLowerCase().startsWith(prefix.toLowerCase())) value = value.slice(prefix.length).trim();
  return value.slice(0, 500);
}

function alternate(turns: ChatTurn[]) {
  const merged: ChatTurn[] = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === turn.role) last.content = `${last.content}\n${turn.content}`;
    else merged.push({ ...turn });
  }
  while (merged[0]?.role === "assistant") merged.shift();
  return merged;
}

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
  rememberClient(request);
  const body = (await request.json().catch(() => null)) as {
    mode?: string;
    messages?: unknown;
    name?: string;
    idea?: string;
    tone?: string;
    existing?: string;
    publish?: boolean;
  } | null;

  if (!body) return NextResponse.json({ error: "Missing request." }, { status: 400 });

  return withSession(async (session) => {
  const creds = credentials(session.data);
  const call = { provider: creds.provider, apiKey: creds.apiKey, model: creds.model };
  if (!call.apiKey) {
    return NextResponse.json(
      { error: "Add an API key for this model in Account. X does not need to be connected." },
      { status: 400 },
    );
  }

  try {
    if (body.mode === "translate") {
      const text = (body as { text?: string }).text?.trim().slice(0, 800) || "";
      const target = (body as { target?: string }).target === "Swahili" ? "Swahili" : "Filipino";
      const source = ((body as { source?: string }).source || "the original language").slice(0, 40);
      if (!text) return NextResponse.json({ error: "There was no speech to translate." }, { status: 400 });
      const translated = (await completeChat(call, [
        { role: "system", content: `Translate the user's words from ${source} into ${target}. Keep names and punctuation. Return only the translation.` },
        { role: "user", content: text },
      ])).replace(/\s+/g, " ").trim().slice(0, 800);
      if (!translated) return NextResponse.json({ error: "The translation was empty." }, { status: 502 });
      return NextResponse.json({ text: translated });
    }

    if (body.mode === "chat") {
      const turns = asTurns(body.messages);
      if (!turns) return NextResponse.json({ error: "Send a conversation to continue." }, { status: 400 });
      const stream = await streamChat(call, turns);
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

    if (body.mode === "standin") {
      const name = (body.name || "").trim().slice(0, 24);
      if (!name || /[\u0000-\u001f]/.test(name)) {
        return NextResponse.json({ error: "Choose a username before the model can reply." }, { status: 400 });
      }
      const turns = asTurns(body.messages);
      const conversation = turns ? alternate(turns) : null;
      if (!conversation?.length || conversation[conversation.length - 1]?.role !== "user") {
        return NextResponse.json({ error: "Send the chat so far before asking for a reply." }, { status: 400 });
      }
      const text = cleanStandIn(
        await completeChat(call, [{ role: "system", content: standInPrompt(name) }, ...conversation]),
        name,
      );
      if (!text) return NextResponse.json({ error: "The model returned an empty reply." }, { status: 502 });
      bump(session.data, "replies");
      await session.save(session.data);
      return NextResponse.json({ text });
    }

    if (body.mode === "draft") {
      const idea = (body.idea || "").trim().slice(0, 2000);
      const existing = (body.existing || "").trim().slice(0, 4000);
      const tone = TONES.has(body.tone || "") ? (body.tone as string) : "plain";
      if (!idea && !existing) {
        return NextResponse.json({ error: "Give the model an idea, or a draft to refine." }, { status: 400 });
      }
      const text = cleanPost(await completeChat(call, draftMessages(idea, tone, existing)));
      if (!text) return NextResponse.json({ error: "The model returned an empty post." }, { status: 502 });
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
        return NextResponse.json({ text, post: null, postError: creds.secrets.reduce((text, secret) => scrub(text, secret), postError) });
      }
    }

    return NextResponse.json({ error: "Unknown Grok mode." }, { status: 400 });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "The model failed.";
    const message = creds.secrets.reduce(
      (text, secret) => scrub(text, secret),
      raw === "fetch failed" ? "Could not reach that model. Check your connection and API key." : raw,
    );
    const status = error instanceof GrokError || error instanceof XError ? error.status : 502;
    return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 502 });
  }
  });
}
