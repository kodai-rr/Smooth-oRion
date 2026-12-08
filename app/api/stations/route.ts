import { NextResponse } from "next/server";
import { isCatalogId, listChannels, resolveChannel, type CatalogSource } from "@/lib/iptv";

export const dynamic = "force-dynamic";

function sourceOf(value: string | null): CatalogSource {
  if (value === "org" || value === "radio") return value;
  return "free";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = (url.searchParams.get("id") || "").trim();
  if (id) {
    if (!isCatalogId(id)) return NextResponse.json({ error: "Unknown channel." }, { status: 404 });
    const channel = await resolveChannel(id);
    if (!channel) return NextResponse.json({ error: "That channel is not in the public list." }, { status: 404 });
    return NextResponse.json(channel, { headers: { "Cache-Control": "no-store" } });
  }
  const list = await listChannels(sourceOf(url.searchParams.get("source")), {
    q: url.searchParams.get("q") || "",
    group: url.searchParams.get("group") || "",
    offset: Number(url.searchParams.get("offset") || "0"),
    limit: Number(url.searchParams.get("limit") || "48"),
  });
  return NextResponse.json(list, { headers: { "Cache-Control": "no-store" } });
}
