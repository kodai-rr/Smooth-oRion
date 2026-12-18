import { readFileSync } from "node:fs";
import path from "node:path";

/** Packages confirmed in the October 2026 supply-chain wave. PHP and Laravel are not part of this app. */
const BANNED = ["tensorlake", "@subql/common", "litellm", "laravel-lang"];

export function assertCleanDependencies(root = process.cwd()) {
  const pkgPath = path.join(root, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const names = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
  const direct = names.filter((name) => BANNED.some((banned) => name === banned || name.startsWith(`${banned}/`)));
  if (direct.length) {
    throw new Error(`Refusing compromised packages: ${direct.join(", ")}`);
  }

  let lock = "";
  try {
    lock = readFileSync(path.join(root, "package-lock.json"), "utf8");
  } catch {
    return;
  }
  const nested = BANNED.filter((name) => lock.includes(`node_modules/${name}`));
  if (nested.length) {
    throw new Error(`Refusing compromised packages in the lockfile: ${nested.join(", ")}`);
  }
}
