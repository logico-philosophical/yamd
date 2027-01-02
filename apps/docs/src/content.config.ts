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
    "Specification, user guide, and API reference for yamd — a minimal, zero-escape-sequence plain-text markup language.",
  guide: "Learn how to write yamd, use lists, tables, math, literal blocks, and define custom tags.",
  api: "Complete public exports (yamd, yamd/codemirror, yamd/astro, yamd/styles.css) and SemVer stability guarantees.",
  syntax: "Lexical rules, tags, blocks, indentation, literal blocks, inline literals, and named/positional slots.",
  ast: "The 5-node render-only AST contract, recursive Slot model, and Zod validation schemas.",
  evaluation: "Evaluator semantics, ElementDef tagged union, auto-paragraphs, error handling, and standard tags.",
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
