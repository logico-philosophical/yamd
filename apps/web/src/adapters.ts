import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { escapeHtml } from "@yamd/renderer";
import type { HighlightAdapter, MathAdapter } from "@yamd/tags";
import katex from "katex";

const tsParser = javascriptLanguage.parser.configure({ dialect: "ts" });
const JS_TS_LANGS = new Set(["js", "javascript", "ts", "typescript", "jsx", "tsx"]);

export const katexMathAdapter: MathAdapter = {
  render: (tex, { displayMode }) => katex.renderToString(tex, { displayMode, throwOnError: false }),
};

export const jsHighlightAdapter: HighlightAdapter = {
  highlight: (code, options) => {
    const lang = options?.language?.trim().toLowerCase() ?? "";
    if (lang.length > 0 && !JS_TS_LANGS.has(lang)) {
      return escapeHtml(code);
    }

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
};
