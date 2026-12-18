import { NextResponse } from "next/server";
import { credentials, withSession } from "@/lib/session";
import { rememberClient } from "@/lib/pqc-keyring";
import { crossSite, limited } from "@/lib/security";
import { authorizedToken, createPost, rememberPost, XError } from "@/lib/x";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  rememberClient(request);
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { text?: string } | null;
  const text = body?.text?.trim() ?? "";
  if (!text) return NextResponse.json({ error: "Write something before posting." }, { status: 400 });
  if (text.length > 25000) {
    return NextResponse.json({ error: "That post is longer than X allows." }, { status: 400 });
  }

  return withSession(async (session) => {
    if (limited(`x-post:${session.id}`, 10, 60_000)) {
      return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
    }
    const creds = credentials(session.data);

    try {
      const token = await authorizedToken(session.data, creds);
      const id = await createPost(token, text);
      const post = rememberPost(session.data, id, text);
      await session.save(session.data);
      return NextResponse.json({ post });
    } catch (error) {
      if (error instanceof XError && error.status === 401) {
        delete session.data.x;
        await session.save(session.data);
      }
      const message = error instanceof Error ? error.message : "Could not post to X.";
      const status = error instanceof XError ? error.status : 502;
      return NextResponse.json({ error: message }, { status });
    }
  });
}
