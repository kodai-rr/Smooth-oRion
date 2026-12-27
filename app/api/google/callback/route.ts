import { NextResponse } from "next/server";
import { originFrom, withSession } from "@/lib/session";
import { exchangeGoogleCode, linkedGoogleAccount } from "@/lib/google";
import { googleCallbackPath, googleStateOk } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

function back(origin: string, error: string, message?: string) {
  const url = new URL(origin);
  url.searchParams.set("view", "linking");
  url.searchParams.set("error", error);
  if (message) url.searchParams.set("m", message.slice(0, 180));
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const origin = originFrom(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) return back(origin, "google_denied");

  return withSession(async (session) => {
    const expected = session.data.googleOauth;
    if (!code || !googleStateOk(expected, state) || !expected?.verifier || !expected.nonce) {
      return back(origin, "google_state");
    }

    try {
      const token = await exchangeGoogleCode(code, expected.verifier, `${origin}${googleCallbackPath()}`);
      const linked = await linkedGoogleAccount(token.id_token || "", expected.nonce, token.access_token);
      session.data.google = {
        ...linked.account,
        accessToken: linked.accessToken,
      };
      delete session.data.googleOauth;
      await session.save(session.data);
      return NextResponse.redirect(`${origin}/?view=linking&google=1`);
    } catch (error) {
      delete session.data.googleOauth;
      await session.save(session.data);
      const message = error instanceof Error ? error.message : "Google login failed.";
      return back(origin, "google_token", message);
    }
  });
}
