import { build } from "esbuild";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const out = process.argv[2] ? path.resolve(root, process.argv[2]) : path.join(root, "android/app/src/main/assets/www");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "public/sounds"), path.join(out, "sounds"), { recursive: true });
await cp(path.join(root, "LICENSE"), path.join(out, "LICENSE"));
await cp(path.join(root, "NOTICE"), path.join(out, "NOTICE"));
await cp(path.join(root, "THIRD_PARTY_NOTICES.md"), path.join(out, "THIRD_PARTY_NOTICES.md"));
await cp(path.join(root, "public/oss-inventory.json"), path.join(out, "oss-inventory.json"));

await build({
  absWorkingDir: root,
  entryPoints: ["android/web/main.tsx"],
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

await writeFile(
  path.join(out, "index.html"),
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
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
