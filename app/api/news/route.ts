import { NextResponse } from "next/server";
import { loadHeadlines } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const headlines = await loadHeadlines();
    return NextResponse.json({ headlines }, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch {
    return NextResponse.json({ headlines: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
