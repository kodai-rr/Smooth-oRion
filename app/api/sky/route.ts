import { NextResponse } from "next/server";
import { skyFeed } from "@/lib/sky";

export const dynamic = "force-dynamic";

export async function GET() {
  const feed = await skyFeed();
  return NextResponse.json(feed, { headers: { "Cache-Control": "no-store" } });
}
