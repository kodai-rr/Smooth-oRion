export type FeedKind = "tv" | "radio" | "camera";

export type Broadcast = {
  id: string;
  kind: FeedKind;
  title: string;
  detail: string;
  stream?: string;
  still?: string;
  credit: string;
  lat?: number;
  lon?: number;
};

function hvo(id: string, title: string, detail: string, lat: number, lon: number, cam: string): Broadcast {
  return {
    id,
    kind: "camera",
    title,
    detail,
    still: `https://volcanoes.usgs.gov/observatories/hvo/cams/${cam}/images/M.jpg`,
    credit: "USGS Hawaiian Volcano Observatory",
    lat,
    lon,
  };
}

export const BROADCASTS: Broadcast[] = [
  {
    id: "dw",
    kind: "tv",
    title: "DW",
    detail: "Public international television",
    stream: "https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8",
    credit: "Deutsche Welle",
  },
  {
    id: "nasa-tv",
    kind: "tv",
    title: "NASA TV",
    detail: "Public mission coverage",
    stream: "https://ntv1.akamaized.net/hls/live/2014075/NASA-NTV1-HLS/master.m3u8",
    credit: "NASA",
  },
  {
    id: "npr",
    kind: "radio",
    title: "NPR",
    detail: "Public radio news",
    stream: "https://npr-ice.streamguys1.com/live.mp3",
    credit: "NPR",
  },
  {
    id: "soma",
    kind: "radio",
    title: "Groove Salad",
    detail: "SomaFM public stream",
    stream: "https://ice6.somafm.com/groovesalad-128-mp3",
    credit: "SomaFM",
  },
  {
    id: "fip",
    kind: "radio",
    title: "FIP",
    detail: "Radio France public stream",
    stream: "https://icecast.radiofrance.fr/fip-midfi.mp3",
    credit: "Radio France",
  },
  {
    id: "goes",
    kind: "camera",
    title: "GOES-19",
    detail: "Full-disk earth, updated through the day",
    still: "https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/678x678.jpg",
    credit: "NOAA / NESDIS",
    lat: 0,
    lon: -75.2,
  },
  {
    id: "goes-18",
    kind: "camera",
    title: "GOES-18",
    detail: "West full-disk earth, updated through the day",
    still: "https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/678x678.jpg",
    credit: "NOAA / NESDIS",
    lat: 0,
    lon: -137.2,
  },
  hvo("kilauea-west", "Kīlauea west", "Halemaʻumaʻu crater, public USGS camera", 19.4085, -155.2865, "V1cam"),
  hvo("kilauea-panorama", "Kīlauea rim", "Summit panorama, public USGS camera", 19.4175, -155.29, "KWcam"),
  hvo("kilauea-east", "Kīlauea east crater", "East Halemaʻumaʻu crater, public USGS camera", 19.4075, -155.2785, "V2cam"),
  hvo("kilauea-south", "Kīlauea south crater", "South Halemaʻumaʻu crater, public USGS camera", 19.4035, -155.283, "V3cam"),
  hvo("kilauea-thermal", "Kīlauea thermal", "Halemaʻumaʻu thermal image from the west rim", 19.4165, -155.291, "F1cam"),
  hvo("kilauea-block", "Kīlauea down-dropped block", "Caldera down-dropped block and Halemaʻumaʻu", 19.412, -155.268, "B1cam"),
  hvo("kilauea-lake", "Kīlauea lava lake", "Halemaʻumaʻu from the down-dropped block", 19.409, -155.276, "B2cam"),
  hvo("kilauea-uekahuna", "Kīlauea Uēkahuna", "Kaluapele from Uēkahuna bluff", 19.4265, -155.2875, "K2cam"),
  hvo("kilauea-strip", "Kīlauea from Strip Road", "Kīlauea summit from Mauna Loa Strip Road", 19.47, -155.38, "KPcam"),
  hvo("kilauea-south-rim", "Kīlauea south rim", "Halemaʻumaʻu from the south side of the crater", 19.401, -155.2845, "S2cam"),
  hvo("kilauea-swrz", "Kīlauea southwest rift", "Upper Southwest Rift Zone, view to the south", 19.37, -155.34, "S1cam"),
  hvo("kilauea-hilina", "Hilina Pali", "Middle and upper SWRZ and summit from Hilina Pali", 19.295, -155.305, "MITDcam"),
  hvo("kilauea-maunaulu", "Maunaulu", "Upper East Rift Zone from Maunaulu", 19.368, -155.207, "KOcam"),
  hvo("kilauea-mauna-ulu-cam", "Mauna Ulu", "Mauna Ulu camera, public USGS feed", 19.366, -155.21, "MUcam"),
  hvo("puu-oo-east", "Puʻu ʻŌʻō east", "Puʻu ʻŌʻō east flank", 19.388, -155.09, "PEcam"),
  hvo("puu-oo-west", "Puʻu ʻŌʻō west", "Puʻu ʻŌʻō west flank", 19.387, -155.11, "PWcam"),
  hvo("holei-pali", "Hōlei Pali", "Hōlei Pali camera, public USGS feed", 19.318, -155.145, "HPcam"),
  hvo("leilani", "Leilani Estates", "Fissures in Leilani Estates from Puʻu Honuaʻula", 19.468, -154.905, "PGcam"),
  hvo("mauna-loa-summit", "Mauna Loa summit", "Mokuʻāweoweo caldera from the northwest rim", 19.485, -155.605, "MLcam"),
  hvo("mauna-loa-thermal", "Mauna Loa thermal", "Mokuʻāweoweo thermal from the northwest rim", 19.484, -155.604, "MTcam"),
  hvo("mauna-loa-south", "Mauna Loa south rim", "Mokuʻāweoweo caldera from the south rim", 19.462, -155.592, "MOcam"),
  hvo("mauna-loa-south-thermal", "Mauna Loa south pit", "South pit thermal from the south rim", 19.458, -155.595, "MSTcam"),
  hvo("hualalai", "Hualālai", "Mauna Loa northwest flank from Hualālai", 19.692, -155.87, "HLcam"),
  hvo("mauna-kea", "Mauna Kea view", "Mauna Loa summit and northeast rift from Mauna Kea", 19.822, -155.468, "MKcam"),
  hvo("mauna-kea-2", "Mauna Kea view 2", "Mauna Loa summit and northeast rift from Mauna Kea", 19.823, -155.469, "MK2cam"),
  hvo("mauna-loa-m2", "Mauna Loa middle rift", "Middle part of Mauna Loa southwest rift zone", 19.3, -155.7, "M2cam"),
  hvo("mauna-loa-m3", "Mauna Loa upper rift", "Upper part of Mauna Loa southwest rift zone", 19.4, -155.65, "M3cam"),
  hvo("mauna-loa-south-point", "South Point", "Mauna Loa southwest rift from the South Point area", 18.91, -155.68, "MSPcam"),
  hvo("mauna-loa-mdl", "Mauna Loa rift middle", "Mauna Loa middle southwest rift zone", 19.25, -155.72, "MDLcam"),
];

