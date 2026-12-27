import { NextResponse } from "next/server";
import { loadHeadlines } from "@/lib/news";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  if (limited("news", 30, 60_000)) {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [] }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const news = await loadHeadlines();
    return NextResponse.json(news, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch {
    return NextResponse.json({ headlines: [], clusters: [], balance: [], sources: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
