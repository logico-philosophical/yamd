import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://logico-philosophical.github.io",
  base: "/yamd/docs",
  integrations: [
    starlight({
      title: "yamd",
      description:
        "Minimal, human-friendly, zero-escape-sequence plain-text markup language.",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/logico-philosophical/yamd",
        },
        {
          icon: "rocket",
          label: "Playground",
          href: "https://logico-philosophical.github.io/yamd/",
        },
      ],
      customCss: ["katex/dist/katex.min.css", "./src/styles/custom.css"],
      sidebar: [
        { label: "Overview", slug: "index" },
        { label: "User Guide", slug: "guide" },
        {
          label: "Reference & Specification",
          items: [
            { label: "Public API & SemVer", slug: "api" },
            { label: "Syntax Specification", slug: "syntax" },
            { label: "AST Specification", slug: "ast" },
            { label: "Evaluation & Rendering", slug: "evaluation" },
          ],
        },
        {
          label: "Interactive Playground ↗",
          link: "https://logico-philosophical.github.io/yamd/",
        },
      ],
    }),
  ],
});
