import { NextResponse } from "next/server";
import { originFrom, present, withSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return withSession(async (session) => {
    delete session.data.spotify;
    delete session.data.spotifyOauth;
    await session.save(session.data);
    return NextResponse.json(present(session.data, originFrom(request)), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
