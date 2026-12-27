"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DOSSIER, geoPoint, helioPoint, jovianMoons, solarReading, WORLDS, worldById, type SkyPoint, type WorldId } from "@/lib/solar";
import { bodyKindLabel, displayName, type SolaCam, type SolaDepth } from "@/lib/sola-view";
import { paintWorld, paintWorldGlow, watchWorldMaps } from "./planet-skin";
import { SolaCrumb } from "./sola-crumb";

type Hit = { id: WorldId; x: number; y: number; r: number };
type LabelSpot = { id: WorldId; x: number; y: number; name: string; kind: string; show: boolean };
type Camera = { yaw: number; pitch: number; dist: number; tx: number; ty: number; tz: number };
type Fly = { from: Camera; to: Camera; start: number; dur: number };

const PLANETS = WORLDS.filter((item) => item.id !== "Sun" && item.id !== "Moon");
const PITCH_3D = 0.92;
const PITCH_2D = 0.08;
const DIST_SYS = 13.1;
const DIST_OBJ = 2.85;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function reducedMotion() {
  return typeof document !== "undefined" && document.documentElement.dataset.motion === "reduced";
}

function compress(point: SkyPoint): SkyPoint {
  const radius = Math.hypot(point.x, point.y, point.z);
  if (radius < 1e-9) return { x: 0, y: 0, z: 0 };
  const shown = 0.72 + Math.log(1 + radius * 2.6) * 2.28;
  return { x: (point.x / radius) * shown, y: (point.y / radius) * shown, z: (point.z / radius) * shown };
}

function localScale(focus: WorldId) {
  if (focus === "Earth" || focus === "Moon") return 520;
  if (focus === "Jupiter") return 42;
  if (focus === "Mars") return 70;
  if (focus === "Saturn") return 28;
  return 36;
}

function viewPoint(id: WorldId, date: Date, depth: SolaDepth, focus: WorldId): SkyPoint {
  if (depth === "obj" && focus !== "Sun") {
    const originId = focus === "Moon" ? "Earth" : focus;
    const origin = helioPoint(originId, date);
    const here = id === "Moon" && originId === "Earth" ? helioPoint("Earth", date) : helioPoint(id, date);
    const moon = id === "Moon" ? geoPoint("Moon", date) : null;
    const raw = moon
      ? { x: moon.x, y: moon.y, z: moon.z }
      : { x: here.x - origin.x, y: here.y - origin.y, z: here.z - origin.z };
    if (id === originId || (originId === "Earth" && id === "Earth")) return { x: 0, y: 0, z: 0 };
    const scale = localScale(originId);
    return { x: raw.x * scale, y: raw.y * scale, z: raw.z * scale };
  }
  return compress(helioPoint(id, date));
}

function project(point: SkyPoint, camera: Camera, width: number, height: number) {
  const dx = point.x - camera.tx;
  const dy = point.y - camera.ty;
  const dz = point.z - camera.tz;
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const x1 = dx * cosY - dy * sinY;
  const y1 = dx * sinY + dy * cosY;
  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);
  const y2 = y1 * cosP - dz * sinP;
  const z2 = y1 * sinP + dz * cosP;
  const persp = camera.dist / Math.max(0.35, camera.dist + z2 * 0.18);
  const reach = Math.min(width, height) * 0.42;
  const px = reach / camera.dist;
  return {
    x: width / 2 + x1 * px * persp,
    y: height / 2 - y2 * px * persp,
    z: z2,
    s: persp,
  };
}

function unprojectEcliptic(sx: number, sy: number, camera: Camera, width: number, height: number): SkyPoint {
  const reach = Math.min(width, height) * 0.42;
  const px = reach / camera.dist;
  const x1 = (sx - width / 2) / px;
  const y2 = (height / 2 - sy) / px;
  const cosP = Math.cos(camera.pitch);
  const y1 = Math.abs(cosP) < 0.08 ? y2 : y2 / cosP;
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  return {
    x: camera.tx + x1 * cosY + y1 * sinY,
    y: camera.ty - x1 * sinY + y1 * cosY,
    z: camera.tz,
  };
}

function overviewCamera(cam: SolaCam): Camera {
  return { yaw: 0.42, pitch: cam === "2d" ? PITCH_2D : PITCH_3D, dist: DIST_SYS, tx: 0, ty: 0, tz: 0 };
}

