export type Clusterable = {
  id: string;
  lat: number;
  lon: number;
  layer: string;
};

export type ClusterPin<T extends Clusterable> = {
  id: string;
  lat: number;
  lon: number;
  layer: string;
  count: number;
  members: T[];
};

const ALWAYS_SPLIT = new Set(["camera", "quake", "storm", "launch", "event"]);

export function clusterPins<T extends Clusterable>(
  items: T[],
  project: (item: T) => { x: number; y: number },
  options: { radius?: number; zoom: number; selectedId?: string | null } ,
): ClusterPin<T>[] {
  const radius = options.radius ?? (options.zoom >= 8 ? 22 : options.zoom >= 6 ? 34 : 46);
  const placed: ClusterPin<T>[] = [];
  for (const item of items) {
    const point = project(item);
    const selected = item.id === options.selectedId;
    const cameraCluster = item.layer === "camera" && options.zoom < 8;
    const keepAlone = selected || (ALWAYS_SPLIT.has(item.layer) && !cameraCluster) || options.zoom >= 9;
    if (!keepAlone) {
      const near = placed.find((pin) => {
        if (!pin.members[0] || pin.members[0].id === options.selectedId) return false;
        if (item.layer === "camera" && pin.members[0].layer !== "camera") return false;
        if (item.layer !== "camera" && pin.members[0].layer === "camera") return false;
        if (ALWAYS_SPLIT.has(pin.members[0].layer) && pin.members[0].layer !== "camera") return false;
        const other = project(pin.members[0]);
        return Math.hypot(other.x - point.x, other.y - point.y) < radius;
      });
      if (near) {
        near.members.push(item);
        near.count = near.members.length;
        near.lat = near.members.reduce((sum, member) => sum + member.lat, 0) / near.count;
        near.lon = near.members.reduce((sum, member) => sum + member.lon, 0) / near.count;
        near.id = `cluster:${near.members[0].id}:${near.count}`;
        near.layer = near.members.every((member) => member.layer === near.members[0].layer) ? near.members[0].layer : "flight";
        continue;
      }
    }
    placed.push({
      id: item.id,
      lat: item.lat,
      lon: item.lon,
      layer: item.layer,
      count: 1,
      members: [item],
    });
  }
  return placed;
}
