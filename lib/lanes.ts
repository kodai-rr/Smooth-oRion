export const SEA_LANES: { id: string; title: string; points: { lat: number; lon: number }[] }[] = [
  {
    id: "lane:north-atlantic",
    title: "North Atlantic lane",
    points: [
      { lat: 51.5, lon: 3.5 },
      { lat: 49.8, lon: -4.5 },
      { lat: 47, lon: -30 },
      { lat: 42, lon: -55 },
      { lat: 40.5, lon: -73 },
    ],
  },
  {
    id: "lane:suez",
    title: "Suez lane",
    points: [
      { lat: 31.2, lon: 32.3 },
      { lat: 33.5, lon: 28 },
      { lat: 36, lon: 15 },
      { lat: 36, lon: -5.5 },
      { lat: 48, lon: -6 },
    ],
  },
  {
    id: "lane:malacca",
    title: "Malacca lane",
    points: [
      { lat: 1.3, lon: 103.8 },
      { lat: 3, lon: 100.5 },
      { lat: 6, lon: 98 },
      { lat: 8, lon: 80 },
      { lat: 13, lon: 55 },
      { lat: 23, lon: 58 },
    ],
  },
  {
    id: "lane:cape",
    title: "Cape lane",
    points: [
      { lat: 22, lon: 114 },
      { lat: 1, lon: 103 },
      { lat: -6, lon: 80 },
      { lat: -34, lon: 26 },
      { lat: -34, lon: 18 },
      { lat: 5, lon: -5 },
    ],
  },
  {
    id: "lane:panama",
    title: "Panama lane",
    points: [
      { lat: 40.5, lon: -73 },
      { lat: 25, lon: -80 },
      { lat: 9.2, lon: -79.8 },
      { lat: 8, lon: -85 },
      { lat: 20, lon: -110 },
      { lat: 34, lon: -120 },
    ],
  },
  {
    id: "lane:pacific",
    title: "North Pacific lane",
    points: [
      { lat: 35, lon: 140 },
      { lat: 42, lon: 170 },
      { lat: 45, lon: -160 },
      { lat: 38, lon: -130 },
      { lat: 34, lon: -120 },
    ],
  },
];

function course(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  const dy = to.lat - from.lat;
  const dx = to.lon - from.lon;
  const degrees = (Math.atan2(dx, dy) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

export function laneMarkers() {
  return SEA_LANES.map((lane) => {
    const index = Math.floor(lane.points.length / 2);
    const point = lane.points[index];
    const previous = lane.points[Math.max(0, index - 1)];
    return {
      id: lane.id,
      layer: "lane" as const,
      title: lane.title,
      detail: "Shipping lane · 18 kt",
      lat: point.lat,
      lon: point.lon,
      heading: course(previous, point),
      speed: 9.26,
    };
  });
}
