import fs from "node:fs";
import path from "node:path";

const pkgDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(pkgDir, "../..");
const distDir = path.join(pkgDir, "dist");

fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(
  path.join(repoRoot, "packages/tags/yamd.default.css"),
  path.join(distDir, "styles.css"),
);
fs.copyFileSync(path.join(repoRoot, "LICENSE"), path.join(pkgDir, "LICENSE"));
fs.copyFileSync(path.join(repoRoot, "README.md"), path.join(pkgDir, "README.md"));
