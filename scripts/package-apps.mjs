import { spawn } from "node:child_process";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";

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

await run(process.execPath, ["scripts/build-android-web.mjs", "shell/www"]);
await access(path.join(root, "shell/www/index.html"));
await access(path.join(root, "shell/www/app.js"));

const built = [];
const skipped = [];

for (const target of targets) {
  try {
    if (target === "mac-arm64" || target === "mac-x64") {
      const arch = target === "mac-arm64" ? "arm64" : "x64";
      await run("npx", ["electron-builder", "--config", "desktop/electron-shell.cjs", "--mac", "dmg", `--${arch}`, "--publish", "never"], {
        CSC_IDENTITY_AUTO_DISCOVERY: "false",
        ORION_VERSION: version,
      });
      built.push(target);
      continue;
    }
    if (target === "windows") {
      await run("npx", ["electron-builder", "--config", "desktop/electron-shell.cjs", "--win", "zip", "--x64", "--publish", "never"], {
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
      await mkdir(path.dirname(zip), { recursive: true });
      await run("ditto", ["-c", "-k", "--keepParent", app, zip]);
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
