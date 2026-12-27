import { NextResponse } from "next/server";
import { isCatalogId, listChannels, resolveChannel, type CatalogSource } from "@/lib/iptv";

export const dynamic = "force-dynamic";

function sourceOf(value: string | null): CatalogSource {
  if (value === "org" || value === "radio" || value === "archive" || value === "commons") return value;
  return "free";
}

async function playlistOk(stream: string) {
  try {
    const response = await fetch(stream, {
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: { Range: "bytes=0-512", "User-Agent": "SmoothOrion/1.0" },
    });
    if (!response.ok && response.status !== 206) return false;
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type.startsWith("video/") || type.startsWith("audio/") || type.includes("mp4") || type.includes("webm") || type.includes("ogg")) return true;
    const text = (await response.text()).slice(0, 512);
    return text.includes("#EXTM3U");
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const { wantsLocalOnly } = await import("@/lib/airgap");
  if (wantsLocalOnly(request)) return NextResponse.json({ error: "Local-only mode is on.", channels: [], sections: [], groups: [] }, { headers: { "Cache-Control": "no-store" } });
  const url = new URL(request.url);
  const id = (url.searchParams.get("id") || "").trim();
  if (id) {
    if (!isCatalogId(id)) return NextResponse.json({ error: "Unknown channel." }, { status: 404 });
    const channel = await resolveChannel(id);
    if (!channel) return NextResponse.json({ error: "That channel is not in the public list." }, { status: 404 });
    if (url.searchParams.get("check") === "1") {
      return NextResponse.json({ ...channel, playable: await playlistOk(channel.stream) }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(channel, { headers: { "Cache-Control": "no-store" } });
  }
  const source = sourceOf(url.searchParams.get("source"));
  const { publicFeeds } = await import("@/lib/feed-engine");
  const packed = await publicFeeds.load({
    id: `stations:list:${source}:${url.searchParams.get("q") || ""}:${url.searchParams.get("group") || ""}:${url.searchParams.get("offset") || "0"}:${url.searchParams.get("limit") || "48"}`,
    ttlMs: 60_000,
    staleMs: 10 * 60_000,
    timeoutMs: 10_000,
    fallback: { source, total: 0, groupTotal: 0, groups: [], genres: [], sections: [] },
    load: () => listChannels(source, {
      q: url.searchParams.get("q") || "",
      group: url.searchParams.get("group") || "",
      offset: Number(url.searchParams.get("offset") || "0"),
      limit: Number(url.searchParams.get("limit") || "48"),
    }),
  });
  return NextResponse.json(packed.value, { headers: { "Cache-Control": "no-store" } });
}
