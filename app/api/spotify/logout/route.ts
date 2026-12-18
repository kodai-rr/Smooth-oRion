import { NextResponse } from "next/server";
import { originFrom, present, withSession } from "@/lib/session";
import { crossSite, limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  return withSession(async (session) => {
    if (limited(`spotify-logout:${session.id}`, 10, 60_000)) {
      return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
    }
    delete session.data.spotify;
    delete session.data.spotifyOauth;
    await session.save(session.data);
    return NextResponse.json(present(session.data, originFrom(request)), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