export const LIVE_STATIONS = BROADCASTS.filter((item) => item.kind === "tv" || item.kind === "radio");

export function stationById(id: string) {
  return BROADCASTS.find((item) => item.id === id) ?? null;
}

export function isStationRef(value: string) {
  return Boolean(stationById(value)) || /^(free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}$/.test(value) || /^archive:[A-Za-z0-9][A-Za-z0-9._@+-]{0,160}$/.test(value) || /^commons:[0-9]{1,16}$/.test(value);
}

export type PublicCamera = Broadcast & { kind: "camera"; still: string; lat: number; lon: number };

export function publicCameras(): PublicCamera[] {
  return BROADCASTS.filter((item): item is PublicCamera => (
    item.kind === "camera"
    && typeof item.still === "string"
    && item.still.startsWith("https://")
    && typeof item.lat === "number"
    && typeof item.lon === "number"
  ));
}

export function cameraMarkers() {
  return publicCameras().map((camera) => ({
    id: `camera:${camera.id}`,
    layer: "camera" as const,
    title: camera.title,
    detail: camera.detail,
    lat: camera.lat,
    lon: camera.lon,
    still: camera.still,
    credit: camera.credit,
  }));
}

export function cameraStillUrl(still: string, stamp = Date.now()) {
  const join = still.includes("?") ? "&" : "?";
  return `${still}${join}t=${Math.floor(stamp / 20000)}`;
}
