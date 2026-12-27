export type WorldId =
  | "Sun"
  | "Mercury"
  | "Venus"
  | "Earth"
  | "Moon"
  | "Mars"
  | "Jupiter"
  | "Saturn"
  | "Uranus"
  | "Neptune"
  | "Pluto";

const WORLD_KIND: Record<WorldId, "star" | "planet" | "moon" | "dwarf"> = {
  Sun: "star",
  Mercury: "planet",
  Venus: "planet",
  Earth: "planet",
  Moon: "moon",
  Mars: "planet",
  Jupiter: "planet",
  Saturn: "planet",
  Uranus: "planet",
  Neptune: "planet",
  Pluto: "dwarf",
};

export type SolaDepth = "system" | "obj" | "ground";
export type SolaCam = "3d" | "2d";

export type SolaQuery = {
  depth: SolaDepth;
  body: WorldId;
  cam: SolaCam;
};

const BODY_ALIAS: Record<string, WorldId> = {
  sol: "Sun",
  sun: "Sun",
  mercury: "Mercury",
  venus: "Venus",
  earth: "Earth",
  luna: "Moon",
  moon: "Moon",
  mars: "Mars",
  jupiter: "Jupiter",
  saturn: "Saturn",
  uranus: "Uranus",
  neptune: "Neptune",
  pluto: "Pluto",
};

const SOL_INDEX: Partial<Record<WorldId, string>> = {
  Mercury: "SOL 1",
  Venus: "SOL 2",
  Earth: "SOL 3",
  Moon: "SOL 3A",
  Mars: "SOL 4",
  Jupiter: "SOL 5",
  Saturn: "SOL 6",
  Uranus: "SOL 7",
  Neptune: "SOL 8",
  Pluto: "SOL 9",
};

export function bodyParam(id: WorldId) {
  if (id === "Sun") return "sol";
  if (id === "Moon") return "luna";
  return id.toLowerCase();
}

export function parseBody(value: string | null | undefined): WorldId | null {
  if (!value) return null;
  return BODY_ALIAS[value.trim().toLowerCase()] ?? null;
}

export function parseSolaQuery(search: string | URLSearchParams): SolaQuery {
  const params = typeof search === "string" ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search) : search;
  const depthRaw = (params.get("depth") || "").toLowerCase();
  const body = parseBody(params.get("body")) ?? "Sun";
  const cam: SolaCam = params.get("cam") === "2d" ? "2d" : "3d";
  if (depthRaw === "ground") return { depth: "ground", body: "Earth", cam };
  if (depthRaw === "obj" && body !== "Sun") return { depth: "obj", body, cam };
  if (depthRaw === "system") return { depth: "system", body: "Sun", cam };
  if (body !== "Sun") return { depth: "obj", body, cam };
  return { depth: "ground", body: "Earth", cam };
}

export function solaSearch(query: SolaQuery, current = "") {
  const params = new URLSearchParams(current.startsWith("?") ? current.slice(1) : current);
  params.set("view", "eye");
  params.set("depth", query.depth);
  if (query.depth === "obj") params.set("body", bodyParam(query.body));
  else params.delete("body");
  if (query.cam === "2d") params.set("cam", "2d");
  else params.delete("cam");
  return params.toString();
}

export function locationPill(depth: SolaDepth, body: WorldId) {
  if (depth === "ground") return "EARTH · GROUND";
  if (depth === "system" || body === "Sun") return "SOL";
  const name = body === "Moon" ? "LUNA" : body.toUpperCase();
  const slot = SOL_INDEX[body];
  return slot ? `${name} · ${slot}` : name;
}

export function bodyKindLabel(id: WorldId) {
  const kind = WORLD_KIND[id];
  if (kind === "star") return "STAR";
  if (kind === "moon") return "MOON";
  if (kind === "dwarf") return "DWARF";
  return "PLANET";
}

export function displayName(id: WorldId) {
  if (id === "Sun") return "SOL";
  if (id === "Moon") return "LUNA";
  return id.toUpperCase();
}

export const SOLA_QUERY_KEYS = ["depth", "body", "cam"] as const;
