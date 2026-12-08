import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { UPDATE_REPO, UPDATE_REPO_SLUG } from "./update-source";

const exec = promisify(execFile);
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

function copyTree(source: string, dest: string) {
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (skipName(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      mkdirSync(to, { recursive: true });
      copyTree(from, to);
    } else if (entry.isFile() && statSync(from).size < 40_000_000) {
      copyFileSync(from, to);
    }
  }
}

export async function applyRelease(tag: string, report: (event: UpdateEvent) => void = () => undefined, dest = process.cwd()) {
  report({ progress: 8, log: `Checking releases on ${UPDATE_REPO}` });
  if (!TAG.test(tag)) throw new Error("That release tag is not usable.");
  const releases = await githubReleases();
  if (!releases.some((item) => item.tag === tag)) throw new Error("That tag is not one of the published releases.");
  const folder = path.join(tmpdir(), `smooth-orion-${tag.replace(/[^A-Za-z0-9._-]/g, "")}`);
  const zip = path.join(folder, "release.zip");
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
  writeFileSync(zip, bytes);
  report({ progress: 74, log: "Unpacking" });
  await exec("unzip", ["-q", zip, "-d", folder]);
  const root = readdirSync(folder).find((name) => name !== "release.zip");
  if (!root) throw new Error("The update archive was empty.");
  report({ progress: 86, log: "Copying into the app" });
  copyTree(path.join(folder, root), dest);
  writeFileSync(path.join(dest, REVISION), JSON.stringify({ tag }));
  rmSync(folder, { recursive: true, force: true });
  report({ progress: 96, log: "Cleaning up" });
  return { tag, restart: true };
}
