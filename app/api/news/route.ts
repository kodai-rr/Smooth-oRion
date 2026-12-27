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
    if (cached && Date.now() - cached.at < 60_000) {
      return NextResponse.json(cached.news, { headers: { "Cache-Control": "public, max-age=20" } });
    }
    const news = await loadHeadlines();
    cached = { at: Date.now(), news };
    return NextResponse.json(news, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
