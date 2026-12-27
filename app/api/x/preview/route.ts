import { NextResponse } from "next/server";
import { limited } from "@/lib/security";
import { oembedUrl, postStatusUrl, previewFromOembed } from "@/lib/x-share";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const post = postStatusUrl(url.searchParams.get("url") || "");
  const endpoint = post ? oembedUrl(post) : null;
  if (!post || !endpoint) {
    return NextResponse.json({ error: "Paste a public X post link." }, { status: 400 });
  }
  if (limited(`x-preview:${post}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many previews. Wait a minute." }, { status: 429 });
  }
  try {
    const response = await fetch(endpoint, { redirect: "follow", signal: AbortSignal.timeout(10_000) });
    if (response.status === 404) {
      return NextResponse.json({ error: "That post is not public." }, { status: 404 });
    }
    if (!response.ok) {
      return NextResponse.json({ error: "X did not return a preview." }, { status: 502 });
    }
    const preview = previewFromOembed(await response.json().catch(() => null), post);
    if (!preview) return NextResponse.json({ error: "That preview did not include the post." }, { status: 502 });
    return NextResponse.json({ preview }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The X preview could not be loaded." }, { status: 502 });
  }
}