function focusCamera(focus: WorldId, date: Date, cam: SolaCam): Camera {
  const point = viewPoint(focus === "Moon" ? "Earth" : focus, date, "obj", focus === "Moon" ? "Earth" : focus);
  const dist = focus === "Moon" ? 1.55 : focus === "Jupiter" ? 2.8 : DIST_OBJ;
  return {
    yaw: 0.55,
    pitch: cam === "2d" ? PITCH_2D : 0.78,
    dist,
    tx: point.x,
    ty: point.y,
    tz: point.z,
  };
}

function mixCamera(from: Camera, to: Camera, t: number): Camera {
  return {
    yaw: lerp(from.yaw, to.yaw, t),
    pitch: lerp(from.pitch, to.pitch, t),
    dist: lerp(from.dist, to.dist, t),
    tx: lerp(from.tx, to.tx, t),
    ty: lerp(from.ty, to.ty, t),
    tz: lerp(from.tz, to.tz, t),
  };
}

function bodyRadius(id: WorldId, depth: SolaDepth, selected: boolean) {
  if (id === "Sun") return depth === "obj" ? 18 : 22;
  const km = DOSSIER[id].radiusKm;
  const base = depth === "obj" ? Math.min(54, 16 + Math.log10(km) * 6.2) : Math.min(13, 3.4 + Math.log10(km) * 1.45);
  return selected ? base * 1.12 : base;
}

function moonOrbit(date: Date, steps = 96): SkyPoint[] {
  const scale = localScale("Earth");
  const points: SkyPoint[] = [];
  for (let step = 0; step < steps; step += 1) {
    const when = new Date(date.getTime() + (step / steps) * 27.322 * 86_400_000);
    const moon = geoPoint("Moon", when);
    points.push({ x: moon.x * scale, y: moon.y * scale, z: moon.z * scale });
  }
  return points;
}

