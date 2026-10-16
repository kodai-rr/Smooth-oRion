import { NextResponse } from "next/server";
import { credentials, originFrom, sessionCookie, withSession } from "@/lib/session";
import { authorizeUrl, spotifyState } from "@/lib/spotify";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = originFrom(request);
  return withSession(async (session) => {
    const creds = credentials(session.data);

    if (!creds.spotifyClientId || !creds.spotifyClientSecret) {
      return NextResponse.redirect(`${origin}/?view=account&error=spotify_client`);
    }

    const state = spotifyState();
    session.data.spotifyOauth = { state };
    await session.save(session.data);

    const response = NextResponse.redirect(authorizeUrl(creds.spotifyClientId, `${origin}/api/spotify/callback`, state));
    const cookie = sessionCookie(session.id);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  });
}
