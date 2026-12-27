import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const restricted = /^(AGPL|GPL|LGPL|SSPL|BUSL|CC-BY-NC|EUPL)/i;

function packageName(lockPath) {
  const parts = lockPath.split("node_modules/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

function licenseOf(fallback) {
  return typeof fallback === "string" ? fallback : "";
}

const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
const chosen = new Map();
for (const [lockPath, meta] of Object.entries(lock.packages || {})) {
  if (!lockPath.startsWith("node_modules/") || meta.dev) continue;
  const name = packageName(lockPath);
  if (!name) continue;
  const topLevel = lockPath === `node_modules/${name}`;
  if (!chosen.has(name) || topLevel) chosen.set(name, { name, meta, topLevel });
}

const rows = [];
for (const name of [...chosen.keys()].sort()) {
  const { meta } = chosen.get(name);
  const license = licenseOf(meta.license);
  rows.push({
    name,
    version: meta.version || "",
    license,
    repository: "",
    author: "",
    missing: !license,
  });
}

const unknown = rows.filter((row) => row.missing);
const flagged = rows.filter((row) => row.license && restricted.test(row.license.replace(/\s+/g, "")));
const reviewPath = path.join(root, "license-review.json");
let review = {};
try {
  review = JSON.parse(readFileSync(reviewPath, "utf8"));
} catch {
  review = {};
}
const lines = [
  "# Third-party notices",
  "",
  "Smooth Orion is licensed under the Apache License, Version 2.0. That licence applies to Smooth Orion's own code. It does not apply to the components below, and it does not apply to AI model weights.",
  "",
  "The inventory is generated from the production npm lockfile, so the same notices are produced on every machine. A scanner result is not an approval. Unknown and restricted licences are listed for the project owner to review.",
  "",
  "## npm packages",
  "",
  "| Package | Version | Licence |",
  "| --- | --- | --- |",
  ...rows.map((row) => `| ${row.name} | ${row.version} | ${row.license || "UNKNOWN"} |`),
  "",
  "## Android libraries",
  "",
  "Declared in `android/app/build.gradle`:",
  "",
  "| Coordinate | Version | Licence |",
  "| --- | --- | --- |",
  "| androidx.appcompat:appcompat | 1.7.0 | Apache-2.0 |",
  "| androidx.activity:activity | 1.9.3 | Apache-2.0 |",
  "| androidx.core:core | 1.15.0 | Apache-2.0 |",
  "| androidx.webkit:webkit | 1.12.1 | Apache-2.0 |",
  "",
  "The licence column for AndroidX is the licence named by the Android Open Source Project for those artifacts. This audit did not re-read each POM in this run. Do not treat that column as a fresh legal opinion.",
  "",
  "## iOS shell",
  "",
  "The Swift shell in `apple/` has no CocoaPods or Swift Package dependencies in this repository. It links the system WebKit, AVFoundation, and UIKit frameworks, which are provided by Apple under Apple's SDK terms and are not part of the Apache-2.0 grant.",
  "",
  "## AI models",
  "",
  "Models are downloaded when translation is turned on. They are not packaged in the APK or the Windows installer.",
  "",
  "| Model | Publisher | Licence found | Source | Used |",
  "| --- | --- | --- | --- | --- |",
  "| Whisper base (ONNX build of the OpenAI Whisper base weights) | OpenAI; ONNX packaging by Xenova | MIT for the OpenAI Whisper code and weights (`openai/whisper` LICENSE). The Hugging Face card for `openai/whisper-base` and `Xenova/whisper-base` says Apache-2.0. Those two statements disagree. | https://github.com/openai/whisper and https://huggingface.co/Xenova/whisper-base | Yes. Revision 64da57285918e20e. |",
  "| Whisper.cpp | The ggml authors | MIT | https://github.com/ggml-org/whisper.cpp | No. Not linked into this build. |",
  "| NLLB-200 distilled 600M | Meta | CC-BY-NC-4.0 | https://huggingface.co/facebook/nllb-200-distilled-600M | Yes, only when a subtitle language other than English or Original is chosen. CC-BY-NC-4.0 covers free non-commercial use of these weights. They are downloaded then and are not in the installer. |",
  "| ONNX Runtime Web | Microsoft | MIT | https://github.com/microsoft/onnxruntime | Yes, as a dependency of Transformers.js. |",
  "| Sherpa-ONNX | k2-fsa | Not audited as a dependency because it is not installed. | https://github.com/k2-fsa/sherpa-onnx | No. |",
  "",
  "You may use Smooth Orion for free for non-commercial purposes. English subtitles use the Whisper translate task. Other subtitle languages use NLLB-200 under CC-BY-NC-4.0, which covers that free non-commercial use of the weights. Station subtitles do not call a paid translator.",
  "",
];

if (unknown.length) {
  lines.push("## Unknown licences", "", ...unknown.map((row) => `- ${row.name}@${row.version}`), "");
}
if (flagged.length) {
  lines.push("## Restricted licences requiring review", "", ...flagged.map((row) => `- ${row.name}@${row.version}: ${row.license}. Review status: ${(review[row.name] && review[row.name].status) || "not recorded"}.`), "");
}

const unseen = [...unknown, ...flagged].filter((row) => !review[row.name]);
lines.push("## Review file", "", "Packages with an unknown or restricted licence must be named in `license-review.json`. An entry records that a person looked at it. It is not an approval unless its status is `approved`.", "");
writeFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), lines.join("\n"));
writeFileSync(path.join(root, "public", "oss-inventory.json"), JSON.stringify({ generatedFrom: "package-lock.json --omit=dev", packages: rows, flagged, unknown }, null, 2));
console.log(JSON.stringify({ packages: rows.length, unknown: unknown.map((row) => row.name), flagged: flagged.map((row) => `${row.name} ${row.license}`), unseen: unseen.map((row) => row.name) }, null, 2));
if (unseen.length) process.exit(1);
