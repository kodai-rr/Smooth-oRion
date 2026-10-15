import { NextResponse } from "next/server";
import { getSession, originFrom, present } from "@/lib/session";

export const dynamic = "force-dynamic";

type SettingsBody = {
  xaiApiKey?: string | null;
  xClientId?: string | null;
  xClientSecret?: string | null;
  model?: string | null;
  spotifyClientId?: string | null;
  spotifyClientSecret?: string | null;
};

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return undefined;
  return value.trim().slice(0, max);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as SettingsBody | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Send the keys as JSON." }, { status: 400 });
  }

  const session = await getSession();
  const data = session.data;

  if (body.xaiApiKey === null) delete data.xaiApiKey;
  else if (body.xaiApiKey !== undefined) {
    const key = clean(body.xaiApiKey, 300);
    if (key) data.xaiApiKey = key;
  }

  if (body.xClientId === null) delete data.xClientId;
  else if (body.xClientId !== undefined) {
    const id = clean(body.xClientId, 200);
    if (id) data.xClientId = id;
  }

  if (body.xClientSecret === null) delete data.xClientSecret;
  else if (body.xClientSecret !== undefined) {
    const secret = clean(body.xClientSecret, 300);
    if (secret) data.xClientSecret = secret;
  }

  if (body.model === null) delete data.model;
  else if (body.model !== undefined) {
    const model = clean(body.model, 80);
    if (model) data.model = model;
  }

  if (body.spotifyClientId === null) delete data.spotifyClientId;
  else if (body.spotifyClientId !== undefined) {
    const id = clean(body.spotifyClientId, 200);
    if (id) data.spotifyClientId = id;
  }

  if (body.spotifyClientSecret === null) delete data.spotifyClientSecret;
  else if (body.spotifyClientSecret !== undefined) {
    const secret = clean(body.spotifyClientSecret, 300);
    if (secret) data.spotifyClientSecret = secret;
  }

  await session.save(data);
  return NextResponse.json(present(data, originFrom(request)));
}
