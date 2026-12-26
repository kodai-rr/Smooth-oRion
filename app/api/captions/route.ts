import { NextResponse } from "next/server";
import { withSession } from "../../../lib/session";
import { rememberClient } from "../../../lib/pqc-keyring";
import { captionFromAudio, captionKeys } from "../../../lib/captions";
import { crossSite, limited } from "../../../lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  rememberClient(request);
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  const lang = String(form?.get("lang") || "orig");
  if (!(file instanceof Blob) || file.size < 800 || file.size > 500_000) {
    return NextResponse.json({ error: "That clip is the wrong size." }, { status: 400 });
  }
  return withSession(async (session) => {
    if (limited(`captions:${session.id}`, 20, 60_000)) {
      return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
    }
    try {
      const line = await captionFromAudio(captionKeys(session.data, (name) => process.env[name]?.trim() || ""), new Uint8Array(await file.arrayBuffer()), file.type || "audio/webm", lang);
      return NextResponse.json(line);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Captions failed.";
      const status = message.includes("key in Preferences") ? 400 : 502;
      return NextResponse.json({ error: message }, { status });
    }
  });
}
