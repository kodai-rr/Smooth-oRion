import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { skyFeed } from "@/lib/sky";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) return NextResponse.json({ error: "Local-only mode is on." }, { headers: { "Cache-Control": "no-store" } });
  const { publicFeeds } = await import("@/lib/feed-engine");
  const packed = await publicFeeds.load({
    id: "sky:feed",
    ttlMs: 15 * 60_000,
    staleMs: 60 * 60_000,
    timeoutMs: 12_000,
    fallback: { at: Date.now(), comets: [], approaches: [], telescopes: [], note: "Sky feeds fell back to the local empty picture." },
    load: () => skyFeed(),
  });
  return NextResponse.json(packed.value, { headers: { "Cache-Control": "no-store" } });
}
