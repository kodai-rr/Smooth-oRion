import { build } from "esbuild";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const out = process.argv[2] ? path.resolve(root, process.argv[2]) : path.join(root, "android/app/src/main/assets/www");
const entry = process.argv[3] || "android/web/main.tsx";
const phone = entry.replaceAll("\\", "/").endsWith("android/web/main.tsx");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "public/sounds"), path.join(out, "sounds"), { recursive: true });
await cp(path.join(root, "public/brand"), path.join(out, "brand"), { recursive: true });
await cp(path.join(root, "public/maplibre"), path.join(out, "maplibre"), { recursive: true });
await cp(path.join(root, "LICENSE"), path.join(out, "LICENSE"));
await cp(path.join(root, "NOTICE"), path.join(out, "NOTICE"));
await cp(path.join(root, "THIRD_PARTY_NOTICES.md"), path.join(out, "THIRD_PARTY_NOTICES.md"));
await cp(path.join(root, "public/oss-inventory.json"), path.join(out, "oss-inventory.json"));

await build({
  absWorkingDir: root,
  entryPoints: [entry],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  outfile: path.join(out, "app.js"),
  alias: { "@": root },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.APP_URL": '""',
    "process.env.LLM_PROVIDER": '""',
    "process.env.GROK_MODEL": '""',
  },
  legalComments: "none",
  minify: true,
});

if (phone) {
  await build({
    absWorkingDir: root,
    entryPoints: ["android/web/vault.ts"],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    outfile: path.join(out, "vault.js"),
    alias: { "@": root },
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.APP_URL": '""',
      "process.env.LLM_PROVIDER": '""',
      "process.env.GROK_MODEL": '""',
    },
    legalComments: "none",
    minify: true,
  });
  await writeFile(
    path.join(out, "vault.html"),
    `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script src="vault.js"></script></body></html>\n`,
  );
}

await build({
  absWorkingDir: root,
  entryPoints: ["lib/live-translation/speech-worker.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  conditions: ["browser", "default"],
  target: "es2022",
  outfile: path.join(out, "speech-worker.js"),
  legalComments: "none",
  minify: true,
});

await writeFile(
  path.join(out, "index.html"),
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="${phone ? "width=device-width, initial-scale=1, viewport-fit=cover" : "width=device-width, initial-scale=1"}">
<meta name="theme-color" content="#07131c">
<title>Smooth Orion</title>
<link rel="stylesheet" href="app.css">
</head>
<body>
<div id="root"></div>
<script src="app.js"></script>
</body>
</html>
`,
);
