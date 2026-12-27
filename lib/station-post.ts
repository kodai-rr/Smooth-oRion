const TOKEN = /(?:^|\s)station:((?:free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}|archive:[A-Za-z0-9][A-Za-z0-9._@+-]{0,160}|commons:[0-9]{1,16}|[A-Za-z0-9][A-Za-z0-9._-]{0,40})(?=\s|$)/;
const BUILTIN: Record<string, string> = { dw: "DW", "nasa-tv": "NASA TV", npr: "NPR", soma: "Groove Salad", fip: "FIP", goes: "GOES-19", "kilauea-west": "Kīlauea west", "kilauea-panorama": "Kīlauea rim" };

function shareStation(id: string) {
  return Boolean(BUILTIN[id]) || /^(free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}$/.test(id) || /^archive:[A-Za-z0-9][A-Za-z0-9._@+-]{0,160}$/.test(id) || /^commons:[0-9]{1,16}$/.test(id);
}

export function stationToken(id: string) {
  return `station:${id}`;
}

export function readStationToken(text: string) {
  const match = text.trim().match(TOKEN);
  const id = match?.[1] || "";
  return id && shareStation(id) ? id : "";
}

export function stationCaption(text: string) {
  return text.replace(TOKEN, " ").replace(/\s+—\s*$/g, "").replace(/\s+/g, " ").trim();
}

export function stationPostText(caption: string, id: string) {
  const title = caption.replace(/\s+/g, " ").trim().slice(0, 120);
  const token = stationToken(id);
  return title ? `${title} — ${token}` : token;
}

export function stationPostTitle(caption: string, id: string) {
  const title = caption.replace(/\s+/g, " ").trim().slice(0, 120);
  if (title) return title;
  return BUILTIN[id] || "Live stream";
}
