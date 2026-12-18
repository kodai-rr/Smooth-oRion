import { localPeerUrls, startLocalSignal } from "@/lib/local-signal-server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  startLocalSignal();
  return NextResponse.json(localPeerUrls());
}
