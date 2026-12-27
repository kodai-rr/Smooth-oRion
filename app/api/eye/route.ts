import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { eyePicture } from "@/lib/eye";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) return NextResponse.json({ error: "Local-only mode is on.", markers: [], counts: {}, notes: ["Local-only mode paused the sky picture."] }, { headers: { "Cache-Control": "no-store" } });
  if (limited("eye", 40, 60_000)) return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  const box = new URL(request.url).searchParams.get("box");
  const picture = await eyePicture(box);
  return NextResponse.json(picture, {
    headers: { "Cache-Control": "no-store" },
  });
}
