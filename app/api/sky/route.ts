import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { skyFeed } from "@/lib/sky";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) return NextResponse.json({ error: "Local-only mode is on." }, { headers: { "Cache-Control": "no-store" } });
  const feed = await skyFeed();
  return NextResponse.json(feed, { headers: { "Cache-Control": "no-store" } });
}
