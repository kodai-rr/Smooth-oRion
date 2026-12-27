import { NextResponse } from "next/server";
import { cleanCallsign, routeFromStanding, routeLookupUrl } from "@/lib/flight-track";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; route: ReturnType<typeof routeFromStanding> }>();

export async function GET(request: Request) {
  if (limited("flight-route", 30, 60_000)) {
    return NextResponse.json({ error: "Too many route lookups. Wait a minute." }, { status: 429 });
  }
  const callsign = cleanCallsign(new URL(request.url).searchParams.get("callsign") || "");
  const url = routeLookupUrl(callsign);
  if (!url) return NextResponse.json(routeFromStanding(null, callsign));
  const hit = cache.get(callsign);
  if (hit && Date.now() - hit.at < 30 * 60_000) return NextResponse.json(hit.route);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { Accept: "application/json" }, cache: "no-store" });
    const route = response.ok ? routeFromStanding(await response.json().catch(() => null), callsign) : routeFromStanding(null, callsign);
    cache.set(callsign, { at: Date.now(), route });
    return NextResponse.json(route, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(routeFromStanding(null, callsign));
  }
}
