import { NextResponse } from "next/server";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

type Place = { name: string; detail: string; lat: number; lon: number };
const memory = new Map<string, { at: number; places: Place[] }>();

function remember(key: string, places: Place[]) {
  if (memory.has(key)) memory.delete(key);
  memory.set(key, { at: Date.now(), places });
  while (memory.size > 200) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

function place(name: string, detail: string, lat: number, lon: number): Place | null {
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name, detail: detail || name, lat, lon };
}

async function fromPhoton(query: string) {
  const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`, {
    headers: { "User-Agent": "SmoothOrion/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as {
    features?: { geometry?: { coordinates?: number[] }; properties?: { name?: string; city?: string; state?: string; country?: string } }[];
  };
  return (payload.features ?? []).flatMap((feature) => {
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    const props = feature.properties ?? {};
    const detail = [props.city, props.state, props.country].filter((part) => part && part !== props.name).join(", ");
    const next = place(props.name || detail, detail, lat, lon);
    return next ? [next] : [];
  });
}

async function fromNominatim(query: string) {
  const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": "SmoothOrion/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as { display_name?: string; lat?: string; lon?: string }[];
  return payload.flatMap((item) => {
    const parts = (item.display_name ?? "").split(",").map((part) => part.trim()).filter(Boolean);
    const next = place(parts[0] ?? "", parts.slice(1, 3).join(", "), Number(item.lat), Number(item.lon));
    return next ? [next] : [];
  });
}

export async function GET(request: Request) {
  const { wantsLocalOnly } = await import("@/lib/airgap");
  if (wantsLocalOnly(request)) return NextResponse.json({ places: [], paused: true });
  if (limited("place", 40, 60_000)) return NextResponse.json({ places: [] }, { status: 429 });
  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80) ?? "";
  if (query.length < 2) return NextResponse.json({ places: [] });
  const key = query.toLowerCase();
  const saved = memory.get(key);
  if (saved && Date.now() - saved.at < 6 * 60 * 60 * 1000) return NextResponse.json({ places: saved.places });
  try {
    const { publicFeeds } = await import("@/lib/feed-engine");
    const packed = await publicFeeds.load({
      id: `place:${key}`,
      ttlMs: 6 * 60 * 60 * 1000,
      staleMs: 12 * 60 * 60 * 1000,
      timeoutMs: 8000,
      fallback: saved?.places ?? [],
      load: async () => {
        const photon = await fromPhoton(query);
        return photon.length ? photon : await fromNominatim(query);
      },
    });
    const places = packed.value;
    remember(key, places);
    return NextResponse.json({ places }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch {
    return NextResponse.json({ places: saved?.places ?? [] });
  }
}
