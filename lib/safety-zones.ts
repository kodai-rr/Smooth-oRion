export type DangerLevel = "safe" | "caution" | "danger";
export type DangerCause =
  | "armed-conflict"
  | "civil-unrest"
  | "seismic"
  | "severe-storm"
  | "volcanic"
  | "safe-baseline";
export type SafetyAnimation = "radar" | "seismic" | "vortex" | "halo" | "none";
export type SafetyCue = "conflict" | "seismic" | "caution" | "safe";

export type SafetyZone = {
  id: string;
  name: string;
  level: DangerLevel;
  cause: DangerCause;
  summary: string;
  updatedAt: number;
  source: string;
  lat: number;
  lon: number;
  ring: [number, number][];
  live?: boolean;
};

export type SafetyPicture = {
  at: number;
  zones: SafetyZone[];
  notes: string[];
  sources: string[];
};

export type SafetyAlert = {
  zoneId: string;
  name: string;
  level: DangerLevel;
  cause: DangerCause;
  live: boolean;
  at: number;
};

export const DANGER_COLOR: Record<DangerLevel, string> = {
  safe: "#22c55e",
  caution: "#f59e0b",
  danger: "#ef4444",
};

export const CAUSE_LABEL: Record<DangerCause, string> = {
  "armed-conflict": "Armed Conflict",
  "civil-unrest": "Civil Unrest",
  seismic: "Seismic Activity",
  "severe-storm": "Severe Storm",
  volcanic: "Volcanic Activity",
  "safe-baseline": "Safe Baseline",
};

export const LEVEL_LABEL: Record<DangerLevel, string> = {
  safe: "Safe / low risk",
  caution: "Exercise caution",
  danger: "High danger",
};

const LEVEL_RANK: Record<DangerLevel, number> = { safe: 0, caution: 1, danger: 2 };
const ALERT_MS = 8000;
const BASELINE_AT = Date.UTC(2026, 11, 1);
const BASELINE_SOURCE = "Built-in public regional baseline";

export function dangerColor(level: DangerLevel) {
  return DANGER_COLOR[level];
}

export function causeLabel(cause: DangerCause) {
  return CAUSE_LABEL[cause];
}

export function classifyQuake(magnitude: number): DangerLevel {
  if (magnitude >= 6) return "danger";
  if (magnitude >= 4.5) return "caution";
  return "safe";
}

export function classifyStorm(kind: string, windKt = 0): DangerLevel {
  const text = kind.toLowerCase();
  if (/hurricane|typhoon|cyclone|major/.test(text) || windKt >= 64) return "danger";
  if (/storm|depression|disturbance/.test(text) || windKt >= 34) return "caution";
  return windKt > 0 ? "caution" : "caution";
}

export function classifyVolcano(alert: string, color = ""): DangerLevel {
  const text = `${alert} ${color}`.toLowerCase();
  if (/warning|watch|red|orange/.test(text)) return "danger";
  if (/advisory|yellow/.test(text)) return "caution";
  return "caution";
}

export function classifyGdelt(rootCode: string, quadClass: string, goldstein: number): { level: DangerLevel; cause: DangerCause } | null {
  const root = rootCode.trim();
  if (root === "18" || root === "19" || root === "20" || (quadClass === "4" && goldstein <= -7)) {
    return { level: "danger", cause: "armed-conflict" };
  }
  if (root === "14" || root === "17" || quadClass === "3") {
    return { level: "caution", cause: "civil-unrest" };
  }
  return null;
}

export function classifyReliefCause(text: string): { level: DangerLevel; cause: DangerCause } {
  const value = text.toLowerCase();
  if (/conflict|war|armed|attack|violence/.test(value)) return { level: "danger", cause: "armed-conflict" };
  if (/unrest|protest|riot/.test(value)) return { level: "caution", cause: "civil-unrest" };
  if (/volcan/.test(value)) return { level: "danger", cause: "volcanic" };
  if (/earthquake|seismic|tsunami/.test(value)) return { level: "danger", cause: "seismic" };
  if (/storm|cyclone|hurricane|typhoon|flood/.test(value)) return { level: "caution", cause: "severe-storm" };
  return { level: "caution", cause: "civil-unrest" };
}

export function animationForCause(cause: DangerCause, level: DangerLevel): SafetyAnimation {
  if (level === "safe" || cause === "safe-baseline") return "none";
  if (cause === "armed-conflict" || (level === "danger" && cause === "civil-unrest")) return "radar";
  if (cause === "seismic" || cause === "volcanic") return "seismic";
  if (cause === "severe-storm") return "vortex";
  return "halo";
}

