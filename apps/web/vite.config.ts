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
  server: {
    fs: {
      allow: [path.resolve(import.meta.dirname, "../..")],
    },
  },
});
