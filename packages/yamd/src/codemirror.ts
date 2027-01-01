import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { matchObject } from "@yamd/utils";

type LiteralScope =
  | { type: "raw"; indent: string; guttered: boolean }
  | { type: "literal"; indent: string; guttered: boolean; level: number };

type PendingLiteral =
  | { type: "raw"; guttered: boolean; headerIndent: string }
  | { type: "literal"; level: number; guttered: boolean; headerIndent: string };

type YamdState = {
  levels: number[];
  expectTagName: boolean;
  pendingLiteral: PendingLiteral | null;
  literal: LiteralScope | null;
  lineIndent: string;
};

const SYMBOL_NAME_RE =
  /^(?:>+|!+|\$+|%+|\^+|&+|\*+|=+|~+|\?+|\/+|#+|_+|"+|'+|-+|;+|\\+)/;
const SLOT_MARKER_RE = /^(?::[a-zA-Z0-9_-]*|\++)/;
const WORD_NAME_RE = /^[a-zA-Z0-9]+/;

function gutterOf(indent: string): string {
  const index = indent.lastIndexOf("|");
  return index === -1 ? indent : indent.slice(0, index + 1);
}

const yamdLanguage = StreamLanguage.define<YamdState>({
  startState: () => ({
    levels: [],
    expectTagName: false,
    pendingLiteral: null,
    literal: null,
    lineIndent: "",
  }),

  copyState: (state) => ({
    levels: [...state.levels],
    expectTagName: state.expectTagName,
    pendingLiteral: state.pendingLiteral != null ? { ...state.pendingLiteral } : null,
    literal: state.literal != null ? { ...state.literal } : null,
    lineIndent: state.lineIndent,
  }),

  token: (stream, state) => {
    if (stream.sol()) {
      const wsMatch = stream.match(/^[ \t]*/);
      const ws = Array.isArray(wsMatch) ? wsMatch[0] : "";
      state.lineIndent = ws;

      if (state.pendingLiteral != null) {
        const pending = state.pendingLiteral;
        if (pending.guttered) {
          state.pendingLiteral = null;
          if (ws.startsWith(pending.headerIndent) && stream.match(/^\|(?= |$)/)) {
            const anchor = `${ws}| `;
            state.literal = matchObject(pending, {
              raw: (): LiteralScope => ({ type: "raw", indent: anchor, guttered: true }),
              literal: (p): LiteralScope => ({
                type: "literal",
                indent: anchor,
                guttered: true,
                level: p.level,
              }),
            });
            return "atom";
          }
        } else if (!stream.eol()) {
          state.pendingLiteral = null;
          if (ws.startsWith(pending.headerIndent) && ws.length > pending.headerIndent.length) {
            state.literal = matchObject(pending, {
              raw: (): LiteralScope => ({ type: "raw", indent: ws, guttered: false }),
              literal: (p): LiteralScope => ({
                type: "literal",
                indent: ws,
                guttered: false,
                level: p.level,
              }),
            });
          }
        }
      } else if (state.literal != null && state.levels.length === 0) {
        if (state.literal.guttered) {
          const gutter = gutterOf(state.literal.indent);
          const lineRest = `${ws}${stream.string.slice(stream.pos)}`;
          if (lineRest.startsWith(state.literal.indent) || lineRest === gutter) {
            if (stream.match(/^\|(?= |$)/)) {
              return "atom";
            }
          } else {
            state.literal = null;
          }
        } else if (!stream.eol() && !ws.startsWith(state.literal.indent)) {
          state.literal = null;
        }
      }

      if (ws.length > 0) return null;
    }

    if (state.expectTagName) {
      state.expectTagName = false;
      if (stream.match(SLOT_MARKER_RE)) {
        return "atom";
      }
      if (stream.match(SYMBOL_NAME_RE) || stream.match(WORD_NAME_RE)) {
        return "tagName";
      }
    }

    const inBracket = state.levels.length > 0;

    if (!inBracket && state.literal?.type === "raw") {
      stream.skipToEnd();
      return "string";
    }

    const minLevel = inBracket
      ? state.levels[state.levels.length - 1]
      : state.literal?.type === "literal"
        ? state.literal.level
        : 0;

    if (inBracket) {
      const closer = `${">".repeat(minLevel)}]`;
      if (stream.match(closer)) {
        state.levels.pop();
        return "angleBracket";
      }
    }

    const inNormalMode = inBracket || state.literal == null;

    if (inNormalMode) {
      const markerMatch = stream.match(/^:::(\|)?(<*)(?=[ \t]*$)/);
      if (Array.isArray(markerMatch)) {
        const guttered = markerMatch[1] === "|";
        const angleCount = markerMatch[2].length;
        const headerIndent = inBracket ? "" : state.lineIndent;
        state.pendingLiteral =
          angleCount === 0
            ? { type: "raw", guttered, headerIndent }
            : { type: "literal", level: Math.max(minLevel, angleCount), guttered, headerIndent };
        return "keyword";
      }
    }

    if (stream.peek() === "[") {
      const openMatch = stream.match(/^\[(<*)(@)?/);
      if (Array.isArray(openMatch)) {
        const openLevel = openMatch[1].length;
        if (openLevel >= minLevel) {
          state.levels.push(openLevel);
          state.expectTagName = true;
          return "angleBracket";
        }
        return null;
      }
    }

    if (inNormalMode && stream.peek() === "`") {
      const start = stream.pos;
      while (stream.eat("`")) {
        // consume opening run
      }
      const tickCount = stream.pos - start;
      const closeRe = new RegExp(`\`{${String(tickCount)}}(?!\`)`);
      while (!stream.eol()) {
        if (stream.peek() === "`" && stream.match(closeRe)) {
          break;
        }
        stream.next();
      }
      return "string";
    }

    stream.next();
    return null;
  },
});

const yamdHighlightStyle = HighlightStyle.define([
  { tag: tags.angleBracket, color: "var(--hl-bracket)", fontWeight: "600" },
  { tag: tags.tagName, color: "var(--hl-tag)", fontWeight: "700" },
  { tag: tags.keyword, color: "var(--hl-attr)", fontWeight: "700" },
  { tag: tags.string, color: "var(--hl-string)" },
  { tag: tags.atom, color: "var(--hl-atom)", fontWeight: "700" },
]);

export const yamdHighlighting: Extension = [
  yamdLanguage,
  syntaxHighlighting(yamdHighlightStyle),
];
