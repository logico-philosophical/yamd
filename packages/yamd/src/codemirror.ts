import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
  type StringStream,
} from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { matchObject } from "@yamd/utils";

type LiteralScope =
  | { type: "raw"; indent: string; guttered: boolean }
  | { type: "literal"; indent: string; guttered: boolean; level: number };

type PendingLiteral =
  | { type: "raw"; guttered: boolean; headerIndent: string }
  | { type: "literal"; level: number; guttered: boolean; headerIndent: string };

type AttrMode = { type: "none" } | { type: "header" } | { type: "paren" };

type YamdState = {
  levels: number[];
  expectTagName: boolean;
  expectInlineAttr: boolean;
  attrMode: AttrMode;
  pendingLiteral: PendingLiteral | null;
  literal: LiteralScope | null;
  lineIndent: string;
};

const SYMBOL_NAME_RE = /^(?:>+|!+|\$+|%+|\^+|&+|\*+|=+|~+|\?+|\/+|#+|_+|"+|'+|-+|;+|\\+)/;
const SLOT_MARKER_RE = /^(?:@[a-zA-Z0-9_-]*|\++)/;
const WORD_NAME_RE = /^[a-zA-Z0-9]+/;

function gutterOf(indent: string): string {
  const index = indent.lastIndexOf("|");
  return index === -1 ? indent : indent.slice(0, index + 1);
}

function eatInlineLiteral(stream: StringStream): void {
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
}

function eatUnquotedAttr(stream: StringStream, inParen: boolean, minLevel: number): boolean {
  const start = stream.pos;
  const closer = `${">".repeat(minLevel)}]`;
  while (!stream.eol()) {
    const ch = stream.peek();
    if (
      ch == null ||
      ch === " " ||
      ch === "\t" ||
      ch === "=" ||
      ch === '"' ||
      ch === "'" ||
      ch === "`"
    ) {
      break;
    }
    if (inParen && ch === ")") {
      break;
    }
    if (stream.match(closer, false)) {
      break;
    }
    if (ch === "[") {
      const openPeek = stream.match(/^\[(<*)/, false);
      if (Array.isArray(openPeek) && openPeek[1].length >= minLevel) {
        break;
      }
    }
    if (ch === ":" && stream.match(/^:::(\|)?(<*)(?=[ \t]*$)/, false)) {
      break;
    }
    stream.next();
  }
  return stream.pos > start;
}

const yamdLanguage = StreamLanguage.define<YamdState>({
  startState: () => ({
    levels: [],
    expectTagName: false,
    expectInlineAttr: false,
    attrMode: { type: "none" },
    pendingLiteral: null,
    literal: null,
    lineIndent: "",
  }),

  copyState: (state) => ({
    levels: [...state.levels],
    expectTagName: state.expectTagName,
    expectInlineAttr: state.expectInlineAttr,
    attrMode: { ...state.attrMode },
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
      if (state.attrMode.type === "header") {
        if (stream.match(SLOT_MARKER_RE)) {
          return "atom";
        }
        if (stream.match(SYMBOL_NAME_RE) || stream.match(WORD_NAME_RE)) {
          return "tagName";
        }
      } else {
        if (stream.match(/^(?:\++|@[a-zA-Z0-9_-]+)/)) {
          state.attrMode = { type: "header" };
          return "atom";
        }
        if (stream.match(/^@(?=\s*>*\])/)) {
          state.attrMode = { type: "header" };
          return "atom";
        }
        if (stream.match(SYMBOL_NAME_RE) || stream.match(WORD_NAME_RE)) {
          state.expectInlineAttr = true;
          return "tagName";
        }
        state.expectInlineAttr = true;
      }
    }

    if (state.expectInlineAttr) {
      state.expectInlineAttr = false;
      if (stream.match("@(")) {
        state.attrMode = { type: "paren" };
        return "angleBracket";
      }
      if (stream.match(/^@"[^"\r\n]*"?/)) {
        return "string";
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
        state.attrMode = { type: "none" };
        return "angleBracket";
      }
    }

    if (state.attrMode.type !== "none") {
      if (state.attrMode.type === "paren" && stream.eat(")")) {
        state.attrMode = { type: "none" };
        return "angleBracket";
      }
      if (stream.match(/^[ \t]+/)) {
        return null;
      }
      if (stream.peek() === "[") {
        const openPeek = stream.match(/^\[(<*)/, false);
        if (Array.isArray(openPeek) && openPeek[1].length >= minLevel) {
          if (state.attrMode.type === "header") {
            state.levels.pop();
          }
          state.attrMode = { type: "none" };
          // fall through to normal TAG_OPEN handling below
        }
      }
      if (state.attrMode.type !== "none" && stream.match(/^:::(\|)?(<*)(?=[ \t]*$)/, false)) {
        if (state.attrMode.type === "header") {
          state.levels.pop();
        }
        state.attrMode = { type: "none" };
        // fall through to normal LiteralMarker handling below
      }
      if (state.attrMode.type !== "none") {
        if (stream.match(/^"[^"\r\n]*"?/) || stream.match(/^'[^'\r\n]*'?/)) {
          return "string";
        }
        if (stream.peek() === "`") {
          eatInlineLiteral(stream);
          return "string";
        }
        if (stream.eat("=")) {
          return "operator";
        }
        if (eatUnquotedAttr(stream, state.attrMode.type === "paren", minLevel)) {
          return "attributeName";
        }
        stream.next();
        return null;
      }
    }

    const inNormalMode = state.levels.length > 0 || state.literal == null;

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
      const openMatch = stream.match(/^\[(<*)(:(?!::))?/);
      if (Array.isArray(openMatch)) {
        const openLevel = openMatch[1].length;
        if (openLevel >= minLevel) {
          state.levels.push(openLevel);
          state.expectTagName = true;
          state.attrMode = openMatch[2] === ":" ? { type: "header" } : { type: "none" };
          return "angleBracket";
        }
        return null;
      }
    }

    if (inNormalMode && stream.peek() === "`") {
      eatInlineLiteral(stream);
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
  { tag: tags.attributeName, color: "var(--hl-attr)" },
  { tag: tags.operator, color: "var(--hl-bracket)" },
  { tag: tags.string, color: "var(--hl-string)" },
  { tag: tags.atom, color: "var(--hl-atom)", fontWeight: "700" },
]);

export const yamdHighlighting: Extension = [yamdLanguage, syntaxHighlighting(yamdHighlightStyle)];
