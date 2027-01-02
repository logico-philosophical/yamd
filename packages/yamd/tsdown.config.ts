import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    codemirror: "src/codemirror.ts",
    astro: "src/astro.ts",
  },
  format: ["esm"],
  platform: "neutral",
  dts: {
    tsc: { eager: true },
    compilerOptions: {
      rewriteRelativeImportExtensions: true,
    },
  },
  sourcemap: true,
  clean: true,
  fixedExtension: false,
  deps: {
    alwaysBundle: [/^@yamd\//],
    neverBundle: [/^node:/],
  },
});
