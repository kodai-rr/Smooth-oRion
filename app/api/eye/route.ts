import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { eyePicture } from "@/lib/eye";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) return NextResponse.json({ error: "Local-only mode is on.", markers: [], counts: {}, notes: ["Local-only mode paused the sky picture."] }, { headers: { "Cache-Control": "no-store" } });
  if (limited("eye", 40, 60_000)) return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  const box = new URL(request.url).searchParams.get("box");
  const { publicFeeds } = await import("@/lib/feed-engine");
  const packed = await publicFeeds.load({
    id: `eye:picture:${box || "atlantic"}`,
    ttlMs: 12_000,
    staleMs: 60_000,
    timeoutMs: 10_000,
    fallback: { box: box || "atlantic", label: "Signals", at: Date.now(), markers: [], counts: { flight: 0, military: 0, satellite: 0, quake: 0, storm: 0, launch: 0, event: 0 }, notes: ["Live sky feeds fell back to an empty local picture."] },
    load: () => eyePicture(box),
  });
  return NextResponse.json(packed.value, {
    headers: { "Cache-Control": "no-store" },
  });
}
