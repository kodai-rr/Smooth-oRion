export type RoutePoint = { lat: number; lon: number };

export type RouteLayer = "flight" | "military" | "lane" | "launch" | "satellite";

export type RouteTrack = {
  id: string;
  layer: RouteLayer;
  points: RoutePoint[];
  heading?: number;
  speedMs?: number;
  knots?: number;
  periodMin?: number;
  epoch?: number;
  eta?: string;
  hot?: boolean;
};

export const ROUTE_INK: Record<RouteLayer, string> = {
  flight: "#38bdf8",
  military: "#38bdf8",
  lane: "#fb923c",
  launch: "#e879f9",
  satellite: "#a855f7",
};

const EARTH_KM = 6371;

export function toRad(value: number) {
  return (value * Math.PI) / 180;
}

export function haversineKm(from: RoutePoint, to: RoutePoint) {
  const dLat = toRad(to.lat - from.lat);
  const dLon = toRad(to.lon - from.lon);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(from: RoutePoint, to: RoutePoint) {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLon = toRad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function knotsFromMs(speedMs: number) {
  return speedMs / 0.514444;
}

export function msFromKnots(knots: number) {
  return knots * 0.514444;
}

export function formatMinutes(minutes: number) {
  if (!Number.isFinite(minutes) || minutes < 0) return "—";
  if (minutes < 1) return "<1m";
  if (minutes < 90) return `${Math.round(minutes)}m`;
  if (minutes >= 48 * 60) {
    const days = Math.floor(minutes / (24 * 60));
    const hours = Math.round((minutes % (24 * 60)) / 60);
    return hours ? `${days}d ${hours}h` : `${days}d`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function etaMinutes(distanceKm: number, speedMs: number) {
  if (!(distanceKm > 0) || !(speedMs > 1)) return null;
  return (distanceKm * 1000) / speedMs / 60;
}

export function formatEtaBadge(input: {
  minutes?: number | null;
  knots?: number | null;
  kind?: "motion" | "pass" | "launch";
}) {
  const eta = input.minutes == null ? "—" : formatMinutes(input.minutes);
  if (input.minutes == null || !Number.isFinite(input.minutes)) return "";
  if (input.kind === "pass") return `ETA ${eta} · pass`;
  if (input.kind === "launch") return `ETA ${eta} · launch`;
  if (input.knots != null && Number.isFinite(input.knots) && input.knots > 0) {
    return `ETA ${eta} · ${Math.round(input.knots)} kt`;
  }
  return `ETA ${eta}`;
}

export function remainingPathKm(points: RoutePoint[], from?: RoutePoint) {
  if (points.length < 2) return 0;
  let start = 0;
  if (from) {
    let best = Number.POSITIVE_INFINITY;
    for (let index = 0; index < points.length; index += 1) {
      const distance = haversineKm(from, points[index]);
      if (distance < best) {
        best = distance;
        start = index;
      }
    }
  }
  let total = 0;
  for (let index = start; index < points.length - 1; index += 1) {
    total += haversineKm(points[index], points[index + 1]);
  }
  return total;
}

export function nextWaypoint(points: RoutePoint[], from: RoutePoint) {
  if (points.length < 2) return points[0] ?? from;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < points.length; index += 1) {
    const distance = haversineKm(from, points[index]);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return points[Math.min(points.length - 1, best + 1)] ?? points[points.length - 1];
}

export function orbitalPassMinutes(periodMin: number | undefined, epoch: number | undefined, now = Date.now()) {
  if (!periodMin || !epoch || !(periodMin > 0)) return null;
  const span = periodMin * 60_000;
  const elapsed = ((now - epoch) % span + span) % span;
  return ((span - elapsed) / 60_000);
}

export function launchEtaMinutes(netAt: number | undefined, now = Date.now()) {
  if (!netAt || !Number.isFinite(netAt)) return null;
  return Math.max(0, (netAt - now) / 60_000);
}

export function flightEtaLabel(input: {
  from: RoutePoint;
  to?: RoutePoint | null;
  path?: RoutePoint[];
  speedMs?: number;
  knots?: number;
}) {
  const speedMs = input.speedMs && input.speedMs > 1
    ? input.speedMs
    : input.knots && input.knots > 1
      ? msFromKnots(input.knots)
      : 230;
  const knots = input.knots ?? (speedMs ? knotsFromMs(speedMs) : null);
  const distance = input.path && input.path.length > 1
    ? remainingPathKm(input.path, input.from)
    : input.to
      ? haversineKm(input.from, input.to)
      : 0;
  return formatEtaBadge({ minutes: etaMinutes(distance, speedMs), knots, kind: "motion" });
}

export function shipEtaLabel(points: RoutePoint[], from: RoutePoint, knots = 18) {
  const next = nextWaypoint(points, from);
  return formatEtaBadge({
    minutes: etaMinutes(haversineKm(from, next), msFromKnots(knots)),
    knots,
    kind: "motion",
  });
}

export function satelliteEtaLabel(periodMin: number | undefined, epoch: number | undefined, now = Date.now()) {
  return formatEtaBadge({ minutes: orbitalPassMinutes(periodMin, epoch, now), kind: "pass" });
}

export function launchEtaLabel(netAt: number | undefined, now = Date.now()) {
  return formatEtaBadge({ minutes: launchEtaMinutes(netAt, now), kind: "launch" });
}

export function headingPoint(lat: number, lon: number, heading: number, km = 28): RoutePoint {
  const rad = toRad(heading);
  const dLat = (km / 111) * Math.cos(rad);
  const scale = Math.max(0.2, Math.cos(toRad(lat)));
  const dLon = (km / (111 * scale)) * Math.sin(rad);
  return { lat: lat + dLat, lon: lon + dLon };
}

export function launchTrajectory(lat: number, lon: number, heading = 78, km = 140): RoutePoint[] {
  const points: RoutePoint[] = [{ lat, lon }];
  for (let step = 1; step <= 6; step += 1) {
    points.push(headingPoint(lat, lon, heading, (km * step) / 6));
  }
  return points;
}

export function orbitPoints(orbit: [number, number][] | undefined): RoutePoint[] {
  return (orbit ?? []).map(([lat, lon]) => ({ lat, lon }));
}

export function splitAntimeridian(points: RoutePoint[]) {
  const lines: RoutePoint[][] = [];
  let current: RoutePoint[] = [];
  for (const point of points) {
    const previous = current.at(-1);
    if (previous && Math.abs(point.lon - previous.lon) > 180) {
      if (current.length > 1) lines.push(current);
      current = [point];
      continue;
    }
    current.push(point);
  }
  if (current.length > 1) lines.push(current);
  return lines;
}
