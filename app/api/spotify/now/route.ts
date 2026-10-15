import { NextResponse } from "next/server";
import { credentials, getSession } from "@/lib/session";
import { fetchNow, fetchRecent, SpotifyError, spotifyToken } from "@/lib/spotify";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session.data.spotify?.accessToken) {
    return NextResponse.json({ connected: false, playing: null, recent: [] });
  }

  try {
    const token = await spotifyToken(session.data, credentials(session.data));
    const [playing, recent] = await Promise.all([fetchNow(token), fetchRecent(token)]);
    await session.save(session.data);
    return NextResponse.json({ connected: true, playing, recent });
  } catch (error) {
    if (error instanceof SpotifyError && error.status === 401) {
      delete session.data.spotify;
    }
    await session.save(session.data);
    const message = error instanceof Error ? error.message : "Could not reach Spotify.";
    return NextResponse.json({ connected: Boolean(session.data.spotify), playing: null, recent: [], error: message }, { status: 200 });
  }
}