export function cueForZone(zone: Pick<SafetyZone, "cause" | "level">): SafetyCue {
  if (zone.level === "safe" || zone.cause === "safe-baseline") return "safe";
  if (zone.cause === "armed-conflict" || (zone.level === "danger" && zone.cause === "civil-unrest")) return "conflict";
  if (zone.cause === "seismic" || zone.cause === "volcanic") return "seismic";
  return "caution";
}

function clampLat(lat: number) {
  return Math.max(-85, Math.min(85, lat));
}

function wrapLon(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function seedFromId(id: string) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 2 ** 32;
}

export function organicAura(
  lat: number,
  lon: number,
  radiusLatDeg: number,
  radiusLonDeg: number,
  seed = 0,
  steps = 64,
): [number, number][] {
  const ring: [number, number][] = [];
  const phase = seed * Math.PI * 2;
  const latSpan = Math.max(0.12, radiusLatDeg);
  const lonSpan = Math.max(0.12, radiusLonDeg);
  for (let step = 0; step <= steps; step += 1) {
    const angle = (step / steps) * Math.PI * 2;
    const wobble = 1
      + 0.072 * Math.sin(3 * angle + phase)
      + 0.046 * Math.cos(5 * angle + phase * 1.7)
      + 0.028 * Math.sin(7 * angle - phase * 0.55)
      + 0.016 * Math.cos(2 * angle + phase * 0.4);
    ring.push([
      wrapLon(lon + Math.cos(angle) * lonSpan * wobble),
      clampLat(lat + Math.sin(angle) * latSpan * wobble),
    ]);
  }
  return ring;
}

export function circleRing(lat: number, lon: number, radiusKm: number, steps = 56): [number, number][] {
  const latRad = (lat * Math.PI) / 180;
  const dLat = radiusKm / 110.574;
  const dLon = radiusKm / Math.max(20, 111.32 * Math.cos(latRad));
  return organicAura(lat, lon, dLat, dLon, seedFromId(`${lat.toFixed(3)}:${lon.toFixed(3)}:${radiusKm}`), steps);
}

export function boxRing(west: number, south: number, east: number, north: number): [number, number][] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

export function regionAura(west: number, south: number, east: number, north: number, seed = 0): [number, number][] {
  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  const radiusLat = Math.max(0.16, ((north - south) / 2) * 0.98);
  const radiusLon = Math.max(0.16, ((east - west) / 2) * 0.98);
  return organicAura(lat, lon, radiusLat, radiusLon, seed, 72);
}

export function scaleRing(ring: [number, number][], factor: number, lat: number, lon: number): [number, number][] {
  if (!ring.length) return ring;
  const scaled = ring.map(([x, y]) => [
    wrapLon(lon + (x - lon) * factor),
    clampLat(lat + (y - lat) * factor),
  ] as [number, number]);
  const first = scaled[0];
  const last = scaled[scaled.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) scaled.push([first[0], first[1]]);
  return scaled;
}

function zone(
  id: string,
  name: string,
  level: DangerLevel,
  cause: DangerCause,
  summary: string,
  lat: number,
  lon: number,
  ring: [number, number][],
  source = BASELINE_SOURCE,
  live = false,
  updatedAt = BASELINE_AT,
): SafetyZone {
  return { id, name, level, cause, summary, updatedAt, source, lat, lon, ring, live };
}

