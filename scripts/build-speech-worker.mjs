import { build } from "esbuild";
import path from "node:path";

const root = process.cwd();

await build({
  absWorkingDir: root,
  entryPoints: ["lib/live-translation/speech-worker.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  conditions: ["browser", "default"],
  target: "es2022",
  outfile: path.join(root, "public", "speech-worker.js"),
  legalComments: "none",
});