export default function SolarMap({
  depth,
  world,
  date,
  cam,
  trails,
  labels,
  moonOrbits,
  orbitSpeed,
  satellites = 0,
  comets = [],
  onCam,
  onTrails,
  onLabels,
  onMoonOrbits,
  onOrbitSpeed,
  onSelect,
  onBack,
  onDepth,
  onDropGround,
}: {
  depth: SolaDepth;
  world: WorldId;
  date: Date;
  cam: SolaCam;
  trails: boolean;
  labels: boolean;
  moonOrbits: boolean;
  orbitSpeed: number;
  satellites?: number;
  comets?: { name: string; x: number; y: number; z?: number; sunAu?: number; earthAu?: number; orbit: { x: number; y: number }[] }[];
  onCam: (next: SolaCam) => void;
  onTrails: (next: boolean) => void;
  onLabels: (next: boolean) => void;
  onMoonOrbits: (next: boolean) => void;
  onOrbitSpeed: (next: number) => void;
  onSelect: (id: WorldId) => void;
  onBack: () => void;
  onDepth: (next: SolaDepth) => void;
  onDropGround: () => void;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>(overviewCamera(cam));
  const fly = useRef<Fly | null>(null);
  const inertia = useRef({ yaw: 0, pitch: 0 });
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number; moved: number; t: number } | null>(null);
  const hits = useRef<Hit[]>([]);
  const sprites = useRef(new Map<string, HTMLCanvasElement>());
  const stars = useRef<{ x: number; y: number; r: number; a: number }[]>([]);
  const starSize = useRef({ width: 0, height: 0 });
  const sim = useRef(date.getTime());
  const lastFrame = useRef(performance.now());
  const labelNodes = useRef(new Map<WorldId, HTMLDivElement>());
  const [size, setSize] = useState({ width: 800, height: 560 });
  const [atlas, setAtlas] = useState(0);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [inspectAt, setInspectAt] = useState(() => date.getTime());
  const focused = depth === "obj" && world !== "Sun";
  const inspect = focused ? world : null;
  const reading = useMemo(() => solarReading(inspect ?? "Sun", new Date(inspectAt)), [inspect, inspectAt]);

  useEffect(() => {
    if (Math.abs(date.getTime() - sim.current) > 5000) {
      sim.current = date.getTime();
      setInspectAt(date.getTime());
    }
  }, [date]);

  useEffect(() => {
    const timer = window.setInterval(() => setInspectAt(sim.current), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => watchWorldMaps(() => {
    sprites.current.clear();
    setAtlas((value) => value + 1);
  }), []);

  useEffect(() => {
    const target = focused ? focusCamera(world, new Date(sim.current), cam) : overviewCamera(cam);
    if (reducedMotion()) {
      camera.current = target;
      fly.current = null;
      return;
    }
    fly.current = { from: { ...camera.current }, to: target, start: performance.now(), dur: 780 };
  }, [depth, world, cam, focused]);

  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const before = unprojectEcliptic(sx, sy, camera.current, size.width, size.height);
      const gain = event.ctrlKey ? 0.01 : 0.00135;
      const next = clamp(camera.current.dist * Math.exp(event.deltaY * gain), focused ? 0.72 : 3.2, focused ? 8 : 22);
      camera.current = { ...camera.current, dist: next };
      const after = unprojectEcliptic(sx, sy, camera.current, size.width, size.height);
      camera.current = {
        ...camera.current,
        tx: camera.current.tx + (before.x - after.x),
        ty: camera.current.ty + (before.y - after.y),
      };
      fly.current = null;
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [focused, size.width, size.height]);

  useEffect(() => {
    let frame = 0;
    const draw = (now: number) => {
      const dt = Math.min(48, now - lastFrame.current);
      lastFrame.current = now;
      if (orbitSpeed !== 0) sim.current += dt * orbitSpeed;
      if (fly.current) {
        const t = clamp((now - fly.current.start) / fly.current.dur, 0, 1);
        camera.current = mixCamera(fly.current.from, fly.current.to, ease(t));
        if (t >= 1) fly.current = null;
      } else if (!drag.current) {
        camera.current = {
          ...camera.current,
          yaw: camera.current.yaw + inertia.current.yaw,
          pitch: cam === "2d" ? PITCH_2D : clamp(camera.current.pitch + inertia.current.pitch, 0.12, 1.28),
        };
        inertia.current.yaw *= 0.92;
        inertia.current.pitch *= 0.92;
        if (Math.abs(inertia.current.yaw) < 0.00005) inertia.current.yaw = 0;
        if (Math.abs(inertia.current.pitch) < 0.00005) inertia.current.pitch = 0;
      }

      const node = canvas.current;
      const sky = new Date(sim.current);
      if (node) paint(node, sky);
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [size, depth, world, cam, trails, labels, moonOrbits, orbitSpeed, focused, atlas, comets]);

  function sprite(id: WorldId, radius: number) {
    const key = `${id}:${Math.round(radius)}:${atlas}`;
    const cached = sprites.current.get(key);
    if (cached) return cached;
    const span = Math.ceil(radius * 2 + 4);
    const off = document.createElement("canvas");
    off.width = span;
    off.height = span;
    const context = off.getContext("2d");
    if (context) paintWorld(context, span / 2, span / 2, radius, id, 0.7, 0.28, false);
    sprites.current.set(key, off);
    return off;
  }

  function paint(node: HTMLCanvasElement, sky: Date) {
    const ratio = window.devicePixelRatio || 1;
    const width = size.width;
    const height = size.height;
    if (node.width !== Math.max(1, width * ratio) || node.height !== Math.max(1, height * ratio)) {
      node.width = Math.max(1, width * ratio);
      node.height = Math.max(1, height * ratio);
    }
    const context = node.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#02050b";
    context.fillRect(0, 0, width, height);

    const nebula = context.createRadialGradient(width * 0.28, height * 0.22, 20, width * 0.28, height * 0.22, width * 0.55);
    nebula.addColorStop(0, "rgba(48, 78, 140, 0.16)");
    nebula.addColorStop(0.45, "rgba(28, 42, 88, 0.08)");
    nebula.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = nebula;
    context.fillRect(0, 0, width, height);
    const wash = context.createRadialGradient(width * 0.78, height * 0.7, 10, width * 0.78, height * 0.7, width * 0.48);
    wash.addColorStop(0, "rgba(92, 48, 110, 0.1)");
    wash.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = wash;
    context.fillRect(0, 0, width, height);

    if (stars.current.length === 0 || starSize.current.width !== width || starSize.current.height !== height) {
      const next: { x: number; y: number; r: number; a: number }[] = [];
      let seed = 23;
      for (let star = 0; star < 220; star += 1) {
        seed = (seed * 16807) % 2147483647;
        const x = ((seed % 10000) / 10000) * width;
        seed = (seed * 16807) % 2147483647;
        const y = ((seed % 10000) / 10000) * height;
        next.push({ x, y, r: seed % 9 === 0 ? 1.5 : 0.8, a: 0.28 + (seed % 70) / 100 });
      }
      stars.current = next;
      starSize.current = { width, height };
    }
    for (const star of stars.current) {
      context.fillStyle = `rgba(232, 240, 255, ${star.a})`;
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }

    const camNow = camera.current;
    const toScreen = (point: SkyPoint) => project(point, camNow, width, height);

    if (trails && !focused) {
      for (const planet of PLANETS) {
        const radius = Math.hypot(compress(helioPoint(planet.id, sky)).x, compress(helioPoint(planet.id, sky)).y, compress(helioPoint(planet.id, sky)).z);
        context.beginPath();
        for (let step = 0; step <= 128; step += 1) {
          const angle = (step / 128) * Math.PI * 2;
          const placed = toScreen({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: 0 });
          if (step === 0) context.moveTo(placed.x, placed.y);
          else context.lineTo(placed.x, placed.y);
        }
        context.strokeStyle = "rgba(186, 236, 255, 0.42)";
        context.shadowColor = "rgba(140, 220, 255, 0.35)";
        context.shadowBlur = 6;
        context.lineWidth = 1.05;
        context.stroke();
        context.shadowBlur = 0;
      }
    }

    if (trails && focused && world !== "Moon") {
      const radius = Math.max(1.15, bodyRadius(world, "obj", true) / 18);
      context.beginPath();
      for (let step = 0; step <= 96; step += 1) {
        const angle = (step / 96) * Math.PI * 2;
        const placed = toScreen({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: 0 });
        if (step === 0) context.moveTo(placed.x, placed.y);
        else context.lineTo(placed.x, placed.y);
      }
      context.strokeStyle = "rgba(186, 236, 255, 0.22)";
      context.lineWidth = 1;
      context.stroke();
    }

    if (moonOrbits && focused && (world === "Earth" || world === "Moon")) {
      const orbit = moonOrbit(sky);
      context.beginPath();
      orbit.forEach((point, index) => {
        const placed = toScreen(point);
        if (index === 0) context.moveTo(placed.x, placed.y);
        else context.lineTo(placed.x, placed.y);
      });
      context.closePath();
      context.strokeStyle = "rgba(210, 244, 255, 0.7)";
      context.shadowColor = "rgba(160, 230, 255, 0.45)";
      context.shadowBlur = 8;
      context.lineWidth = 1.2;
      context.stroke();
      context.shadowBlur = 0;
    }

    if (moonOrbits && focused && world === "Jupiter") {
      const moons = jovianMoons(sky);
      const scale = localScale("Jupiter");
      for (const moon of moons) {
        const reach = Math.hypot(moon.x, moon.y, moon.z) * scale;
        context.beginPath();
        for (let step = 0; step <= 80; step += 1) {
          const angle = (step / 80) * Math.PI * 2;
          const placed = toScreen({ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, z: Math.sin(angle) * reach * 0.08 });
          if (step === 0) context.moveTo(placed.x, placed.y);
          else context.lineTo(placed.x, placed.y);
        }
        context.strokeStyle = "rgba(210, 244, 255, 0.38)";
        context.lineWidth = 1;
        context.stroke();
      }
    }

    const sunAt = focused ? toScreen(compress(helioPoint("Sun", sky))) : toScreen({ x: 0, y: 0, z: 0 });
    if (!focused) {
      const glow = context.createRadialGradient(sunAt.x, sunAt.y, 4, sunAt.x, sunAt.y, 78);
      glow.addColorStop(0, "rgba(255, 236, 170, 0.95)");
      glow.addColorStop(0.18, "rgba(255, 186, 72, 0.55)");
      glow.addColorStop(0.55, "rgba(255, 140, 40, 0.12)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = glow;
      context.beginPath();
      context.arc(sunAt.x, sunAt.y, 78, 0, Math.PI * 2);
      context.fill();
    }

    const bodies: WorldId[] = focused
      ? world === "Moon"
        ? ["Earth", "Moon"]
        : world === "Jupiter"
          ? ["Jupiter"]
          : [world]
      : ["Sun", ...PLANETS.map((item) => item.id)];

    const nextHits: Hit[] = [];
    const nextSpots: LabelSpot[] = [];
    const drawIds = [...bodies];
    if (focused && (world === "Earth" || world === "Moon") && !drawIds.includes("Moon")) drawIds.push("Moon");
    if (focused && world === "Jupiter") {
      // moons drawn as small dots below
    }

    const placedBodies = drawIds.map((id) => {
      const point = id === "Sun" && !focused ? { x: 0, y: 0, z: 0 } : viewPoint(id, sky, focused ? "obj" : "system", world);
      const screen = toScreen(point);
      const radius = bodyRadius(id, focused ? "obj" : "system", id === world);
      return { id, screen, radius };
    }).sort((a, b) => b.screen.z - a.screen.z);

    for (const body of placedBodies) {
      if (body.screen.x < -40 || body.screen.y < -40 || body.screen.x > width + 40 || body.screen.y > height + 40) continue;
      paintWorldGlow(context, body.screen.x, body.screen.y, body.radius, body.id);
      const image = sprite(body.id, body.radius);
      context.drawImage(image, body.screen.x - image.width / 2, body.screen.y - image.height / 2);
      nextHits.push({ id: body.id, x: body.screen.x, y: body.screen.y, r: Math.max(16, body.radius + 8) });
      const inner = !focused && (body.id === "Mercury" || body.id === "Venus" || body.id === "Earth" || body.id === "Mars");
      const outward = inner ? 26 : 0;
      const awayX = inner ? body.screen.x - sunAt.x : 0;
      const awayY = inner ? body.screen.y - sunAt.y : 0;
      const away = Math.hypot(awayX, awayY) || 1;
      nextSpots.push({
        id: body.id,
        x: body.screen.x + (awayX / away) * outward,
        y: body.screen.y + body.radius + (body.id === "Sun" ? 12 : 14) + (awayY / away) * outward,
        name: displayName(body.id),
        kind: bodyKindLabel(body.id),
        show: labels,
      });
    }

    if (focused && world === "Jupiter") {
      const scale = localScale("Jupiter");
      for (const moon of jovianMoons(sky)) {
        const placed = toScreen({ x: moon.x * scale, y: moon.y * scale, z: moon.z * scale });
        context.fillStyle = "#f0e2c8";
        context.beginPath();
        context.arc(placed.x, placed.y, 3.2, 0, Math.PI * 2);
        context.fill();
      }
    }

    if (!focused) {
      for (const comet of comets) {
        const placed = toScreen(compress({ x: comet.x, y: comet.y, z: comet.z ?? 0 }));
        if (placed.x < -20 || placed.y < -20 || placed.x > width + 20 || placed.y > height + 20) continue;
        context.fillStyle = "rgba(236, 244, 255, 0.9)";
        context.beginPath();
        context.arc(placed.x, placed.y, 2.1, 0, Math.PI * 2);
        context.fill();
      }
    }

    hits.current = nextHits;
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    const ordered = [...nextSpots].sort((a, b) => {
      if (a.id === world) return -1;
      if (b.id === world) return 1;
      if (a.id === "Sun") return -1;
      if (b.id === "Sun") return 1;
      return 0;
    });
    const shown = new Set<WorldId>();
    for (const spot of ordered) {
      const w = Math.max(54, spot.name.length * 8);
      const h = 28;
      const box = { x: spot.x - w / 2, y: spot.y, w, h };
      const clash = boxes.some((other) => box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y);
      spot.show = labels && (!clash || spot.id === world || spot.id === "Sun");
      if (spot.show) {
        boxes.push(box);
        shown.add(spot.id);
      }
      const nodeLabel = labelNodes.current.get(spot.id);
      if (nodeLabel) {
        nodeLabel.style.left = `${spot.x}px`;
        nodeLabel.style.top = `${spot.y}px`;
        nodeLabel.hidden = !spot.show;
      }
    }
    for (const [id, nodeLabel] of labelNodes.current) {
      if (!shown.has(id) && !ordered.some((spot) => spot.id === id)) nodeLabel.hidden = true;
    }
    node.dataset.hits = JSON.stringify(nextHits);
    (window as Window & { __solaSystem?: unknown }).__solaSystem = {
      depth,
      world,
      cam,
      dist: camNow.dist,
      yaw: camNow.yaw,
      pitch: camNow.pitch,
      hits: nextHits,
    };
  }

  function hitTest(clientX: number, clientY: number) {
    const node = canvas.current;
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return hits.current.find((item) => Math.hypot(item.x - x, item.y - y) < item.r) ?? null;
  }

  const inspectWorld = inspect ?? "Sun";

  return (
    <div ref={shell} className="eye-map solar sola-system" data-depth={depth} data-cam={cam}>
      <canvas
        ref={canvas}
        aria-label="Solar system"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, yaw: camera.current.yaw, pitch: camera.current.pitch, moved: 0, t: performance.now() };
          inertia.current = { yaw: 0, pitch: 0 };
          fly.current = null;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const dx = event.clientX - drag.current.x;
          const dy = event.clientY - drag.current.y;
          drag.current.moved = Math.max(drag.current.moved, Math.hypot(dx, dy));
          const yaw = drag.current.yaw + dx * 0.0055;
          const pitch = cam === "2d" ? PITCH_2D : clamp(drag.current.pitch + dy * 0.0042, 0.12, 1.28);
          inertia.current = { yaw: (yaw - camera.current.yaw) * 0.35, pitch: (pitch - camera.current.pitch) * 0.35 };
          camera.current = { ...camera.current, yaw, pitch };
        }}
        onPointerUp={(event) => {
          const moved = drag.current?.moved ?? 0;
          drag.current = null;
          if (moved > 5) return;
          const hit = hitTest(event.clientX, event.clientY);
          if (hit) onSelect(hit.id);
          else if (focused) onBack();
        }}
      />

      {WORLDS.filter((item) => item.id !== "Moon" || focused).map((item) => (
        <div
          key={item.id}
          className="sola-label"
          hidden
          ref={(node) => {
            if (node) labelNodes.current.set(item.id, node);
            else labelNodes.current.delete(item.id);
          }}
        >
          <strong>{displayName(item.id)}</strong>
          <small>{bodyKindLabel(item.id)}</small>
        </div>
      ))}

      <SolaCrumb depth={depth} world={world} onBack={onBack} onDepth={onDepth} />

      {inspect ? (
        <aside className="sola-inspect" aria-label={`${worldById(inspectWorld).label} inspector`}>
          <p className="eyebrow">{bodyKindLabel(inspectWorld)}</p>
          <h2>{displayName(inspectWorld)}</h2>
          <dl>
            <div><dt>Radius</dt><dd>{DOSSIER[inspectWorld].radiusKm.toLocaleString()} km</dd></div>
            <div><dt>From the Sun</dt><dd>{inspectWorld === "Sun" ? "Center" : `${reading.sunAu.toFixed(3)} AU`}</dd></div>
            <div><dt>From Earth</dt><dd>{inspectWorld === "Earth" ? "Here" : `${reading.earthAu.toFixed(3)} AU`}</dd></div>
            <div><dt>Speed</dt><dd>{inspectWorld === "Sun" ? "Held" : `${reading.speed.toFixed(1)} km/s`}</dd></div>
            <div><dt>Light time</dt><dd>{inspectWorld === "Earth" ? "0" : `${reading.lightMinutes.toFixed(1)} min`}</dd></div>
            <div><dt>Orbit</dt><dd>{reading.periodDays ? `${reading.periodDays.toFixed(1)} d` : "Reference"}</dd></div>
          </dl>
          <p className="note">{DOSSIER[inspectWorld].atmosphere}</p>
          {inspectWorld === "Earth" ? (
            <>
              <p className="note">{satellites ? `${satellites} satellites in the ground feed.` : "Ground telemetry opens with Drop to Ground."}</p>
              <button type="button" className="sola-drop" onClick={onDropGround}>Drop to Ground</button>
            </>
          ) : null}
        </aside>
      ) : null}

      <div className="sola-display">
        {displayOpen ? (
          <div className="sola-display-card" role="dialog" aria-label="Display">
            <div className="sola-display-row" role="group" aria-label="Camera">
              <button type="button" data-active={cam === "3d"} onClick={() => onCam("3d")}>3D</button>
              <button type="button" data-active={cam === "2d"} onClick={() => onCam("2d")}>2D</button>
            </div>
            <label><input type="checkbox" checked={trails} onChange={(event) => onTrails(event.target.checked)} /> Orbit rings</label>
            <label><input type="checkbox" checked={labels} onChange={(event) => onLabels(event.target.checked)} /> Labels</label>
            <label><input type="checkbox" checked={moonOrbits} onChange={(event) => onMoonOrbits(event.target.checked)} /> Moon orbits</label>
            <label className="sola-speed">
              <span>Motion / Orbit speed</span>
              <input type="range" min={0} max={8} step={0.5} value={orbitSpeed} onChange={(event) => onOrbitSpeed(Number(event.target.value))} />
            </label>
          </div>
        ) : null}
        <button type="button" className="sola-display-toggle" data-active={displayOpen} onClick={() => setDisplayOpen((value) => !value)}>
          Display
        </button>
      </div>
    </div>
  );
}