export function baselineZones(): SafetyZone[] {
  return [
    zone("base-iceland", "Iceland", "safe", "safe-baseline", "Built-in low-risk regional baseline for Iceland. Live hazard feeds can still raise a local alert.", 64.9, -18.6, regionAura(-24.6, 63.2, -13.2, 66.6, seedFromId("base-iceland"))),
    zone("base-canada", "Canada", "safe", "safe-baseline", "Built-in low-risk regional baseline for Canada. This is a standing public reference, not a live advisory.", 56.1, -96.8, regionAura(-128, 49.2, -66, 70, seedFromId("base-canada"))),
    zone("base-australia", "Australia", "safe", "safe-baseline", "Built-in low-risk regional baseline for Australia. Check live storm and seismic overlays for current hazards.", -25.3, 134.5, regionAura(113, -39.2, 153.6, -11.2, seedFromId("base-australia"))),
    zone("base-nz", "New Zealand", "safe", "safe-baseline", "Built-in low-risk regional baseline for New Zealand. Seismic overlays still appear when USGS reports a significant quake.", -41.2, 172.8, regionAura(166.2, -47.4, 178.6, -34.2, seedFromId("base-nz"))),
    zone("base-japan", "Japan", "safe", "safe-baseline", "Built-in low-risk regional baseline for Japan. Earthquake and volcano overlays can raise the local danger level.", 36.4, 138.2, regionAura(130.8, 31.2, 145.8, 45.4, seedFromId("base-japan"))),
    zone("base-nordics", "Nordic countries", "safe", "safe-baseline", "Built-in low-risk regional baseline covering Norway, Sweden, and Finland.", 64.2, 16.8, regionAura(4.6, 57.8, 31.2, 71.2, seedFromId("base-nordics"))),
    zone("base-iberia", "Portugal and Spain", "safe", "safe-baseline", "Built-in low-risk regional baseline for Portugal and Spain.", 40.2, -4.4, regionAura(-9.6, 36.0, 3.4, 43.8, seedFromId("base-iberia"))),
    zone("base-mexico", "Mexico", "caution", "civil-unrest", "Built-in travel-caution baseline for Mexico covering crime and regional unrest reported in public advisories.", 23.6, -102.5, regionAura(-117.2, 14.5, -86.7, 32.7, seedFromId("base-mexico"))),
    zone("base-venezuela", "Venezuela", "caution", "civil-unrest", "Built-in caution baseline for Venezuela covering political unrest and public travel-advisory conditions.", 7.1, -66.1, regionAura(-73.4, 0.6, -59.8, 12.4, seedFromId("base-venezuela"))),
    zone("base-nigeria", "Nigeria", "caution", "civil-unrest", "Built-in caution baseline for Nigeria covering unrest and security advisories in public reporting.", 9.1, 8.7, regionAura(2.7, 4.2, 14.7, 13.9, seedFromId("base-nigeria"))),
    zone("base-pakistan", "Pakistan", "caution", "civil-unrest", "Built-in caution baseline for Pakistan covering regional unrest and public security advisories.", 30.4, 69.3, regionAura(60.9, 23.6, 77.8, 37.1, seedFromId("base-pakistan"))),
    zone("base-iraq", "Iraq", "caution", "civil-unrest", "Built-in caution baseline for Iraq covering residual conflict risk and public travel advisories.", 33.2, 43.7, regionAura(38.8, 29.1, 48.6, 37.4, seedFromId("base-iraq"))),
    zone("base-ethiopia", "Ethiopia", "caution", "civil-unrest", "Built-in caution baseline for Ethiopia covering internal unrest reported in public humanitarian feeds.", 9.1, 40.5, regionAura(33.0, 3.4, 48.0, 14.9, seedFromId("base-ethiopia"))),
    zone("base-ukraine", "Ukraine", "danger", "armed-conflict", "Built-in high-risk baseline for Ukraine covering ongoing armed conflict reported by public humanitarian sources.", 48.8, 31.4, regionAura(22.1, 44.3, 40.2, 52.4, seedFromId("base-ukraine"))),
    zone("base-gaza", "Gaza and nearby areas", "danger", "armed-conflict", "Built-in high-risk baseline for Gaza and nearby areas covering armed conflict in public reporting.", 31.4, 34.4, regionAura(34.2, 31.2, 34.6, 31.6, seedFromId("base-gaza"))),
    zone("base-yemen", "Yemen", "danger", "armed-conflict", "Built-in high-risk baseline for Yemen covering armed conflict and severe humanitarian conditions.", 15.6, 47.6, regionAura(42.5, 12.1, 54.5, 19.0, seedFromId("base-yemen"))),
    zone("base-sudan", "Sudan", "danger", "armed-conflict", "Built-in high-risk baseline for Sudan covering armed conflict reported by public humanitarian sources.", 15.5, 30.2, regionAura(21.8, 8.6, 38.6, 22.2, seedFromId("base-sudan"))),
    zone("base-syria", "Syria", "danger", "armed-conflict", "Built-in high-risk baseline for Syria covering armed conflict and public travel restrictions.", 35.0, 38.5, regionAura(35.7, 32.3, 42.4, 37.3, seedFromId("base-syria"))),
    zone("base-somalia", "Somalia", "danger", "armed-conflict", "Built-in high-risk baseline for Somalia covering armed conflict and public security warnings.", 5.2, 46.2, regionAura(40.9, -1.7, 51.4, 12.0, seedFromId("base-somalia"))),
    zone("base-myanmar", "Myanmar", "danger", "armed-conflict", "Built-in high-risk baseline for Myanmar covering armed conflict and public travel warnings.", 21.2, 96.0, regionAura(92.2, 9.8, 101.2, 28.5, seedFromId("base-myanmar"))),
    zone("base-haiti", "Haiti", "danger", "armed-conflict", "Built-in high-risk baseline for Haiti covering severe gang violence and public security warnings.", 18.9, -72.7, regionAura(-74.5, 18.0, -71.6, 20.1, seedFromId("base-haiti"))),
    zone("base-afghanistan", "Afghanistan", "danger", "armed-conflict", "Built-in high-risk baseline for Afghanistan covering armed conflict and public travel warnings.", 33.9, 66.0, regionAura(60.5, 29.4, 74.9, 38.5, seedFromId("base-afghanistan"))),
    zone("base-sahel", "Central Sahel", "danger", "armed-conflict", "Built-in high-risk baseline for Mali, Burkina Faso, and Niger covering armed conflict in public reporting.", 16.2, -1.4, regionAura(-12.3, 9.4, 16.0, 25.0, seedFromId("base-sahel"))),
  ];
}

