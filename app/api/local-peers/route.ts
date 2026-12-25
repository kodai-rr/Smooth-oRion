import { localPeerUrls } from "@/lib/local-signal-server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(localPeerUrls());
}
