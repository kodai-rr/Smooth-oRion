import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

const ROOT = path.join(tmpdir(), "smooth-orion-tiles");
const WEEK = 7 * 24 * 60 * 60 * 1000;
const memory = new Map<string, { type: string; body: Uint8Array; at: number }>();

function remember(key: string, type: string, body: Uint8Array) {
  if (memory.has(key)) memory.delete(key);
  memory.set(key, { type, body, at: Date.now() });
  while (memory.size > 240) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

function tileResponse(type: string, body: Uint8Array) {
  return new NextResponse(Buffer.from(body), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}

async function pull(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "SmoothOrion/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) return null;
  const body = new Uint8Array(await response.arrayBuffer());
  if (body.byteLength < 32) return null;
  return { type, body };
}

export async function GET(request: Request) {
  if (limited("tile", 120, 60_000)) return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const z = Number(url.searchParams.get("z"));
  const x = Number(url.searchParams.get("x"));
  const y = Number(url.searchParams.get("y"));
  const span = 2 ** z;
  if ((kind !== "street" && kind !== "satellite") || !Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 0 || z > 18 || x < 0 || y < 0 || x >= span || y >= span) {
    return new NextResponse(null, { status: 400 });
  }
  const key = `${kind}/${z}/${x}/${y}`;
  const hot = memory.get(key);
  if (hot && Date.now() - hot.at < WEEK) return tileResponse(hot.type, hot.body);
  const file = path.join(ROOT, kind, String(z), String(x), `${y}`);
  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs < WEEK) {
      const body = new Uint8Array(await readFile(file));
      const type = body[0] === 0xff && body[1] === 0xd8 ? "image/jpeg" : "image/png";
      remember(key, type, body);
      return tileResponse(type, body);
    }
  } catch {
    // A missing file means this tile has not been stored on this machine yet.
  }
  const primary = kind === "street"
    ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`
    : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const fallback = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  try {
    const image = (await pull(primary)) ?? (await pull(fallback));
    if (!image) return new NextResponse(null, { status: 502 });
    remember(key, image.type, image.body);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, image.body);
    return tileResponse(image.type, image.body);
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