function zoneProperties(item: SafetyZone, band: "aura" | "core") {
  return {
    id: item.id,
    name: item.name,
    level: item.level,
    cause: item.cause,
    color: DANGER_COLOR[item.level],
    summary: item.summary,
    source: item.source,
    updatedAt: item.updatedAt,
    band,
  };
}

export function zonesToGeoJSON(zones: SafetyZone[]) {
  const ordered = [...zones].sort((left, right) => LEVEL_RANK[left.level] - LEVEL_RANK[right.level]);
  const features = ordered.flatMap((item) => ([
    {
      type: "Feature" as const,
      properties: zoneProperties(item, "aura"),
      geometry: {
        type: "Polygon" as const,
        coordinates: [scaleRing(item.ring, 1.16, item.lat, item.lon)],
      },
    },
    {
      type: "Feature" as const,
      properties: zoneProperties(item, "core"),
      geometry: {
        type: "Polygon" as const,
        coordinates: [scaleRing(item.ring, 0.58, item.lat, item.lon)],
      },
    },
  ]));
  return {
    type: "FeatureCollection" as const,
    features,
  };
}

export function zoneById(zones: SafetyZone[], id: string | null | undefined) {
  if (!id) return null;
  return zones.find((zone) => zone.id === id) ?? null;
}

export function pointInRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function zoneAt(zones: SafetyZone[], lat: number, lon: number) {
  const hits = zones.filter((item) => pointInRing(lon, lat, item.ring));
  hits.sort((left, right) => LEVEL_RANK[right.level] - LEVEL_RANK[left.level] || Number(Boolean(right.live)) - Number(Boolean(left.live)));
  return hits[0] ?? null;
}

export function mergeSafetyZones(baseline: SafetyZone[], live: SafetyZone[]) {
  const next = [...baseline];
  for (const item of live) {
    const index = next.findIndex((zone) => zone.id === item.id);
    if (index >= 0) next[index] = item;
    else next.push(item);
  }
  return next;
}

export function highSeverityZones(zones: SafetyZone[]) {
  return zones.filter((zone) => zone.live && zone.level === "danger");
}

export function alertFromZone(zone: SafetyZone, at = Date.now()): SafetyAlert {
  return {
    zoneId: zone.id,
    name: zone.name,
    level: zone.level,
    cause: zone.cause,
    live: Boolean(zone.live),
    at,
  };
}

export function shouldShowAlert(zone: SafetyZone) {
  return zone.level !== "safe";
}

export function alertExpired(alert: SafetyAlert | null, now = Date.now(), ttl = ALERT_MS) {
  return Boolean(alert && now - alert.at >= ttl);
}

export function nextLiveAlert(previousIds: Set<string>, zones: SafetyZone[], now = Date.now()): SafetyAlert | null {
  const fresh = highSeverityZones(zones).find((zone) => !previousIds.has(zone.id));
  return fresh ? alertFromZone(fresh, now) : null;
}

export function formatUpdated(at: number) {
  if (!Number.isFinite(at) || at <= 0) return "Unknown";
  return new Date(at).toUTCString();
}

export function baselinePicture(notes: string[] = []): SafetyPicture {
  return {
    at: Date.now(),
    zones: baselineZones(),
    notes: notes.length ? notes : ["Showing the built-in public regional baseline. Live feeds update zones when they arrive."],
    sources: [BASELINE_SOURCE],
  };
}
