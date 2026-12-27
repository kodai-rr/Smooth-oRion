import { NextResponse } from "next/server";
import { feedHealthSummary } from "@/lib/feed-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(feedHealthSummary(), {
    headers: { "Cache-Control": "no-store" },
  });
}
