import { lstatSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { updateFolderName } from "@/lib/app-storage-safe";
import { crossSite, limited, localHost } from "@/lib/security";

export const dynamic = "force-dynamic";

function listedFolders(match: (name: string) => boolean) {
  const root = tmpdir();
  const names = readdirSync(root).filter((name) => match(name));
  const folders: { name: string; bytes: number }[] = [];
  for (const name of names) {
    const full = path.resolve(root, name);
    if (!full.startsWith(path.resolve(root) + path.sep)) continue;
    try {
      const info = lstatSync(full);
      if (!info.isDirectory() || info.isSymbolicLink()) continue;
      folders.push({ name, bytes: folderBytes(full) });
    } catch {
      continue;
    }
  }
  return folders;
}

function updateFolders() {
  return listedFolders(updateFolderName);
}

function tileCache() {
  return listedFolders((name) => name === "smooth-orion-tiles");
}

function folderBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) total += folderBytes(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

function refuse(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "Storage tools work only on this computer." }, { status: 403 });
  if (crossSite(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  return null;
}

export async function GET(request: Request) {
  const blocked = refuse(request);
  if (blocked) return blocked;
  const folders = updateFolders();
  const tiles = tileCache();
  return NextResponse.json({
    updates: folders.reduce((sum, item) => sum + item.bytes, 0),
    cache: tiles.reduce((sum, item) => sum + item.bytes, 0),
    folders: folders.map((item) => item.name),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const blocked = refuse(request);
  if (blocked) return blocked;
  if (limited("app-storage-clear", 8, 10 * 60_000)) {
    return NextResponse.json({ error: "Wait a moment before clearing storage again." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { confirm?: unknown; scope?: unknown } | null;
  if (body?.confirm !== true || (body.scope !== "updates" && body.scope !== "temp")) {
    return NextResponse.json({ error: "Confirm before deleting temp data and cache." }, { status: 400 });
  }
  const root = path.resolve(tmpdir());
  let removed = 0;
  const targets = body.scope === "temp" ? [...updateFolders(), ...tileCache()] : updateFolders();
  for (const folder of targets) {
    const full = path.resolve(root, folder.name);
    const allowed = updateFolderName(folder.name) || folder.name === "smooth-orion-tiles";
    if (!full.startsWith(root + path.sep) || !allowed) continue;
    rmSync(full, { recursive: true, force: true });
    removed += 1;
  }
  return NextResponse.json({ removed }, { headers: { "Cache-Control": "no-store" } });
}
