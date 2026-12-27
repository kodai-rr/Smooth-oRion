import { NextResponse } from "next/server";
import { originFrom, sessionCookie, withSession } from "@/lib/session";
import { googleAuthorizeUrl, googleCallbackPath, googleClientId, googlePkcePair } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = originFrom(request);
  return withSession(async (session) => {
    const clientId = googleClientId();
    if (!clientId) {
      return NextResponse.redirect(`${origin}/?view=linking&error=google_client`);
    }

    const { verifier, challenge, state, nonce } = googlePkcePair();
    session.data.googleOauth = { verifier, state, nonce };
    await session.save(session.data);

    const url = googleAuthorizeUrl(clientId, `${origin}${googleCallbackPath()}`, challenge, state, nonce);
    const response = NextResponse.redirect(url);
    const cookie = sessionCookie(session.id);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  });
}
