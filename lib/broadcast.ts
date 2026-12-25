export type FeedKind = "tv" | "radio" | "camera";

export type Broadcast = {
  id: string;
  kind: FeedKind;
  title: string;
  detail: string;
  stream?: string;
  still?: string;
  credit: string;
};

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
  },
  {
    id: "kilauea-west",
    kind: "camera",
    title: "Kīlauea west",
    detail: "Halemaʻumaʻu crater, public USGS camera",
    still: "https://volcanoes.usgs.gov/observatories/hvo/cams/V1cam/images/M.jpg",
    credit: "USGS Hawaiian Volcano Observatory",
  },
  {
    id: "kilauea-panorama",
    kind: "camera",
    title: "Kīlauea rim",
    detail: "Summit panorama, public USGS camera",
    still: "https://volcanoes.usgs.gov/observatories/hvo/cams/KWcam/images/M.jpg",
    credit: "USGS Hawaiian Volcano Observatory",
  },
];

export const LIVE_STATIONS = BROADCASTS.filter((item) => item.kind === "tv" || item.kind === "radio");

export function stationById(id: string) {
  return LIVE_STATIONS.find((item) => item.id === id) ?? null;
}

export function isStationRef(value: string) {
  return Boolean(stationById(value)) || /^(free|org|radio):[A-Za-z0-9][A-Za-z0-9._@+-]{0,80}$/.test(value) || /^archive:[A-Za-z0-9][A-Za-z0-9._@+-]{0,160}$/.test(value) || /^commons:[0-9]{1,16}$/.test(value);
}
