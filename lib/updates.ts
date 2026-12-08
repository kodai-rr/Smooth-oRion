import { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { UPDATE_REPO, UPDATE_REPO_SLUG } from "./update-source";
const REPO = UPDATE_REPO_SLUG;
const REVISION = "orion-revision.json";
const TAG = /^v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.]+)?$/;

export type UpdateEvent = { progress: number; log?: string };

export type ReleaseInfo = {
  tag: string;
  name: string;
  publishedAt: string;
  notes: string;
  url: string;
};

function currentVersion() {
  const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { version?: string };
  return pkg.version || "0.0.0";
}

function numbers(tag: string) {
  return tag.replace(/^v/i, "").split("-")[0].split(".").map((part) => Number(part) || 0);
}

export function isNewer(tag: string, current: string) {
  const left = numbers(tag);
  const right = numbers(current);
  for (let index = 0; index < 3; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

function installedTag() {
  try {
    const parsed = JSON.parse(readFileSync(path.join(process.cwd(), REVISION), "utf8")) as { tag?: string };
    return parsed.tag && TAG.test(parsed.tag) ? parsed.tag : "";
  } catch {
    return "";
  }
}

function plain(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function releasesFromFeed(xml: string) {
  return xml.split("<entry>").slice(1).flatMap((entry) => {
    const tag = entry.match(/\/releases\/tag\/([^"<]+)/)?.[1] || "";
    if (!TAG.test(tag)) return [];
    const name = plain(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || tag).slice(0, 120);
    const notes = plain(entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] || "").slice(0, 280);
    const publishedAt = entry.match(/<updated>([^<]*)<\/updated>/)?.[1] || "";
    return [{
      tag,
      name,
      publishedAt,
      notes,
      url: `${UPDATE_REPO}/releases/tag/${encodeURIComponent(tag)}`,
    } satisfies ReleaseInfo];
  });
}

async function githubReleases() {
  const response = await fetch(`${UPDATE_REPO}/releases.atom`, {
    headers: { "User-Agent": "SmoothOrion", Accept: "application/atom+xml" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
  return releasesFromFeed(await response.text());
}

export async function updateStatus() {
  const installed = installedTag();
  const current = installed || currentVersion();
  try {
    const releases = await githubReleases();
    const latest = releases.find((item) => isNewer(item.tag, current)) ?? null;
    return { current, latest, releases: releases.slice(0, 5), updateAvailable: Boolean(latest), repo: UPDATE_REPO };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach GitHub";
    return { current, latest: null, releases: [], updateAvailable: false, error: message, repo: UPDATE_REPO };
  }
}

const SKIP = new Set(["node_modules", ".next", ".git", "data", "dist-installers", "desktop"]);

function skipName(name: string) {
  if (SKIP.has(name)) return true;
  if (name === ".env" || name === ".env.local" || name === REVISION) return true;
  if (name.startsWith(".env.") && name !== ".env.example") return true;
  return false;
}

function replaceTarget(to: string, kind: "file" | "dir") {
  let current: ReturnType<typeof statSync> | null = null;
  try {
    current = statSync(to);
  } catch {
    current = null;
  }
  if (!current) return;
  if (kind === "dir" && current.isDirectory()) return;
  if (kind === "file" && current.isFile()) {
    try { chmodSync(to, 0o666); } catch { /* A new or locked file still gets the copy below. */ }
    return;
  }
  try { chmodSync(to, 0o666); } catch { /* Windows can replace the path without a unix mode. */ }
  rmSync(to, { recursive: true, force: true });
}

function placeFile(from: string, to: string) {
  replaceTarget(to, "file");
  mkdirSync(path.dirname(to), { recursive: true });
  try {
    copyFileSync(from, to);
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw error;
    const spare = `${to}.orion-new`;
    copyFileSync(from, spare);
    rmSync(to, { force: true });
    renameSync(spare, to);
  }
  try { chmodSync(to, statSync(from).mode & 0o777); } catch { /* Windows keeps the file without unix permission bits. */ }
}

export function copyTree(source: string, dest: string) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (skipName(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      replaceTarget(to, "dir");
      mkdirSync(to, { recursive: true });
      copyTree(from, to);
    } else if (entry.isFile() && statSync(from).size < 40_000_000) {
      placeFile(from, to);
    }
  }
}

function findEocd(bytes: Buffer) {
  const start = Math.max(0, bytes.length - 22 - 65535);
  for (let index = bytes.length - 22; index >= start; index -= 1) {
    if (bytes.readUInt32LE(index) !== 0x06054b50) continue;
    const comment = bytes.readUInt16LE(index + 20);
    if (index + 22 + comment === bytes.length) return index;
  }
  return -1;
}

function safePart(part: string) {
  const stem = part.split(".")[0];
  if (part === ".." || part === ".") return false;
  if (part.endsWith(" ") || part.endsWith(".")) return false;
  if (/[<>:"|?*\u0000-\u001f]/.test(part)) return false;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) return false;
  return true;
}

export function entryPath(dest: string, name: string, paths: Pick<typeof path, "resolve" | "relative" | "sep" | "isAbsolute"> = path) {
  const parts = name.replace(/\\/g, "/").split("/").filter((part) => part && part !== ".");
  if (!parts.length || parts.some((part) => !safePart(part))) throw new Error("The update archive had an unsafe path.");
  const target = paths.resolve(dest, ...parts);
  const relative = paths.relative(dest, target);
  if (!relative || relative === ".." || relative.startsWith(`..${paths.sep}`) || paths.isAbsolute(relative)) {
    throw new Error("The update archive had an unsafe path.");
  }
  return target;
}

export function unpackZip(bytes: Buffer, dest: string) {
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error("The update archive could not be read.");
  const eocd = findEocd(bytes);
  if (eocd < 0) throw new Error("The update archive could not be read.");
  const count = bytes.readUInt16LE(eocd + 10);
  if (count === 0xffff) throw new Error("The update archive could not be read.");
  let cursor = bytes.readUInt32LE(eocd + 16);
  let written = 0;
  mkdirSync(dest, { recursive: true });
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error("The update archive could not be read.");
    const method = bytes.readUInt16LE(cursor + 10);
    const compressedSize = bytes.readUInt32LE(cursor + 20);
    const uncompressedSize = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const external = bytes.readUInt32LE(cursor + 38);
    const local = bytes.readUInt32LE(cursor + 42);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    cursor += 46 + nameLength + extraLength + commentLength;
    const directory = name.endsWith("/") || name.endsWith("\\") || ((external & 0x10) !== 0 && compressedSize === 0 && uncompressedSize === 0);
    if (directory) {
      mkdirSync(entryPath(dest, name), { recursive: true });
      continue;
    }
    if (((external >>> 16) & 0o170000) === 0o120000) continue;
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || uncompressedSize > 40_000_000) {
      throw new Error("The update archive had a file that is too large.");
    }
    if (local + 30 > bytes.length || bytes.readUInt32LE(local) !== 0x04034b50) throw new Error("The update archive could not be read.");
    const dataStart = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    if (compressed.length !== compressedSize) throw new Error("The update archive could not be read.");
    const plain = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null;
    if (!plain || plain.length !== uncompressedSize) throw new Error("The update archive could not be read.");
    written += plain.length;
    if (written > 200_000_000) throw new Error("The update archive had a file that is too large.");
    const file = entryPath(dest, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, plain);
  }
}

export async function applyRelease(tag: string, report: (event: UpdateEvent) => void = () => undefined, dest = process.cwd()) {
  report({ progress: 8, log: `Checking releases on ${UPDATE_REPO}` });
  if (!TAG.test(tag)) throw new Error("That release tag is not usable.");
  const releases = await githubReleases();
  if (!releases.some((item) => item.tag === tag)) throw new Error("That tag is not one of the published releases.");
  const folder = path.join(tmpdir(), `smooth-orion-${tag.replace(/[^A-Za-z0-9._-]/g, "")}`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  report({ progress: 18, log: `Downloading ${tag} from ${UPDATE_REPO}` });
  const response = await fetch(`https://codeload.github.com/${REPO}/zip/refs/tags/${encodeURIComponent(tag)}`, {
    headers: { "User-Agent": "SmoothOrion" },
    redirect: "follow",
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok || !response.body) throw new Error(`GitHub did not give the update (${response.status}).`);
  const total = Number(response.headers.get("content-length") || 0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let lastMark = 18;
  while (true) {
    const step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    received += step.value.length;
    const ratio = total > 0 ? Math.min(1, received / total) : 0.5;
    const progress = 18 + Math.round(ratio * 42);
    if (progress >= lastMark + 8) {
      lastMark = progress;
      report({ progress, log: total ? `Received ${received} of ${total}` : `Received ${received}` });
    } else {
      report({ progress });
    }
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length < 32 || bytes.length > 80_000_000) throw new Error("The update archive was an unexpected size.");
  report({ progress: 64, log: "Archive received" });
  report({ progress: 74, log: "Unpacking" });
  unpackZip(bytes, folder);
  const root = readdirSync(folder).find((name) => statSync(path.join(folder, name)).isDirectory());
  if (!root) throw new Error("The update archive was empty.");
  report({ progress: 86, log: "Copying into the app" });
  copyTree(path.join(folder, root), dest);
  writeFileSync(path.join(dest, REVISION), JSON.stringify({ tag }));
  rmSync(folder, { recursive: true, force: true });
  report({ progress: 96, log: "Cleaning up" });
  return { tag, restart: true };
}
