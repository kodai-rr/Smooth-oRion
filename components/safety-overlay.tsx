"use client";

import { useEffect, useRef } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { animationForCause, dangerColor, type SafetyZone } from "@/lib/safety-zones";

function reduceMotion() {
  return typeof window !== "undefined" && (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "reduced"
  );
}

function drawRadar(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string) {
  for (let ring = 0; ring < 3; ring += 1) {
    const phase = (t * 0.55 + ring * 0.33) % 1;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55 * (1 - phase);
    ctx.lineWidth = 2;
    ctx.arc(x, y, 10 + phase * 34, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(x, y, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawSeismic(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  for (let ring = 0; ring < 3; ring += 1) {
    const phase = (t * 0.7 + ring * 0.28) % 1;
    ctx.beginPath();
    ctx.strokeStyle = ring % 2 ? "#fb7185" : "#f97316";
    ctx.globalAlpha = 0.6 * (1 - phase);
    ctx.lineWidth = 2.2;
    ctx.arc(x, y, 8 + phase * 38, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawVortex(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 1.8);
  ctx.strokeStyle = "#67e8f9";
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0.2, Math.PI * 1.35);
  ctx.stroke();
  ctx.strokeStyle = "#f59e0b";
  ctx.beginPath();
  ctx.arc(0, 0, 24, Math.PI * 0.9, Math.PI * 2.05);
  ctx.stroke();
  ctx.restore();
}

function drawHalo(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const pulse = 0.55 + Math.sin(t * 2.1) * 0.25;
  ctx.beginPath();
  ctx.strokeStyle = "#f59e0b";
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 2.4;
  ctx.arc(x, y, 18 + Math.sin(t * 2.1) * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.globalAlpha = 0.28;
  ctx.arc(x, y, 28, t, t + Math.PI * 0.7);
  ctx.stroke();
}

export function SafetyOverlay({
  map,
  zones,
  active,
}: {
  map: MapLibreMap | null;
  zones: SafetyZone[];
  active: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !active) return;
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
      const t = reduced ? 0.35 : now / 1000;
      const visible = zones.filter((zone) => zone.level !== "safe").slice(0, 18);
      for (const zone of visible) {
        const point = map.project([zone.lon, zone.lat]);
        if (point.x < -40 || point.y < -40 || point.x > width + 40 || point.y > height + 40) continue;
        const kind = animationForCause(zone.cause, zone.level);
        ctx.globalAlpha = 1;
        if (kind === "radar") drawRadar(ctx, point.x, point.y, t, dangerColor(zone.level));
        else if (kind === "seismic") drawSeismic(ctx, point.x, point.y, t);
        else if (kind === "vortex") drawVortex(ctx, point.x, point.y, t);
        else if (kind === "halo") drawHalo(ctx, point.x, point.y, t);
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
  }, [map, zones, active]);

  if (!active) return null;
  return <canvas ref={canvasRef} className="safety-overlay" aria-hidden="true" />;
}
