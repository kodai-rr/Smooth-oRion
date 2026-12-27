import { NextResponse } from "next/server";
import { wantsLocalOnly } from "@/lib/airgap";
import { nuclearPicture } from "@/lib/nuclear-feed";
import { baselineNuclearPicture } from "@/lib/nuclear-risk";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (wantsLocalOnly(request)) {
    return NextResponse.json(baselineNuclearPicture(["Local-only mode is on. Showing the built-in public nuclear-risk model and bunker baseline."]), {
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (limited("nuclear", 24, 60_000)) {
    return NextResponse.json({ error: "Too many requests. Wait a minute.", ...baselineNuclearPicture() }, { status: 429 });
  }
  const url = new URL(request.url);
  try {
    const { publicFeeds } = await import("@/lib/feed-engine");
    const packed = await publicFeeds.load({
      id: `nuclear:picture:${url.searchParams.get("south") || ""}:${url.searchParams.get("west") || ""}:${url.searchParams.get("north") || ""}:${url.searchParams.get("east") || ""}`,
      ttlMs: 10 * 60_000,
      staleMs: 30 * 60_000,
      timeoutMs: 14_000,
      fallback: baselineNuclearPicture(["Nuclear overlay feeds timed out. Showing the built-in public baseline."]),
      load: () => nuclearPicture({
        south: Number(url.searchParams.get("south")),
        west: Number(url.searchParams.get("west")),
        north: Number(url.searchParams.get("north")),
        east: Number(url.searchParams.get("east")),
      }),
    });
    return NextResponse.json(packed.value, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(baselineNuclearPicture(["Nuclear overlay feeds could not be reached. Showing the built-in public baseline."]), {
      headers: { "Cache-Control": "no-store" },
    });
  }
}
