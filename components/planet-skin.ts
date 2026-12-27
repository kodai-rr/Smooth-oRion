import { DOSSIER, type WorldId } from "@/lib/solar";

type Tex = { w: number; h: number; data: Uint8ClampedArray };

const cache = new Map<WorldId, Tex>();
const maps = new Map<WorldId, Tex>();
const started = new Set<WorldId>();
const listeners = new Set<() => void>();

const MAP_SRC: Partial<Record<WorldId, string>> = {
  Mercury: "/worlds/mercury.jpg",
  Venus: "/worlds/venus.jpg",
  Earth: "/worlds/earth.jpg",
  Moon: "/worlds/moon.jpg",
  Mars: "/worlds/mars.jpg",
  Jupiter: "/worlds/jupiter.jpg",
  Saturn: "/worlds/saturn.jpg",
  Neptune: "/worlds/neptune.jpg",
  Pluto: "/worlds/pluto.jpg",
};

export function worldAtlas(id: WorldId) {
  if (id === "Moon") return "NASA SVS · LRO";
  if (id === "Mercury") return "NASA / JPL · Mariner 10";
  if (MAP_SRC[id]) return "NASA 3D Resources";
  return "";
}

export function watchWorldMaps(listener: () => void) {
  listeners.add(listener);
  loadWorldMaps();
  return () => {
    listeners.delete(listener);
  };
}

function loadWorldMaps() {
  if (typeof document === "undefined") return;
  for (const [id, src] of Object.entries(MAP_SRC) as [WorldId, string][]) {
    if (started.has(id)) continue;
    started.add(id);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      maps.set(id, { w: canvas.width, h: canvas.height, data: frame.data });
      for (const notify of listeners) notify();
    };
    image.src = src;
  }
}

function noise(x: number, y: number) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function mix(a: number[], b: number[], t: number) {
  return a.map((channel, index) => Math.round(channel + (b[index] - channel) * t));
}

function inside(lon: number, lat: number, cx: number, cy: number, rx: number, ry: number) {
  const dx = (lon - cx) / rx;
  const dy = (lat - cy) / ry;
  return dx * dx + dy * dy < 1;
}

function tone(id: WorldId, lon: number, lat: number) {
  const n = noise(lon * 0.15, lat * 0.15);
  const fine = noise(lon * 1.7, lat * 1.7);
  if (id === "Sun") return mix([255, 214, 92], [232, 92, 24], fine * 0.85);
  if (id === "Mercury") {
    const crater = fine > 0.86 ? 0.45 : fine > 0.8 ? 0.75 : 1;
    return [Math.round(168 * crater + n * 18), Math.round(160 * crater + n * 14), Math.round(150 * crater + n * 10)];
  }
  if (id === "Venus") return mix([236, 214, 150], [255, 244, 214], 0.35 + n * 0.4);
  if (id === "Earth") {
    if (Math.abs(lat) > 72) return [236, 244, 248];
    const land =
      inside(lon, lat, -100, 42, 32, 20) ||
      inside(lon, lat, -90, 18, 14, 10) ||
      inside(lon, lat, -62, -15, 16, 30) ||
      inside(lon, lat, 18, 6, 22, 30) ||
      inside(lon, lat, 12, 50, 18, 14) ||
      inside(lon, lat, 78, 42, 42, 22) ||
      inside(lon, lat, 102, 8, 18, 14) ||
      inside(lon, lat, 134, -24, 18, 12);
    const base = land ? [46, 128, 72] : [18, 86, 158];
    return fine > 0.78 ? mix(base, [255, 255, 255], 0.72) : base;
  }
  if (id === "Moon") {
    const mare = inside(lon, lat, -20, 18, 28, 16) || inside(lon, lat, 30, -8, 22, 14);
    const shade = mare ? 92 : fine > 0.88 ? 120 : 176;
    return [shade, shade - 2, shade - 6];
  }
  if (id === "Mars") {
    if (Math.abs(lat) > 78) return [236, 228, 220];
    const dark = inside(lon, lat, 70, 10, 30, 16);
    return dark ? [92, 42, 28] : mix([176, 78, 42], [214, 126, 78], n);
  }
  if (id === "Jupiter" || id === "Saturn") {
    const band = Math.sin(lat * 0.22) * 0.5 + 0.5;
    const pale = id === "Saturn" ? [236, 214, 168] : [242, 210, 164];
    const deep = id === "Saturn" ? [168, 122, 72] : [154, 86, 48];
    const color = mix(deep, pale, band);
    if (id === "Jupiter" && inside(lon, lat, 48, -18, 16, 9)) return [176, 64, 42];
    return color;
  }
  if (id === "Uranus") return mix([150, 230, 224], [214, 255, 250], 0.4 + n * 0.35);
  if (id === "Neptune") {
    const storm = inside(lon, lat, 20, -30, 12, 7);
    return storm ? [220, 230, 255] : mix([28, 52, 150], [70, 104, 210], n);
  }
  const heart = inside(lon, lat, 170, -10, 28, 18);
  return heart ? [236, 214, 196] : mix([150, 114, 90], [196, 164, 132], n);
}

