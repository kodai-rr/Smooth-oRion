import { NextResponse } from "next/server";
import { loadHeadlines } from "@/lib/news";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  if (limited("news", 30, 60_000)) return NextResponse.json({ headlines: [] }, { status: 429, headers: { "Cache-Control": "no-store" } });
  try {
    const headlines = await loadHeadlines();
    return NextResponse.json({ headlines }, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch {
    return NextResponse.json({ headlines: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
