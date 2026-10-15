import { NextResponse } from "next/server";
import { getSession, originFrom, present } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  delete session.data.spotify;
  delete session.data.spotifyOauth;
  await session.save(session.data);
  return NextResponse.json(present(session.data, originFrom(request)));
}
