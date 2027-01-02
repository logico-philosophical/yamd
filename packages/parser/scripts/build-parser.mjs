import fs from "node:fs";
import path from "node:path";
import peggy from "peggy";

const pkgDir = path.resolve(import.meta.dirname, "..");
const grammarPath = path.join(pkgDir, "grammar.peggy");
const distDir = path.join(pkgDir, "dist");

const grammarSource = fs.readFileSync(grammarPath, "utf8");
const warnings = [];
const compiledSource = peggy.generate(grammarSource, {
  cache: false,
  output: "source",
  format: "es",
  warning(stage, message) {
    warnings.push(`${stage}: ${message}`);
  },
});

if (warnings.length > 0) {
  throw new Error(`Peggy emitted warnings:\n${warnings.join("\n")}`);
}

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, "parser.js"), compiledSource, "utf8");
fs.writeFileSync(
  path.join(distDir, "parser.d.ts"),
  "export declare function parse(input: string): unknown;\n",
  "utf8",
);
