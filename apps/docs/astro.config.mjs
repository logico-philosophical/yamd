import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://logico-philosophical.github.io",
  base: "/yamd/docs",
  integrations: [
    svelte(),
    starlight({
      title: "yamd",
      description:
        "A heavyweight markup language that can do lightweight stuff too.",
      components: {
        MarkdownContent: "./src/components/YamdContent.astro",
      },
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
        { label: "Environment Setup", slug: "setup" },
        { label: "Language Basics", slug: "basics" },
        {
          label: "Language Specification",
          items: [{ label: "yamd Specification", slug: "spec" }],
        },
        {
          label: "JavaScript Library",
          items: [
            { label: "Public API & SemVer", slug: "library/api" },
            { label: "AST & Zod Schemas", slug: "library/ast" },
            { label: "Custom Elements & Adapters", slug: "library/custom-elements" },
            { label: "Integrations & Tooling", slug: "library/integrations" },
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
