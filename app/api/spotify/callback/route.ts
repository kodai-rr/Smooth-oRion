import { NextResponse } from "next/server";
import { credentials, originFrom, withSession } from "@/lib/session";
import { safeEqual } from "@/lib/security";
import { exchangeCode, fetchProfile } from "@/lib/spotify";

export const dynamic = "force-dynamic";

function back(origin: string, error: string, message?: string) {
  const url = new URL(origin);
  url.searchParams.set("view", "dashboard");
  url.searchParams.set("error", error);
  if (message) url.searchParams.set("m", message.slice(0, 180));
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const origin = originFrom(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) return back(origin, "spotify_denied");

  return withSession(async (session) => {
    const expected = session.data.spotifyOauth;
    if (!code || !state || !expected || !safeEqual(state, expected.state)) return back(origin, "spotify_state");

    try {
      const creds = credentials(session.data);
      const token = await exchangeCode(creds, code, `${origin}/api/spotify/callback`);
      const user = await fetchProfile(token.access_token);
      session.data.spotify = {
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: Date.now() + (token.expires_in || 3600) * 1000,
        user,
      };
      delete session.data.spotifyOauth;
      await session.save(session.data);
      return NextResponse.redirect(`${origin}/?view=dashboard&spotify=1`);
    } catch (error) {
      delete session.data.spotifyOauth;
      await session.save(session.data);
      const message = error instanceof Error ? error.message : "Spotify login failed.";
      return back(origin, "spotify_token", message);
    }
  });
}
