import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { UPDATE_REPO, UPDATE_REPO_SLUG } from "./update-source";

const exec = promisify(execFile);
const REPO = UPDATE_REPO_SLUG;
const SHA = /^[0-9a-f]{40}$/;
const REVISION = "orion-revision.json";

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

function readShaFile(file: string) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { sha?: string };
    return parsed.sha && SHA.test(parsed.sha) ? parsed.sha : "";
  } catch {
    return "";
  }
}

function gitHead() {
  try {
    const dir = path.join(process.cwd(), ".git");
    const head = readFileSync(path.join(dir, "HEAD"), "utf8").trim();
    if (SHA.test(head)) return head;
    const ref = head.match(/^ref: (.+)$/)?.[1];
    if (!ref) return "";
    try {
      const sha = readFileSync(path.join(dir, ref), "utf8").trim();
      if (SHA.test(sha)) return sha;
    } catch {
      const packed = readFileSync(path.join(dir, "packed-refs"), "utf8");
      const line = packed.split("\n").find((item) => item.endsWith(` ${ref}`));
      const sha = line?.split(" ")[0] || "";
      if (SHA.test(sha)) return sha;
    }
  } catch {
    return "";
  }
  return "";
}

export function localRevisions() {
  return [readShaFile(path.join(process.cwd(), REVISION)), gitHead()].filter(Boolean);
}

async function remoteMain() {
  const refs = await fetch(`${UPDATE_REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "SmoothOrion" },
    signal: AbortSignal.timeout(12000),
  });
  if (!refs.ok) throw new Error(`GitHub returned ${refs.status}`);
  const sha = (await refs.text()).match(/([0-9a-f]{40}) refs\/heads\/main/)?.[1] || "";
  if (!SHA.test(sha)) throw new Error("Smooth Orion has no main branch.");
  let subject = "";
  let notes = "Merged into main.";
  try {
    const patch = await fetch(`${UPDATE_REPO}/commit/${sha}.patch`, {
      headers: { "User-Agent": "SmoothOrion" },
      signal: AbortSignal.timeout(12000),
    });
    if (patch.ok) {
      const head = (await patch.text()).slice(0, 2500);
      const subjectLine = head.match(/^Subject: \[PATCH\] ([^\n]+(?:\n [^\n]+)*)/m);
      subject = subjectLine?.[1].replace(/\n /g, " ").trim() || "";
      const body = head.split("\n\n")[1]?.split("\n---")[0] || "";
      const cleaned = body.replace(/\s+/g, " ").trim().slice(0, 280);
      if (cleaned) notes = cleaned;
    }
  } catch {
    subject = "";
  }
  const pull = subject.match(/pull request #(\d+)/i);
  return {
    sha,
    tag: sha,
    name: (subject || sha.slice(0, 7)).slice(0, 120),
    publishedAt: "",
    notes,
    url: pull ? `${UPDATE_REPO}/pull/${pull[1]}` : `${UPDATE_REPO}/commit/${sha}`,
  } satisfies ReleaseInfo & { sha: string };
}

export async function updateStatus() {
  const current = currentVersion();
  try {
    const latest = await remoteMain();
    const here = localRevisions();
    const updateAvailable = !here.includes(latest.sha);
    return { current, latest: updateAvailable ? latest : null, releases: [latest], updateAvailable, repo: UPDATE_REPO };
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
  report({ progress: 8, log: `Pulling ${UPDATE_REPO}` });
  if (!SHA.test(tag)) throw new Error("That update is not a merged commit.");
  const remote = await remoteMain();
  if (remote.sha !== tag) throw new Error("That update is not the latest merged change on main.");
  const folder = path.join(tmpdir(), `smooth-orion-${tag.replace(/[^A-Za-z0-9._-]/g, "")}`);
  const zip = path.join(folder, "release.zip");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  report({ progress: 18, log: `Downloading ${tag.slice(0, 7)} from ${UPDATE_REPO}` });
  const response = await fetch(`https://codeload.github.com/${REPO}/zip/${tag}`, {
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
  writeFileSync(path.join(dest, REVISION), JSON.stringify({ sha: tag }));
  rmSync(folder, { recursive: true, force: true });
  report({ progress: 96, log: "Cleaning up" });
  return { tag, restart: true };
}
