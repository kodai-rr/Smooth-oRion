import { NextResponse } from "next/server";
import { rememberClient, withSession } from "../../../lib/session";
import { captionFromAudio, captionKeys, captionLangId } from "../../../lib/captions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  rememberClient(request);
  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  const lang = captionLangId(String(form?.get("lang") || ""));
  if (!(file instanceof Blob) || file.size < 800 || file.size > 500_000) {
    return NextResponse.json({ error: "That clip is the wrong size." }, { status: 400 });
  }
  return withSession(async (session) => {
    try {
      const text = await captionFromAudio(captionKeys(session.data, (name) => process.env[name]?.trim() || ""), new Uint8Array(await file.arrayBuffer()), file.type || "audio/webm", lang);
      return NextResponse.json({ text });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Captions failed.";
      const status = message.includes("key in Account") ? 400 : 502;
      return NextResponse.json({ error: message }, { status });
    }
  });
}
