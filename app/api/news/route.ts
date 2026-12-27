import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { loadHeadlines } from "@/lib/news";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

let cached: { at: number; news: Awaited<ReturnType<typeof loadHeadlines>> } | null = null;

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [], paused: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (limited("news", 30, 60_000)) {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [] }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const { publicFeeds } = await import("@/lib/feed-engine");
    const packed = await publicFeeds.load({
      id: "news:picture",
      ttlMs: 60_000,
      staleMs: 5 * 60_000,
      timeoutMs: 12_000,
      fallback: cached?.news ?? { headlines: [], clusters: [], balance: [], sources: [] },
      load: () => loadHeadlines(),
    });
    cached = { at: Date.now(), news: packed.value };
    return NextResponse.json(packed.value, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
