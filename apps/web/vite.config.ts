import path from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import peggy from "peggy";
import { defineConfig, type Plugin } from "vite";

function peggyPlugin(): Plugin {
  return {
    name: "vite-plugin-peggy",
    transform(code, id) {
      if (!id.endsWith(".peggy")) return null;
      const source = peggy.generate(code, {
        cache: false,
        output: "source",
        format: "es",
      });
      return { code: source, map: null };
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [peggyPlugin(), svelte()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/katex/")) return "katex";
          if (id.includes("node_modules/@codemirror/") || id.includes("node_modules/@lezer/")) {
            return "codemirror";
          }
          if (id.includes("node_modules/zod/")) return "zod";
          return null;
        },
      },
    },
  },
  server: {
    fs: {
      allow: [path.resolve(import.meta.dirname, "../..")],
    },
  },
});
