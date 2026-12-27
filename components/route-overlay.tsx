"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { ROUTE_INK, splitAntimeridian, type RouteTrack } from "@/lib/route-eta";

function reduceMotion() {
  return typeof window !== "undefined" && (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "reduced"
  );
}

function projectLine(map: MapLibreMap, points: { lat: number; lon: number }[]) {
  return splitAntimeridian(points).map((line) => line.map((point) => map.project([point.lon, point.lat])));
}

function drawChevron(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string, hot: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(hot ? 8 : 6.5, 0);
  ctx.lineTo(hot ? -5 : -4, hot ? 5 : 4);
  ctx.lineTo(hot ? -2.4 : -1.8, 0);
  ctx.lineTo(hot ? -5 : -4, hot ? -5 : -4);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = hot ? 10 : 6;
  ctx.fill();
  ctx.restore();
}

export function RouteOverlay({
  map,
  tracks,
  active,
}: {
  map: MapLibreMap | null;
  tracks: RouteTrack[];
  active: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [badges, setBadges] = useState<{ id: string; left: number; top: number; text: string; color: string }[]>([]);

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
      const flow = reduced ? 0 : (now / 28) % 18;
      const nextBadges: { id: string; left: number; top: number; text: string; color: string }[] = [];
      const visible = tracks.filter((track) => track.points.length > 1).slice(0, 48);

      for (const track of visible) {
        const color = ROUTE_INK[track.layer];
        const lines = projectLine(map, track.points);
        for (const line of lines) {
          if (line.length < 2) continue;
          ctx.save();
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(line[0].x, line[0].y);
          for (let index = 1; index < line.length; index += 1) ctx.lineTo(line[index].x, line[index].y);
          ctx.strokeStyle = color;
          ctx.globalAlpha = track.hot ? 0.28 : 0.16;
          ctx.lineWidth = track.hot ? 8 : 5.5;
          ctx.shadowColor = color;
          ctx.shadowBlur = track.hot ? 16 : 10;
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.globalAlpha = track.hot ? 0.98 : 0.82;
          ctx.lineWidth = track.hot ? 2.6 : 1.8;
          ctx.setLineDash([9, 8]);
          ctx.lineDashOffset = -flow;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          let walked = 18;
          for (let index = 1; index < line.length; index += 1) {
            const from = line[index - 1];
            const to = line[index];
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const span = Math.hypot(dx, dy);
            if (span < 1) continue;
            const angle = Math.atan2(dy, dx);
            while (walked <= span) {
              const t = walked / span;
              const x = from.x + dx * t;
              const y = from.y + dy * t;
              if (x > -12 && y > -12 && x < width + 12 && y < height + 12) {
                drawChevron(ctx, x, y, angle, color, Boolean(track.hot));
              }
              walked += track.hot ? 46 : 62;
            }
            walked -= span;
          }
        }

        if (track.eta && track.eta !== "ETA —" && (track.hot || nextBadges.length < 5)) {
          const mid = track.points[Math.floor(track.points.length / 2)] ?? track.points[0];
          const point = map.project([mid.lon, mid.lat]);
          if (point.x > 24 && point.y > 48 && point.x < width - 24 && point.y < height - 24) {
            nextBadges.push({ id: track.id, left: point.x, top: point.y - 28, text: track.eta, color });
          }
        }
      }

      setBadges((current) => {
        if (current.length === nextBadges.length && current.every((item, index) => item.id === nextBadges[index]?.id && item.text === nextBadges[index]?.text && Math.abs(item.left - nextBadges[index].left) < 1 && Math.abs(item.top - nextBadges[index].top) < 1)) {
          return current;
        }
        return nextBadges;
      });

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
  }, [map, tracks, active]);

  if (!active) return null;
  return (
    <>
      <canvas ref={canvasRef} className="route-overlay" aria-hidden="true" />
      <div className="route-eta-layer" aria-hidden="true">
        {badges.map((badge) => (
          <span key={badge.id} className="route-eta-badge" style={{ left: badge.left, top: badge.top, ["--eta" as string]: badge.color }}>
            {badge.text}
          </span>
        ))}
      </div>
    </>
  );
}
