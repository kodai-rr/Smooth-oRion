import { NextResponse } from "next/server";
import { credentials, originFrom, sessionCookie, withSession } from "@/lib/session";
import { authorizeUrl, pkcePair } from "@/lib/x";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = originFrom(request);
  return withSession(async (session) => {
    const creds = credentials(session.data);

    if (!creds.xClientId) {
      return NextResponse.redirect(`${origin}/?view=account&error=x_client`);
    }

    const { verifier, challenge, state } = pkcePair();
    session.data.oauth = { verifier, state };
    await session.save(session.data);

    const url = authorizeUrl(creds.xClientId, `${origin}/api/x/callback`, challenge, state);
    const response = NextResponse.redirect(url);
    const cookie = sessionCookie(session.id);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  });
}