function texture(id: WorldId): Tex {
  const cached = cache.get(id);
  if (cached) return cached;
  const w = 360;
  const h = 180;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const lat = 90 - (y / h) * 180;
    for (let x = 0; x < w; x += 1) {
      const lon = (x / w) * 360 - 180;
      const [r, g, b] = tone(id, lon, lat);
      const index = (y * w + x) * 4;
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = 255;
    }
  }
  const next = { w, h, data };
  cache.set(id, next);
  return next;
}

function rings(context: CanvasRenderingContext2D, x: number, y: number, radius: number, front: boolean) {
  context.save();
  context.translate(x, y);
  context.rotate(-0.4);
  context.scale(1, 0.34);
  context.beginPath();
  context.arc(0, 0, radius * 1.9, front ? 0.15 : Math.PI + 0.15, front ? Math.PI - 0.15 : Math.PI * 2 - 0.15);
  context.strokeStyle = front ? "rgba(236, 220, 186, 0.95)" : "rgba(176, 154, 112, 0.7)";
  context.lineWidth = Math.max(1.4, radius * 0.28);
  context.stroke();
  context.restore();
}

export function glowReach(id: WorldId) {
  if (id === "Venus") return 1.55;
  if (id === "Sun") return 2.15;
  if (id === "Earth") return 1.32;
  return 1.2;
}

export function paintWorldGlow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  id: WorldId,
) {
  const dossier = DOSSIER[id];
  if (!dossier.limb || radius < 2) return;
  const reach = glowReach(id);
  const glow = context.createRadialGradient(x, y, radius * 0.82, x, y, radius * reach);
  glow.addColorStop(0, "rgba(0,0,0,0)");
  glow.addColorStop(id === "Sun" ? 0.35 : 0.58, dossier.limb);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = glow;
  context.beginPath();
  context.arc(x, y, radius * reach, 0, Math.PI * 2);
  context.fill();
}

export function paintWorld(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  id: WorldId,
  yaw = 0.7,
  pitch = 0.3,
  withGlow = true,
) {
  if (radius < 2) return;
  if (id === "Saturn") rings(context, x, y, radius, false);
  if (withGlow) paintWorldGlow(context, x, y, radius, id);
  const tex = maps.get(id) ?? texture(id);
  const span = Math.ceil(radius * 2);
  const off = document.createElement("canvas");
  off.width = span;
  off.height = span;
  const target = off.getContext("2d");
  if (!target) return;
  const image = target.createImageData(span, span);
  const pixels = image.data;
  const step = radius > 90 ? 2 : 1;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  for (let py = -radius; py <= radius; py += step) {
    const half = Math.sqrt(Math.max(0, radius * radius - py * py));
    for (let px = -half; px <= half; px += step) {
      let nx = px / radius;
      let ny = -py / radius;
      let nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const y1 = ny * cosP - nz * sinP;
      const z1 = ny * sinP + nz * cosP;
      ny = y1;
      nz = z1;
      const x2 = nx * cosY + nz * sinY;
      const z2 = -nx * sinY + nz * cosY;
      nx = x2;
      nz = z2;
      const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
      const lon = Math.atan2(nx, nz);
      let u = (lon / (Math.PI * 2) + 0.5) * tex.w;
      let v = (0.5 - lat / Math.PI) * tex.h;
      u = ((u % tex.w) + tex.w) % tex.w;
      v = Math.max(0, Math.min(tex.h - 1, v));
      const index = (Math.floor(v) * tex.w + Math.floor(u)) * 4;
      let red = tex.data[index];
      let green = tex.data[index + 1];
      let blue = tex.data[index + 2];
      if (id === "Mercury" && red > 242 && green > 242 && blue > 242) {
        const filled = tone(id, (lon * 180) / Math.PI, (lat * 180) / Math.PI);
        red = filled[0];
        green = filled[1];
        blue = filled[2];
      }
      const light = id === "Sun" ? 1 : Math.max(0.16, 0.28 + nz * 0.85);
      red = Math.min(255, red * light) | 0;
      green = Math.min(255, green * light) | 0;
      blue = Math.min(255, blue * light) | 0;
      const ox = Math.round(px + radius);
      const oy = Math.round(py + radius);
      for (let dy = 0; dy < step; dy += 1) {
        for (let dx = 0; dx < step; dx += 1) {
          const sx = ox + dx;
          const sy = oy + dy;
          if (sx < 0 || sy < 0 || sx >= span || sy >= span) continue;
          const at = (sy * span + sx) * 4;
          pixels[at] = red;
          pixels[at + 1] = green;
          pixels[at + 2] = blue;
          pixels[at + 3] = 255;
        }
      }
    }
  }
  target.putImageData(image, 0, 0);
  context.drawImage(off, x - radius, y - radius);
  if (id === "Saturn") rings(context, x, y, radius, true);
}
