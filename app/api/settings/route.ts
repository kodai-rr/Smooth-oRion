import { NextResponse } from "next/server";
import { originFrom, present, rotateSession, withSession } from "@/lib/session";
import { crossSite, limited, safeSecret } from "@/lib/security";
import { PROVIDER_IDS, safeModel, safeProvider, type ProviderId } from "@/lib/models";

export const dynamic = "force-dynamic";

type SettingsBody = {
  xaiApiKey?: string | null;
  xClientId?: string | null;
  xClientSecret?: string | null;
  model?: string | null;
  provider?: string | null;
  providerKey?: string | null;
  spotifyClientId?: string | null;
  spotifyClientSecret?: string | null;
};

export async function POST(request: Request) {
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as SettingsBody | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Send the keys as JSON." }, { status: 400 });
  }

  return withSession(async (session) => {
    if (limited(`settings:${session.id}`, 20, 60_000)) {
      return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
    }
    const data = session.data;
    const previousKeys = JSON.stringify({ xai: data.xaiApiKey || "", rest: data.providerKeys || {} });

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

    if (body.provider === null) delete data.provider;
    else if (body.provider !== undefined) data.provider = safeProvider(body.provider);

    const provider = safeProvider(data.provider) as ProviderId;
    if (body.model === null) delete data.model;
    else if (body.model !== undefined) data.model = safeModel(body.model, provider);

    if (body.providerKey === null) {
      if (provider === "xai") delete data.xaiApiKey;
      else if (data.providerKeys) {
        delete data.providerKeys[provider];
        if (!Object.keys(data.providerKeys).length) delete data.providerKeys;
      }
    } else if (body.providerKey !== undefined && (PROVIDER_IDS as readonly string[]).includes(provider)) {
      const key = safeSecret(body.providerKey, 400);
      if (key) {
        if (provider === "xai") data.xaiApiKey = key;
        else data.providerKeys = { ...data.providerKeys, [provider]: key };
      }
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

    const nextKeys = JSON.stringify({ xai: data.xaiApiKey || "", rest: data.providerKeys || {} });
    if (nextKeys !== previousKeys && (data.xaiApiKey || data.providerKeys)) await rotateSession(data);
    else await session.save(data);

    return NextResponse.json(present(data, originFrom(request)), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
