import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import katex from "katex";
import { createRenderer, escapeHtml, registerDefaultTags, renderComponent } from "yamd";
import { yamdLoader } from "yamd/astro";

const tsParser = javascriptLanguage.parser.configure({ dialect: "ts" });

const renderer = registerDefaultTags(createRenderer(), {
  math: {
    render: (tex, { displayMode }) =>
      katex.renderToString(tex, { displayMode, throwOnError: false }),
  },
  highlight: {
    highlight: (code) => {
      const tree = tsParser.parse(code);
      let out = "";
      let pos = 0;
      highlightTree(tree, classHighlighter, (from, to, classes) => {
        if (from > pos) {
          out += escapeHtml(code.slice(pos, from));
        }
        out += `<span class="${classes}">${escapeHtml(code.slice(from, to))}</span>`;
        pos = to;
      });
      if (pos < code.length) {
        out += escapeHtml(code.slice(pos));
      }
      return out;
    },
  },
}).define("example", {
  type: "leaf",
  accepts: "blocks",
  emits: "block",
  slots: {
    title: { accepts: "inline", count: "required" },
    in: { accepts: "plain", count: "required" },
    out: { accepts: "plain", count: "optional" },
  },
  render: (_noteHtml, slots, noteNodes) =>
    renderComponent(
      "example",
      {
        titleHtml: slots.title.body.value,
        input: slots.in.body.value,
        output:
          slots.out != null
            ? { type: "html", value: slots.out.body.value }
            : { type: "none" },
      },
      noteNodes.length > 0 ? { children: noteNodes } : {}
    ),
});

const PAGE_DESCRIPTIONS: Record<string, string> = {
  index:
    "Documentation for yamd — a heavyweight markup language that can do lightweight stuff too.",
  setup:
    "All ways to set up your environment for writing yamd: browser playground, npm library, math/highlighting adapters, CodeMirror 6, and Astro Starlight.",
  basics:
    "Learn how to write yamd: formatting, headings, blocks, lists, tables, literals, level escalation, and math.",
  spec:
    "Complete, implementation-independent yamd Language Specification with exhaustive examples covering syntax, indentation, literals, slots, evaluation, auto-paragraphs, errors, and standard elements.",
  "library/api":
    "Complete public exports (yamd, yamd/codemirror, yamd/astro, yamd/styles.css) and SemVer stability guarantees.",
  "library/ast":
    "Concrete JavaScript/TypeScript 5-node AST types, recursive Slot model, and Zod v4 validation schemas.",
  "library/custom-elements":
    "Defining custom leaf, list, grid, and structured elements, validating named slots, injecting adapters, and customizing errors.",
  "library/integrations":
    "Using yamd/astro with Astro Starlight, yamd/codemirror in CodeMirror 6, and theming yamd/styles.css.",
};

export const collections = {
  docs: defineCollection({
    loader: yamdLoader({
      base: "../../docs",
      renderer,
      getEntryData: ({ id, relativePath }) => {
        const editUrl = `https://github.com/logico-philosophical/yamd/edit/main/docs/${relativePath}`;
        return Object.hasOwn(PAGE_DESCRIPTIONS, id)
          ? { description: PAGE_DESCRIPTIONS[id], editUrl }
          : { editUrl };
      },
    }),
    schema: docsSchema(),
  }),
};
