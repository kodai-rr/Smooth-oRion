import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { safetyPicture } from "@/lib/safety-feed";
import { baselinePicture } from "@/lib/safety-zones";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) {
    return NextResponse.json(baselinePicture(["Local-only mode is on. Showing the built-in public regional baseline."]), {
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (limited("safety", 30, 60_000)) {
    return NextResponse.json({ error: "Too many requests. Wait a minute.", ...baselinePicture() }, { status: 429 });
  }
  try {
    const picture = await safetyPicture(false);
    return NextResponse.json(picture, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(baselinePicture(["Live safety feeds could not be reached. Showing the built-in public regional baseline."]), {
      headers: { "Cache-Control": "no-store" },
    });
  }
}
