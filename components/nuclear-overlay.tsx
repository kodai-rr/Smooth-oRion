"use client";

import { useEffect, useRef } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { animationForTier, nuclearColor, type Bunker, type NuclearZone } from "@/lib/nuclear-risk";

function reduceMotion() {
  return typeof window !== "undefined" && (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "reduced"
  );
}

function drawRadiation(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string) {
  for (let ring = 0; ring < 3; ring += 1) {
    const phase = (t * 0.28 + ring * 0.33) % 1;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.5 * (1 - phase);
    ctx.lineWidth = 2;
    ctx.arc(x, y, 12 + phase * 36, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.35);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.6;
  for (let spoke = 0; spoke < 3; spoke += 1) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(0, -16);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(x, y, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawFallout(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  const drift = ((t * 18) % 46) - 23;
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 1.8;
  for (let band = 0; band < 3; band += 1) {
    ctx.globalAlpha = 0.28 + band * 0.12;
    ctx.beginPath();
    ctx.moveTo(-28 + drift, -10 + band * 8);
    ctx.quadraticCurveTo(drift, -16 + band * 8, 28 + drift, -8 + band * 8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRefuge(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const pulse = 0.42 + Math.sin(t * 1.1) * 0.08;
  ctx.beginPath();
  ctx.strokeStyle = "#10b981";
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 2.2;
  ctx.arc(x, y, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.globalAlpha = 0.22;
  ctx.arc(x, y, 30, 0, Math.PI * 2);
  ctx.stroke();
}

function drawBunkerBeacon(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  for (let ring = 0; ring < 2; ring += 1) {
    const phase = (t * 0.7 + ring * 0.45) % 1;
    ctx.beginPath();
    ctx.strokeStyle = "#14b8a6";
    ctx.globalAlpha = 0.55 * (1 - phase);
    ctx.lineWidth = 1.8;
    ctx.arc(x, y, 10 + phase * 18, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function NuclearOverlay({
  map,
  zones,
  bunkers,
  nuclearOn,
  bunkersOn,
}: {
  map: MapLibreMap | null;
  zones: NuclearZone[];
  bunkers: Bunker[];
  nuclearOn: boolean;
  bunkersOn: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || (!nuclearOn && !bunkersOn)) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let running = true;
    const paint = (now: number) => {
      if (!running) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      const reduced = reduceMotion();
      const t = reduced ? 0.4 : now / 1000;
      if (nuclearOn) {
        for (const zone of zones.slice(0, 22)) {
          const point = map.project([zone.lon, zone.lat]);
          if (point.x < -40 || point.y < -40 || point.x > width + 40 || point.y > height + 40) continue;
          const kind = animationForTier(zone.tier);
          ctx.globalAlpha = 1;
          if (kind === "radiation") drawRadiation(ctx, point.x, point.y, t, nuclearColor(zone.tier));
          else if (kind === "fallout") drawFallout(ctx, point.x, point.y, t);
          else drawRefuge(ctx, point.x, point.y, t);
        }
      }
      if (bunkersOn) {
        for (const bunker of bunkers.slice(0, 36)) {
          const point = map.project([bunker.lon, bunker.lat]);
          if (point.x < -30 || point.y < -30 || point.x > width + 30 || point.y > height + 30) continue;
          drawBunkerBeacon(ctx, point.x, point.y, t);
        }
      }
      if (!reduced) frame = window.requestAnimationFrame(paint);
    };
    const onMove = () => {
      if (reduceMotion()) paint(performance.now());
    };
    paint(performance.now());
    map.on("move", onMove);
    return () => {
      running = false;
      window.cancelAnimationFrame(frame);
      map.off("move", onMove);
    };
  }, [map, zones, bunkers, nuclearOn, bunkersOn]);

  if (!nuclearOn && !bunkersOn) return null;
  return <canvas ref={canvasRef} className="safety-overlay nuclear-overlay" aria-hidden="true" />;
}
