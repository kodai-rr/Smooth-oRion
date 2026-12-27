export type TrackPoint = { lat: number; lon: number };

export type FlightRoute = {
  callsign: string;
  found: boolean;
  label: string;
  airports: { code: string; name: string; lat: number; lon: number }[];
};

const TRAIL_LIMIT = 28;

export function cleanCallsign(value: string) {
  return value.replace(/\s+/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export function appendTrail(history: Map<string, TrackPoint[]>, id: string, point: TrackPoint) {
  const prior = history.get(id) ?? [];
  const last = prior.at(-1);
  if (last && Math.abs(last.lat - point.lat) < 0.0004 && Math.abs(last.lon - point.lon) < 0.0004) return prior;
  const next = [...prior, point].slice(-TRAIL_LIMIT);
  history.set(id, next);
  return next;
}

export function headingPoint(lat: number, lon: number, heading: number, km = 28): TrackPoint {
  const rad = (heading * Math.PI) / 180;
  const dLat = (km / 111) * Math.cos(rad);
  const scale = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLon = (km / (111 * scale)) * Math.sin(rad);
  return { lat: lat + dLat, lon: lon + dLon };
}

export function altitudeBand(meters: number | undefined) {
  if (meters == null || !Number.isFinite(meters)) return "unknown";
  if (meters < 3000) return "low";
  if (meters < 9000) return "mid";
  return "high";
}

export function routeFromStanding(payload: unknown, callsign: string): FlightRoute {
  const clean = cleanCallsign(callsign);
  if (!payload || typeof payload !== "object") {
    return { callsign: clean, found: false, label: "Route airports are not on file for this callsign.", airports: [] };
  }
  const record = payload as { airport_codes?: unknown; _airport_codes_iata?: unknown; _airports?: unknown };
  const rows = Array.isArray(record._airports) ? record._airports : [];
  const airports = rows.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const airport = item as { iata?: unknown; icao?: unknown; name?: unknown; lat?: unknown; lon?: unknown };
    const lat = Number(airport.lat);
    const lon = Number(airport.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const code = String(airport.iata || airport.icao || "").trim();
    if (!code) return [];
    return [{ code, name: String(airport.name || code), lat, lon }];
  });
  if (airports.length < 2) {
    return { callsign: clean, found: false, label: "Route airports are not on file for this callsign.", airports: [] };
  }
  const codes = typeof record._airport_codes_iata === "string" && record._airport_codes_iata
    ? record._airport_codes_iata
    : airports.map((item) => item.code).join("-");
  return { callsign: clean, found: true, label: codes.replace(/-/g, " → "), airports };
}

export function routeLookupUrl(callsign: string) {
  const clean = cleanCallsign(callsign);
  if (clean.length < 2) return null;
  return `https://vrs-standing-data.adsb.lol/routes/${clean.slice(0, 2)}/${clean}.json`;
}
