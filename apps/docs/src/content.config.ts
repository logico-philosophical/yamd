import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import katex from "katex";
import { createRenderer, escapeHtml, registerDefaultTags } from "yamd";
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
});

const PAGE_DESCRIPTIONS: Record<string, string> = {
  index:
    "Documentation for yamd — a heavyweight markup language that can do lightweight stuff too.",
  setup:
    "All ways to set up your environment for writing yamd: browser playground, npm library, math/highlighting adapters, CodeMirror 6, and Astro Starlight.",
  basics:
    "Learn how to write yamd: formatting, headings, blocks, lists, tables, literals, level escalation, and math.",
  "spec/syntax":
    "Lexical rules, tags, blocks, indentation, literal blocks, inline literals, and named/positional slots.",
  "spec/ast":
    "The 5-node render-only AST contract and recursive Slot / SlotBody data model.",
  "spec/evaluation":
    "Evaluator semantics, Accepts/Emits compatibility, auto-paragraphs, error model, and standard tag suite.",
  "library/api":
    "Complete public exports (yamd, yamd/codemirror, yamd/astro, yamd/styles.css) and SemVer stability guarantees.",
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
