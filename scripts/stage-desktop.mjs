import { cp, mkdir, rm, access } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const bundle = path.join(root, "desktop", "bundle");
const standalone = path.join(root, ".next", "standalone");

await access(standalone);
await rm(bundle, { recursive: true, force: true });
await mkdir(bundle, { recursive: true });
await cp(standalone, bundle, { recursive: true });
await cp(path.join(root, ".next", "static"), path.join(bundle, ".next", "static"), { recursive: true });
await cp(path.join(root, "public"), path.join(bundle, "public"), { recursive: true });
for (const name of [".env", ".env.local", ".env.production"]) {
  await rm(path.join(bundle, name), { force: true });
}

const nodeBin = process.execPath;
const nodeDest = path.join(bundle, process.platform === "win32" ? "node.exe" : "node");
await cp(nodeBin, nodeDest);
if (process.platform !== "win32") {
  const { chmod } = await import("node:fs/promises");
  await chmod(nodeDest, 0o755);
}
