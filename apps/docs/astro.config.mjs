import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://logico-philosophical.github.io",
  base: "/yamd/docs",
  integrations: [
    starlight({
      title: "yamd",
      description:
        "A heavyweight markup language that can do lightweight stuff too.",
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
          items: [
            { label: "Syntax", slug: "spec/syntax" },
            { label: "AST", slug: "spec/ast" },
            { label: "Evaluation & Standard Tags", slug: "spec/evaluation" },
          ],
        },
        {
          label: "JavaScript Library",
          items: [
            { label: "Public API & SemVer", slug: "library/api" },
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
