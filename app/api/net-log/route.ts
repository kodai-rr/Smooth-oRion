import { NextResponse } from "next/server";
import { recentTraces } from "@/lib/net-log";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ traces: recentTraces() }, { headers: { "Cache-Control": "no-store" } });
}
