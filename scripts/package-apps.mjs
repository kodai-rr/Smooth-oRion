import { execFile, spawn } from "node:child_process";
import { access, cp, mkdir, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const builderCli = require.resolve("electron-builder/cli.js");

const root = process.cwd();
const version = process.env.ORION_VERSION || "";
const asked = process.argv.slice(2);
const targets = asked.length ? asked : ["mac-arm64", "mac-x64", "windows", "ios"];

function run(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}`));
    });
  });
}

const desktop = targets.some((target) => target === "windows" || target === "mac-arm64" || target === "mac-x64");
if (desktop) {
  await run(process.execPath, ["scripts/build-android-web.mjs", "shell/www", "desktop/web/main.tsx"]);
  await access(path.join(root, "shell/www/index.html"));
  await access(path.join(root, "shell/www/app.js"));
  await access(path.join(root, "shell/www/maplibre/maplibre-gl-worker.mjs"));
}

const built = [];
const skipped = [];

for (const target of targets) {
  try {
    if (target === "mac-arm64" || target === "mac-x64") {
      const arch = target === "mac-arm64" ? "arm64" : "x64";
      await run(process.execPath, [builderCli, "--config", "desktop/electron-shell.cjs", "--mac", "dmg", "--mac", "zip", `--${arch}`, "--publish", "never"], {
        ORION_VERSION: version,
      });
      const app = await macApp(arch);
      if (!app) throw new Error("the Mac app bundle was not produced");
      await run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", app]);
      built.push(target);
      continue;
    }
    if (target === "windows") {
      await run(process.execPath, [builderCli, "--config", "desktop/electron-shell.cjs", "--win", "--x64", "--publish", "never"], {
        CSC_IDENTITY_AUTO_DISCOVERY: "false",
        ORION_VERSION: version,
      });
      built.push(target);
      continue;
    }
    if (target === "ios") {
      await run("xcodebuild", [
        "-project", "apple/SmoothOrion.xcodeproj",
        "-scheme", "SmoothOrion",
        "-configuration", "Release",
        "-sdk", "iphoneos",
        "-destination", "generic/platform=iOS",
        "-derivedDataPath", "apple/build",
        "CODE_SIGNING_ALLOWED=NO",
      ]);
      const app = path.join(root, "apple/build/Build/Products/Release-iphoneos/SmoothOrion.app");
      const zip = path.join(root, "dist-installers", `Smooth-Orion-ios-${version || "local"}.zip`);
      const payload = path.join(root, "dist-installers", "ios-payload");
      const ipa = path.join(root, "dist-installers", `Smooth-Orion-ios-${version || "local"}.ipa`);
      await mkdir(path.dirname(zip), { recursive: true });
      await run("ditto", ["-c", "-k", "--keepParent", app, zip]);
      await rm(payload, { recursive: true, force: true });
      await mkdir(path.join(payload, "Payload"), { recursive: true });
      await cp(app, path.join(payload, "Payload", "SmoothOrion.app"), { recursive: true });
      await rm(ipa, { force: true });
      await run("ditto", ["-c", "-k", "--keepParent", path.join(payload, "Payload"), ipa]);
      built.push(target);
      continue;
    }
    skipped.push(`unknown target ${target}`);
  } catch (error) {
    skipped.push(`${target}: ${error instanceof Error ? error.message : "the build did not finish"}`);
  }
}

console.log(JSON.stringify({ built, skipped }, null, 2));
if (skipped.length || built.length === 0) process.exit(1);

const exec = promisify(execFile);

async function macApp(arch) {
  const names = arch === "arm64" ? ["mac-arm64", "mac"] : ["mac-x64", "mac"];
  const needle = arch === "arm64" ? "arm64" : "x86_64";
  for (const name of names) {
    const app = await findApp(path.join(root, "dist-installers", name));
    if (!app) continue;
    const binary = path.join(app, "Contents", "MacOS");
    const listed = await readdir(binary);
    const exe = listed.find((item) => !item.startsWith("."));
    if (!exe) continue;
    const { stdout } = await exec("/usr/bin/file", [path.join(binary, exe)]);
    if (stdout.includes(needle)) return app;
  }
  return "";
}

async function findApp(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.endsWith(".app")) return full;
    if (entry.name.startsWith("mac")) {
      const nested = await findApp(full);
      if (nested) return nested;
    }
  }
  return "";
}
