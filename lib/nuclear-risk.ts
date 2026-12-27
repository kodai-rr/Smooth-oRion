function clampLat(lat: number) {
  return Math.max(-85, Math.min(85, lat));
}

function wrapLon(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function seedFromId(id: string) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 2 ** 32;
}

function organicAura(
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

function regionAura(west: number, south: number, east: number, north: number, seed = 0): [number, number][] {
  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  const radiusLat = Math.max(0.16, ((north - south) / 2) * 0.98);
  const radiusLon = Math.max(0.16, ((east - west) / 2) * 0.98);
  return organicAura(lat, lon, radiusLat, radiusLon, seed, 72);
}

function scaleRing(ring: [number, number][], factor: number, lat: number, lon: number): [number, number][] {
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

function pointInRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export type NuclearTier = "strategic" | "fallout" | "refuge";
export type NuclearAnimation = "radiation" | "fallout" | "refuge";
export type NuclearCue = "strategic" | "fallout" | "refuge" | "bunker";
export type BunkerKind =
  | "civil-defense"
  | "rock-shelter"
  | "metro-shelter"
  | "mamad"
  | "historic-hub"
  | "bomb-shelter"
  | "military-bunker";

export type NuclearZone = {
  id: string;
  name: string;
  region: string;
  tier: NuclearTier;
  summary: string;
  rationale: string;
  source: string;
  lat: number;
  lon: number;
  ring: [number, number][];
};

export type Bunker = {
  id: string;
  name: string;
  kind: BunkerKind;
  region: string;
  lat: number;
  lon: number;
  capacity: string;
  notes: string;
  source: string;
  live?: boolean;
};

export type NuclearPicture = {
  at: number;
  zones: NuclearZone[];
  bunkers: Bunker[];
  notes: string[];
  sources: string[];
};

export const NUCLEAR_MODEL_LABEL = "Public informational risk model";
export const NUCLEAR_SOURCE = "Built-in public informational nuclear-risk model";
export const BUNKER_SOURCE = "Built-in public civil-defense bunker baseline";
export const OVERPASS_SOURCE = "OpenStreetMap Overpass (amenity=shelter, shelter_type=bomb_shelter, military=bunker)";

export const NUCLEAR_COLOR: Record<NuclearTier, string> = {
  strategic: "#f43f5e",
  fallout: "#f59e0b",
  refuge: "#10b981",
};

export const NUCLEAR_COLOR_ALT: Record<NuclearTier, string> = {
  strategic: "#ef4444",
  fallout: "#f59e0b",
  refuge: "#22c55e",
};

export const TIER_LABEL: Record<NuclearTier, string> = {
  strategic: "High Strategic Attack Risk",
  fallout: "Elevated Fallout / Caution",
  refuge: "Nuclear War Safe / Refuge Zone",
};

export const BUNKER_KIND_LABEL: Record<BunkerKind, string> = {
  "civil-defense": "Public civil-defense shelter",
  "rock-shelter": "Rock / underground civil shelter",
  "metro-shelter": "Metro / transit civil-defense shelter",
  mamad: "Public protected space (mamad / miklat)",
  "historic-hub": "Historic public civil-defense hub",
  "bomb-shelter": "Public bomb shelter",
  "military-bunker": "Publicly mapped bunker",
};

export const BUNKER_INK = "#14b8a6";

const TIER_RANK: Record<NuclearTier, number> = { refuge: 0, fallout: 1, strategic: 2 };

export function nuclearColor(tier: NuclearTier) {
  return NUCLEAR_COLOR[tier];
}

export function tierLabel(tier: NuclearTier) {
  return TIER_LABEL[tier];
}

export function bunkerKindLabel(kind: BunkerKind) {
  return BUNKER_KIND_LABEL[kind];
}

export function animationForTier(tier: NuclearTier): NuclearAnimation {
  if (tier === "strategic") return "radiation";
  if (tier === "fallout") return "fallout";
  return "refuge";
}

export function cueForNuclear(tier: NuclearTier): NuclearCue {
  return tier;
}

function zone(
  id: string,
  name: string,
  region: string,
  tier: NuclearTier,
  summary: string,
  rationale: string,
  lat: number,
  lon: number,
  ring: [number, number][],
): NuclearZone {
  return {
    id,
    name,
    region,
    tier,
    summary,
    rationale,
    source: NUCLEAR_SOURCE,
    lat,
    lon,
    ring,
  };
}

function bunker(
  id: string,
  name: string,
  kind: BunkerKind,
  region: string,
  lat: number,
  lon: number,
  capacity: string,
  notes: string,
  source = BUNKER_SOURCE,
): Bunker {
  return { id, name, kind, region, lat, lon, capacity, notes, source };
}

export function baselineNuclearZones(): NuclearZone[] {
  return [
    zone(
      "nuke-us-icbm",
      "US Northern Plains strategic corridor",
      "Montana, Wyoming, and North Dakota",
      "strategic",
      "Public informational model of a major inland strategic corridor associated with Cold War and current nuclear-deterrent infrastructure.",
      "Open sources describe this inland belt as a long-standing strategic command and missile corridor. This is a standing public model, not live missile tracking.",
      47.4,
      -106.8,
      regionAura(-114.2, 43.6, -97.2, 49.4, seedFromId("nuke-us-icbm")),
    ),
    zone(
      "nuke-us-capital",
      "Washington capital corridor",
      "District of Columbia and nearby command region",
      "strategic",
      "Public informational model of a national capital and command corridor.",
      "Capitals and national command hubs are treated as high strategic-interest regions in public civil-defense literature. This layer does not track weapons in flight.",
      38.9,
      -77.04,
      regionAura(-78.4, 38.2, -76.4, 39.5, seedFromId("nuke-us-capital")),
    ),
    zone(
      "nuke-moscow",
      "Moscow strategic corridor",
      "Moscow and nearby command region",
      "strategic",
      "Public informational model of a major capital and strategic command corridor.",
      "Public nuclear histories treat Moscow as a primary strategic command region. This is not a live targeting or tracking feed.",
      55.75,
      37.62,
      regionAura(35.8, 54.8, 39.4, 56.6, seedFromId("nuke-moscow")),
    ),
    zone(
      "nuke-beijing",
      "Beijing command corridor",
      "Beijing and nearby command region",
      "strategic",
      "Public informational model of a major capital and command corridor.",
      "Public strategic studies treat Beijing as a high-interest command region. The overlay is a standing informational model.",
      39.9,
      116.4,
      regionAura(115.2, 39.2, 117.6, 40.6, seedFromId("nuke-beijing")),
    ),
    zone(
      "nuke-uk",
      "United Kingdom deterrent corridor",
      "United Kingdom",
      "strategic",
      "Public informational model covering UK capital and deterrent-support regions discussed in open civil-defense sources.",
      "Open literature links the UK capital and Clyde approaches with national deterrent posture. This map does not show live military activity.",
      54.2,
      -3.2,
      regionAura(-6.4, 50.2, 1.6, 58.6, seedFromId("nuke-uk")),
    ),
    zone(
      "nuke-france",
      "France strategic corridor",
      "France",
      "strategic",
      "Public informational model of the French capital and national strategic posture region.",
      "France is a publicly acknowledged nuclear-armed state. The aura marks a standing informational corridor, not live alerts.",
      47.4,
      2.4,
      regionAura(-1.8, 43.8, 6.8, 50.4, seedFromId("nuke-france")),
    ),
    zone(
      "nuke-korea",
      "Korean Peninsula strategic corridor",
      "Korean Peninsula",
      "strategic",
      "Public informational model of a heavily militarized peninsula with nuclear-related public risk discussion.",
      "Open reporting treats the Korean Peninsula as a high strategic-risk corridor. This is not real-time missile tracking.",
      38.4,
      127.6,
      regionAura(125.6, 34.4, 129.6, 42.4, seedFromId("nuke-korea")),
    ),
    zone(
      "nuke-israel",
      "Israel strategic corridor",
      "Israel",
      "strategic",
      "Public informational model of a compact strategic region with extensive public shelter infrastructure.",
      "Public civil-defense sources describe Israel as a high strategic-interest region with a dense shelter network. This layer is informational only.",
      31.5,
      34.85,
      regionAura(34.2, 29.5, 35.7, 33.3, seedFromId("nuke-israel")),
    ),
    zone(
      "nuke-south-asia",
      "India–Pakistan capital corridor",
      "Northern India and Pakistan",
      "strategic",
      "Public informational model of a capital and strategic corridor between two nuclear-armed states.",
      "Open sources discuss this corridor in nuclear-risk literature. The overlay is a public model, not an official warning.",
      30.4,
      74.4,
      regionAura(70.6, 27.4, 78.2, 33.8, seedFromId("nuke-south-asia")),
    ),
    zone(
      "nuke-dprk",
      "North Korea strategic corridor",
      "North Korea",
      "strategic",
      "Public informational model of a nuclear-armed state's core strategic region.",
      "Public reporting treats this region as high strategic risk. No live launch or missile tracks are shown.",
      39.6,
      126.8,
      regionAura(124.6, 37.8, 129.6, 42.2, seedFromId("nuke-dprk")),
    ),
    zone(
      "nuke-nato-central",
      "Central Europe command corridor",
      "Belgium, western Germany, and nearby NATO hubs",
      "strategic",
      "Public informational model of a dense political and military command corridor.",
      "Open civil-defense writing treats this command belt as high strategic interest. This is a standing public model.",
      50.4,
      6.8,
      regionAura(3.6, 48.8, 9.6, 52.2, seedFromId("nuke-nato-central")),
    ),
    zone(
      "nuke-us-east",
      "US East Coast secondary corridor",
      "Northeastern United States",
      "fallout",
      "Public informational model of a densely populated secondary / downwind caution region.",
      "Civil-defense literature treats large coastal metros as elevated fallout and secondary-risk regions relative to inland refuge areas.",
      40.4,
      -74.6,
      regionAura(-80.2, 36.8, -70.4, 43.6, seedFromId("nuke-us-east")),
    ),
    zone(
      "nuke-west-europe",
      "Western Europe fallout caution",
      "Low Countries, western Germany, and nearby regions",
      "fallout",
      "Public informational model of a downwind / secondary caution region around major European command hubs.",
      "Prevailing westerly patterns and dense infrastructure make this a standing fallout-caution region in public models.",
      51.2,
      5.4,
      regionAura(2.2, 48.6, 8.8, 53.6, seedFromId("nuke-west-europe")),
    ),
    zone(
      "nuke-japan",
      "Japan elevated caution",
      "Japan",
      "fallout",
      "Public informational model of an East Asian island chain treated as elevated caution rather than a refuge.",
      "Proximity to regional strategic corridors keeps Japan in the elevated-caution tier of this public model.",
      36.4,
      138.2,
      regionAura(130.8, 31.2, 145.8, 45.4, seedFromId("nuke-japan")),
    ),
    zone(
      "nuke-east-china",
      "East China coast caution",
      "Eastern China coast",
      "fallout",
      "Public informational model of a coastal secondary-risk region.",
      "Dense coastal industry and proximity to regional command hubs place this coast in the fallout-caution tier.",
      31.2,
      121.4,
      regionAura(118.2, 27.8, 123.6, 35.2, seedFromId("nuke-east-china")),
    ),
    zone(
      "nuke-baltics",
      "Poland and Baltic caution",
      "Poland and the Baltic states",
      "fallout",
      "Public informational model of a downwind / secondary caution region east of Central European command hubs.",
      "Open sources often discuss this belt as a secondary-risk corridor. The overlay is informational.",
      53.4,
      21.2,
      regionAura(14.2, 49.2, 28.2, 59.4, seedFromId("nuke-baltics")),
    ),
    zone(
      "nuke-nordic-caution",
      "Nordic mainland caution",
      "Norway, Sweden, and Finland",
      "fallout",
      "Public informational model of mainland Nordic regions treated as elevated caution, distinct from Iceland's refuge tier.",
      "Mainland Nordic capitals and coasts sit nearer strategic northern corridors than remote southern-hemisphere refuges.",
      62.4,
      16.4,
      regionAura(5.2, 57.8, 30.4, 70.4, seedFromId("nuke-nordic-caution")),
    ),
    zone(
      "nuke-us-midwest",
      "US Midwest downwind caution",
      "Upper Midwest",
      "fallout",
      "Public informational model of a downwind caution region east of the northern plains strategic corridor.",
      "Prevailing west-to-east flow is used here only as a simple public fallout-caution sketch, not a live plume forecast.",
      44.2,
      -93.2,
      regionAura(-98.4, 41.2, -87.4, 47.6, seedFromId("nuke-us-midwest")),
    ),
    zone(
      "nuke-nz",
      "New Zealand refuge",
      "New Zealand",
      "refuge",
      "Public informational model of a Southern Hemisphere refuge region with low strategic-target density.",
      "Open survival and civil-defense discussions often list New Zealand among remote refuge regions. This is not a guarantee of safety.",
      -41.2,
      172.8,
      regionAura(166.2, -47.4, 178.6, -34.2, seedFromId("nuke-nz")),
    ),
    zone(
      "nuke-patagonia",
      "Patagonia refuge",
      "Southern Chile and Argentina",
      "refuge",
      "Public informational model of a remote southern refuge region.",
      "Patagonia is frequently cited in public refuge lists because of distance from major strategic corridors. Conditions can still be hazardous.",
      -46.4,
      -70.2,
      regionAura(-75.6, -54.8, -65.2, -39.2, seedFromId("nuke-patagonia")),
    ),
    zone(
      "nuke-australia-rural",
      "Rural Australia refuge",
      "Interior and southern rural Australia",
      "refuge",
      "Public informational model of rural Australian regions treated as lower strategic-target density than major capitals.",
      "Public refuge lists often include rural Australia. Capital cities are not treated as refuge cores in this model.",
      -27.4,
      133.6,
      regionAura(122.4, -35.8, 142.2, -20.4, seedFromId("nuke-australia-rural")),
    ),
    zone(
      "nuke-iceland",
      "Iceland refuge",
      "Iceland",
      "refuge",
      "Public informational model of a North Atlantic island treated as a lower strategic-target refuge.",
      "Iceland is often listed in public refuge discussions because it is not a major nuclear command hub. Isolation is not the same as safety.",
      64.9,
      -18.6,
      regionAura(-24.6, 63.2, -13.2, 66.6, seedFromId("nuke-iceland")),
    ),
    zone(
      "nuke-fiji",
      "Fiji refuge",
      "Fiji",
      "refuge",
      "Public informational model of a South Pacific refuge region.",
      "Remote Pacific islands appear on public refuge lists because they sit far from major strategic corridors.",
      -17.8,
      178.0,
      regionAura(176.8, -19.2, 179.4, -16.2, seedFromId("nuke-fiji")),
    ),
    zone(
      "nuke-uruguay",
      "Uruguay refuge",
      "Uruguay",
      "refuge",
      "Public informational model of a smaller Southern Cone refuge region.",
      "Uruguay is often grouped with southern South American refuge regions in public discussions. This is not official advice.",
      -32.8,
      -56.0,
      regionAura(-58.5, -35.0, -53.1, -30.1, seedFromId("nuke-uruguay")),
    ),
    zone(
      "nuke-tasmania",
      "Tasmania refuge",
      "Tasmania",
      "refuge",
      "Public informational model of a southern island refuge off mainland Australia.",
      "Tasmania is commonly listed with rural Australian refuge regions because of its isolation from major command hubs.",
      -42.0,
      146.8,
      regionAura(144.6, -43.7, 148.4, -40.6, seedFromId("nuke-tasmania")),
    ),
  ];
}

export function baselineBunkers(): Bunker[] {
  return [
    bunker("bunker-ch-sonnenberg", "Sonnenberg civil-defense tunnel", "civil-defense", "Lucerne, Switzerland", 47.043, 8.307, "Historic public capacity in the tens of thousands", "Well-known Swiss civil-protection complex built into Sonnenberg. Public museum and civil-defense history site."),
    bunker("bunker-ch-zurich", "Zürich civil protection shelters", "civil-defense", "Zürich, Switzerland", 47.376, 8.541, "Citywide public shelter network", "Switzerland maintains a nationwide civil-protection shelter system. Markers show public hub locations, not private inventories."),
    bunker("bunker-ch-bern", "Bern civil protection hub", "civil-defense", "Bern, Switzerland", 46.948, 7.447, "Capital civil-protection network", "Public Swiss civil-defense hub for the federal capital region."),
    bunker("bunker-ch-geneva", "Geneva civil protection hub", "civil-defense", "Geneva, Switzerland", 46.204, 6.143, "City civil-protection network", "Public Swiss civil-protection hub for the Geneva region."),
    bunker("bunker-fi-helsinki", "Helsinki rock shelters", "rock-shelter", "Helsinki, Finland", 60.171, 24.941, "City rock-shelter network for a large share of residents", "Helsinki is widely documented for underground civil-defense spaces, including sports halls and metro-linked shelters."),
    bunker("bunker-fi-ita-keskus", "Itäkeskus civil shelter", "rock-shelter", "Helsinki, Finland", 60.211, 25.082, "Large public underground shelter", "Public Helsinki civil-defense shelter associated with the Itäkeskus underground complex."),
    bunker("bunker-se-katarina", "Katarinaberget shelter", "rock-shelter", "Stockholm, Sweden", 59.318, 18.076, "Large public rock shelter", "Stockholm civil-defense rock shelter under Katarinaberget, documented in public civil-protection history."),
    bunker("bunker-se-klara", "Klara public shelter", "civil-defense", "Stockholm, Sweden", 59.331, 18.059, "City-center public shelter", "Public Stockholm civil-defense shelter hub in the Klara district."),
    bunker("bunker-se-gothenburg", "Gothenburg civil defense hub", "civil-defense", "Gothenburg, Sweden", 57.709, 11.974, "City civil-defense network", "Public Swedish civil-defense hub for Gothenburg."),
    bunker("bunker-no-oslo", "Oslo civil defense hub", "civil-defense", "Oslo, Norway", 59.913, 10.752, "Capital civil-defense network", "Public Norwegian civil-defense hub for Oslo."),
    bunker("bunker-no-bergen", "Bergen civil defense hub", "civil-defense", "Bergen, Norway", 60.391, 5.322, "City civil-defense network", "Public Norwegian civil-defense hub for Bergen."),
    bunker("bunker-sg-cityhall", "City Hall MRT civil-defence shelter", "metro-shelter", "Singapore", 1.293, 103.852, "Transit civil-defence station", "Singapore Civil Defence shelters include designated MRT stations used as public wartime shelters."),
    bunker("bunker-sg-raffles", "Raffles Place MRT civil-defence shelter", "metro-shelter", "Singapore", 1.284, 103.851, "Transit civil-defence station", "Public Singapore Civil Defence MRT shelter hub."),
    bunker("bunker-sg-orchard", "Orchard MRT civil-defence shelter", "metro-shelter", "Singapore", 1.304, 103.832, "Transit civil-defence station", "Public Singapore Civil Defence MRT shelter hub."),
    bunker("bunker-kr-seoul-cityhall", "Seoul City Hall metro shelter", "metro-shelter", "Seoul, South Korea", 37.565, 126.977, "Metro civil-defense station", "Seoul metro stations double as public civil-defense shelters in official city guidance."),
    bunker("bunker-kr-gangnam", "Gangnam metro shelter", "metro-shelter", "Seoul, South Korea", 37.498, 127.028, "Metro civil-defense station", "Public Seoul metro civil-defense shelter hub."),
    bunker("bunker-kr-jamsil", "Jamsil metro shelter", "metro-shelter", "Seoul, South Korea", 37.513, 127.100, "Metro civil-defense station", "Public Seoul metro civil-defense shelter hub."),
    bunker("bunker-il-jerusalem", "Jerusalem public shelters", "mamad", "Jerusalem, Israel", 31.778, 35.225, "City public shelter network", "Israeli public shelters (miklat) and protected spaces are part of the civil-defense system. Markers show public hubs only."),
    bunker("bunker-il-telaviv", "Tel Aviv public shelters", "mamad", "Tel Aviv, Israel", 32.085, 34.782, "City public shelter network", "Public civil-defense shelter hub. This is not a private inventory."),
    bunker("bunker-il-haifa", "Haifa public shelters", "mamad", "Haifa, Israel", 32.794, 34.990, "City public shelter network", "Public civil-defense shelter hub for Haifa."),
    bunker("bunker-uk-burlington", "Burlington / Corsham public history hub", "historic-hub", "Wiltshire, United Kingdom", 51.429, -2.186, "Historic government relocation complex", "Publicly documented Cold War government site, now a heritage / public-history location."),
    bunker("bunker-uk-london", "London historic civil-defence hub", "historic-hub", "London, United Kingdom", 51.507, -0.128, "Historic public civil-defence network", "Public marker for London's historic civil-defence infrastructure. Not a live occupancy feed."),
    bunker("bunker-uk-york", "York Cold War bunker museum", "historic-hub", "York, United Kingdom", 53.978, -1.098, "Public museum bunker", "English Heritage / public museum of a regional civil-defence bunker."),
    bunker("bunker-us-greenbrier", "Greenbrier bunker", "historic-hub", "White Sulphur Springs, United States", 37.796, -80.304, "Historic congressional relocation shelter", "Publicly documented Cold War congressional bunker, now a public history site."),
    bunker("bunker-us-denver", "Denver civil defense hub", "historic-hub", "Denver, United States", 39.739, -104.990, "Historic regional civil-defense hub", "Public marker for a historic US regional civil-defense hub."),
    bunker("bunker-us-nyc", "New York historic civil-defense hub", "historic-hub", "New York, United States", 40.713, -74.006, "Historic city civil-defense network", "Public marker for historic US civil-defense planning in New York. Not a live shelter census."),
    bunker("bunker-ca-diefenbunker", "Diefenbunker", "historic-hub", "Carp, Canada", 45.351, -76.047, "Historic federal continuity bunker, now a museum", "Canada's Cold War Diefenbunker is a public museum and well-known civil-defence landmark."),
    bunker("bunker-ca-ottawa", "Ottawa civil defence hub", "historic-hub", "Ottawa, Canada", 45.421, -75.697, "Capital historic civil-defence hub", "Public marker for Ottawa's historic civil-defence planning."),
    bunker("bunker-ca-carp", "CFS Carp public history site", "historic-hub", "Carp, Canada", 45.322, -76.022, "Historic communications site", "Public history marker near the Diefenbunker complex."),
    bunker("bunker-nz-wellington", "Wellington civil defence hub", "civil-defense", "Wellington, New Zealand", -41.286, 174.776, "Capital civil-defence information hub", "Public civil-defence hub in a refuge-tier region. Markers help locate public emergency facilities."),
    bunker("bunker-au-canberra", "Canberra civil defence hub", "civil-defense", "Canberra, Australia", -35.281, 149.130, "Capital civil-defence information hub", "Public emergency-management hub. Rural refuge auras sit away from this capital marker."),
  ];
}

function zoneProperties(item: NuclearZone, band: "halo" | "aura" | "core") {
  return {
    id: item.id,
    name: item.name,
    region: item.region,
    tier: item.tier,
    color: NUCLEAR_COLOR[item.tier],
    summary: item.summary,
    rationale: item.rationale,
    source: item.source,
    band,
    kind: "nuclear",
  };
}

export function nuclearToGeoJSON(zones: NuclearZone[]) {
  const ordered = [...zones].sort((left, right) => TIER_RANK[left.tier] - TIER_RANK[right.tier]);
  const features = ordered.flatMap((item) => ([
    {
      type: "Feature" as const,
      properties: zoneProperties(item, "halo"),
      geometry: { type: "Polygon" as const, coordinates: [scaleRing(item.ring, 1.28, item.lat, item.lon)] },
    },
    {
      type: "Feature" as const,
      properties: zoneProperties(item, "aura"),
      geometry: { type: "Polygon" as const, coordinates: [scaleRing(item.ring, 1.08, item.lat, item.lon)] },
    },
    {
      type: "Feature" as const,
      properties: zoneProperties(item, "core"),
      geometry: { type: "Polygon" as const, coordinates: [scaleRing(item.ring, 0.56, item.lat, item.lon)] },
    },
  ]));
  return { type: "FeatureCollection" as const, features };
}

export function nuclearById(zones: NuclearZone[], id: string | null | undefined) {
  if (!id) return null;
  return zones.find((zone) => zone.id === id) ?? null;
}

export function bunkerById(bunkers: Bunker[], id: string | null | undefined) {
  if (!id) return null;
  return bunkers.find((item) => item.id === id) ?? null;
}

export function nuclearAt(zones: NuclearZone[], lat: number, lon: number) {
  const hits = zones.filter((item) => pointInRing(lon, lat, item.ring));
  hits.sort((left, right) => TIER_RANK[right.tier] - TIER_RANK[left.tier]);
  return hits[0] ?? null;
}

export function bunkersInView(bunkers: Bunker[], west: number, south: number, east: number, north: number) {
  return bunkers.filter((item) => item.lat >= south && item.lat <= north && item.lon >= west && item.lon <= east);
}

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dLat = (a.lat - b.lat) * 110.574;
  const dLon = (a.lon - b.lon) * 111.32 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(dLat, dLon);
}

export function mergeBunkers(baseline: Bunker[], live: Bunker[]) {
  const next = [...baseline];
  for (const item of live) {
    const duplicate = next.some((existing) => existing.id === item.id || distanceKm(existing, item) < 0.45);
    if (!duplicate) next.push(item);
  }
  return next;
}

type OverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

function kindFromTags(tags: Record<string, string> | undefined): BunkerKind {
  if (!tags) return "bomb-shelter";
  if (tags.military === "bunker") return "military-bunker";
  if (tags.shelter_type === "bomb_shelter" || tags.bunker_type) return "bomb-shelter";
  return "civil-defense";
}

export function parseOverpassBunkers(payload: unknown): Bunker[] {
  if (!payload || typeof payload !== "object") return [];
  const elements = (payload as { elements?: OverpassElement[] }).elements;
  if (!Array.isArray(elements)) return [];
  const bunkers: Bunker[] = [];
  for (const element of elements) {
    const lat = element.lat ?? element.center?.lat;
    const lon = element.lon ?? element.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const tags = element.tags ?? {};
    const name = (tags.name || tags["name:en"] || (tags.military === "bunker" ? "Mapped bunker" : "Public bomb shelter")).slice(0, 80);
    const region = tags["addr:city"] || tags["addr:country"] || tags.operator || "OpenStreetMap";
    const capacity = tags.capacity ? `Mapped capacity ${tags.capacity}` : "Capacity not listed in OpenStreetMap";
    bunkers.push({
      id: `osm:${element.type ?? "n"}:${element.id ?? `${lat}:${lon}`}`,
      name,
      kind: kindFromTags(tags),
      region,
      lat: lat as number,
      lon: lon as number,
      capacity,
      notes: "Public OpenStreetMap shelter or bunker feature. Coverage is incomplete and not an official occupancy list.",
      source: OVERPASS_SOURCE,
      live: true,
    });
    if (bunkers.length >= 80) break;
  }
  return bunkers;
}

export function overpassQuery(south: number, west: number, north: number, east: number) {
  const bbox = `${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)}`;
  return `[out:json][timeout:20];(nwr["amenity"="shelter"]["shelter_type"="bomb_shelter"](${bbox});nwr["military"="bunker"](${bbox}););out center 80;`;
}

export function validBBox(south: number, west: number, north: number, east: number) {
  return [south, west, north, east].every(Number.isFinite)
    && south >= -85 && north <= 85 && south < north
    && west >= -180 && east <= 180 && west < east
    && north - south <= 18
    && east - west <= 24;
}

export function baselineNuclearPicture(notes: string[] = []): NuclearPicture {
  return {
    at: Date.now(),
    zones: baselineNuclearZones(),
    bunkers: baselineBunkers(),
    notes: notes.length ? notes : [`${NUCLEAR_MODEL_LABEL}. Built-in public bunkers render immediately. OpenStreetMap can enrich the zoomed view.`],
    sources: [NUCLEAR_SOURCE, BUNKER_SOURCE],
  };
}
