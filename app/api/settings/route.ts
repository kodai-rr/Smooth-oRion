import { NextResponse } from "next/server";
import { originFrom, present, rotateSession, withSession } from "@/lib/session";
import { safeSecret } from "@/lib/security";

export const dynamic = "force-dynamic";

type SettingsBody = {
  xaiApiKey?: string | null;
  xClientId?: string | null;
  xClientSecret?: string | null;
  model?: string | null;
  spotifyClientId?: string | null;
  spotifyClientSecret?: string | null;
};

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as SettingsBody | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Send the keys as JSON." }, { status: 400 });
  }

  return withSession(async (session) => {
    const data = session.data;
    const previousKey = data.xaiApiKey;

    if (body.xaiApiKey === null) delete data.xaiApiKey;
    else if (body.xaiApiKey !== undefined) {
      const key = safeSecret(body.xaiApiKey, 300);
      if (key) data.xaiApiKey = key;
    }

    if (body.xClientId === null) delete data.xClientId;
    else if (body.xClientId !== undefined) {
      const id = safeSecret(body.xClientId, 200);
      if (id) data.xClientId = id;
    }

    if (body.xClientSecret === null) delete data.xClientSecret;
    else if (body.xClientSecret !== undefined) {
      const secret = safeSecret(body.xClientSecret, 300);
      if (secret) data.xClientSecret = secret;
    }

    if (body.model === null) delete data.model;
    else if (body.model !== undefined) {
      const model = safeSecret(body.model, 80);
      if (model) data.model = model;
    }

    if (body.spotifyClientId === null) delete data.spotifyClientId;
    else if (body.spotifyClientId !== undefined) {
      const id = safeSecret(body.spotifyClientId, 200);
      if (id) data.spotifyClientId = id;
    }

    if (body.spotifyClientSecret === null) delete data.spotifyClientSecret;
    else if (body.spotifyClientSecret !== undefined) {
      const secret = safeSecret(body.spotifyClientSecret, 300);
      if (secret) data.spotifyClientSecret = secret;
    }

    if (data.xaiApiKey && data.xaiApiKey !== previousKey) await rotateSession(data);
    else await session.save(data);

    return NextResponse.json(present(data, originFrom(request)), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
