import { NextResponse } from "next/server";
import { allowedGifUrl, GIF_BYTES } from "@/lib/reaction";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

type GifHit = { url: string; label: string; source: string };

const memory = new Map<string, { at: number; gifs: GifHit[] }>();
const BLOCKED = /porn|xxx|nsfw|nude|erotic|sex/i;

function remember(key: string, gifs: GifHit[]) {
  memory.set(key, { at: Date.now(), gifs });
  while (memory.size > 40) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

function keep(url: string, label: string, source: string, size = 0): GifHit | null {
  if (BLOCKED.test(label) || BLOCKED.test(url)) return null;
  if (size > GIF_BYTES) return null;
  const clean = allowedGifUrl(url.split("?")[0]);
  if (!clean) return null;
  return { url: clean, label: label.replace(/^File:/, "").replace(/\.gif$/i, "").slice(0, 60), source };
}

async function fromCommons(query: string) {
  const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrnamespace", "6");
  endpoint.searchParams.set("gsrsearch", `${query} filemime:image/gif`);
  endpoint.searchParams.set("gsrlimit", "12");
  endpoint.searchParams.set("prop", "imageinfo");
  endpoint.searchParams.set("iiprop", "url|mime|size");
  endpoint.searchParams.set("format", "json");
  const response = await fetch(endpoint, {
    headers: { "User-Agent": "SmoothOrion/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as {
    query?: { pages?: Record<string, { title?: string; imageinfo?: { url?: string; mime?: string; size?: number }[] }> };
  };
  return Object.values(payload.query?.pages ?? {}).flatMap((page) => {
    const info = page.imageinfo?.[0];
    if (!info?.url || info.mime !== "image/gif") return [];
    const hit = keep(info.url, page.title || "GIF", "Wikimedia", info.size || 0);
    return hit ? [hit] : [];
  });
}

async function fromOpenverse(query: string) {
  const endpoint = new URL("https://api.openverse.org/v1/images/");
  endpoint.searchParams.set("q", query);
  endpoint.searchParams.set("extension", "gif");
  endpoint.searchParams.set("page_size", "8");
  const response = await fetch(endpoint, {
    headers: { "User-Agent": "SmoothOrion/1.0" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as { results?: { url?: string; title?: string; source?: string; filesize?: number }[] };
  return (payload.results ?? []).flatMap((item) => {
    const hit = keep(item.url || "", item.title || "GIF", item.source || "Openverse", item.filesize || 0);
    return hit ? [hit] : [];
  });
}

export async function GET(request: Request) {
  if (limited("reactions", 40, 60_000)) return NextResponse.json({ gifs: [] }, { status: 429 });
  const query = new URL(request.url).searchParams.get("q")?.trim().replace(/\s+/g, " ").slice(0, 40) || "reaction";
  if (BLOCKED.test(query)) return NextResponse.json({ gifs: [] });
  const cached = memory.get(query);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
    return NextResponse.json({ gifs: cached.gifs });
  }
  const batches = await Promise.all([fromCommons(query).catch(() => []), fromOpenverse(query).catch(() => [])]);
  const seen = new Set<string>();
  const gifs = batches.flat().filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  }).slice(0, 18);
  remember(query, gifs);
  return NextResponse.json({ gifs }, { headers: { "Cache-Control": "no-store" } });
}
