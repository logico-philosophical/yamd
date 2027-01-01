import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { escapeHtml } from "@yamd/renderer";
import type { HighlightAdapter, MathAdapter } from "@yamd/tags";
import katex from "katex";

export const katexMathAdapter: MathAdapter = {
  render: (tex, { displayMode }) =>
    katex.renderToString(tex, { displayMode, throwOnError: false }),
};

export const jsHighlightAdapter: HighlightAdapter = {
  highlight: (code) => {
    const tree = javascriptLanguage.parser.parse(code);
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
