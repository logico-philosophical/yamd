import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import peggy from "peggy";
import { describe, expect, it } from "vitest";
import {
  AstSchema,
  type AstNode,
  type Attr,
  type BlockNode,
  type InlineLiteralNode,
  type LiteralBlockNode,
  type Slot,
  type TagNode,
  type TextNode,
} from "./ast.ts";
import { parse as parseDocument } from "./index.ts";

type PeggyWarning = {
  stage: peggy.Stage;
  message: string;
  location: peggy.LocationRange | null;
};

const grammarSource = fs.readFileSync(new URL("./grammar.peggy", import.meta.url), "utf8");
const warnings: PeggyWarning[] = [];
const parser = peggy.generate(grammarSource, {
  cache: false,
  warning(stage, message, location) {
    warnings.push({ stage, message, location: location ?? null });
  },
});

const text = (value: string): TextNode => ({ type: "text", value });
const lit = (value: string): InlineLiteralNode => ({ type: "inline_literal", value });
const flag = (name: string): Attr => ({ type: "flag", name });
const val = (value: string): Attr => ({ type: "value", value });
const kv = (key: string, value: string): Attr => ({ type: "kv", key, value });
const leaf = (
  children: AstNode[],
  named: Record<string, Slot[]> = {},
  attrs: Attr[] = [],
): Slot => ({
  attrs,
  named,
  body: { type: "leaf", children },
});
const list = (
  dimension: number,
  items: Slot[],
  named: Record<string, Slot[]> = {},
  attrs: Attr[] = [],
): Slot => ({
  attrs,
  named,
  body: { type: "list", dimension, items },
});
const tag = (name: string, children: AstNode[], attrs: Attr[] = []): TagNode => ({
  type: "tag",
  name,
  attrs,
  named: {},
  body: { type: "leaf", children },
});
const tagSlot = (name: string, s: Slot): TagNode => ({
  type: "tag",
  name,
  attrs: s.attrs,
  named: s.named,
  body: s.body,
});
const block = (name: string, children: AstNode[], attrs: Attr[] = []): BlockNode => ({
  type: "block",
  name,
  attrs,
  named: {},
  body: { type: "leaf", children },
});
const blockSlot = (name: string, s: Slot): BlockNode => ({
  type: "block",
  name,
  attrs: s.attrs,
  named: s.named,
  body: s.body,
});
const litBlock = (children: AstNode[]): LiteralBlockNode => ({ type: "literal_block", children });

function parse(input: string, name: string): AstNode[] {
  const actual: unknown = parser.parse(input);
  const validated = AstSchema.safeParse(actual);
  expect(validated.success, `${name}: ${validated.success ? "" : validated.error.message}`).toBe(
    true,
  );
  if (!validated.success) throw validated.error;
  return validated.data;
}

function cases(
  suiteName: string,
  list: readonly (readonly [name: string, input: string, expected: AstNode[]])[],
): void {
  describe(suiteName, () => {
    it.each(list)("%s", (name, input, expected) => {
      expect(parse(input, name)).toEqual(expected);
    });
  });
}

describe("AST schema validation", () => {
  it("rejects extra auxiliary fields on nodes", () => {
    expect(AstSchema.safeParse([{ type: "text", value: "hi", level: 0 }]).success).toBe(false);
    expect(
      AstSchema.safeParse([
        { type: "tag", name: "a", named: {}, body: { type: "leaf", children: [] }, closedBy: "]" },
      ]).success,
    ).toBe(false);
    expect(
      AstSchema.safeParse([{ type: "literal_block", children: [], mode: "raw" }]).success,
    ).toBe(false);
  });

  it("rejects invalid node types, missing fields, and non-array roots", () => {
    expect(AstSchema.safeParse({ type: "text", value: "hi" }).success).toBe(false);
    expect(AstSchema.safeParse([{ type: "unknown" }]).success).toBe(false);
    expect(
      AstSchema.safeParse([{ type: "block", named: {}, body: { type: "leaf", children: [] } }])
        .success,
    ).toBe(false);
    expect(
      AstSchema.safeParse([
        {
          type: "tag",
          name: "x",
          named: {},
          body: { type: "leaf", children: [{ type: "inline_literal" }] },
        },
      ]).success,
    ).toBe(false);
  });
});

describe("grammar compilation", () => {
  it("compiles with zero Peggy warnings", () => {
    expect(warnings).toEqual([]);
  });

  it("exposes a validated parse() entrypoint", () => {
    expect(parseDocument("[**hi]")).toEqual([tag("**", [text("hi")])]);
  });

  it("passes strict tsc --checkJs on grammar.peggy's embedded JS initializer", () => {
    const lines = grammarSource.split(/\r?\n/);
    expect(lines[0]?.trim()).toBe("{");
    const endIndex = lines.findIndex((line, i) => i > 0 && line === "}");
    expect(endIndex).toBeGreaterThan(0);

    const jsBlock = lines.slice(1, endIndex).join("\n") + "\nexport {};\n";
    const cacheDir = path.resolve(import.meta.dirname, "../../node_modules/.cache/yamd-checkjs");
    const jsPath = path.join(cacheDir, "grammar-init.js");
    const require = createRequire(import.meta.url);
    const tscPath = path.join(
      path.dirname(require.resolve("@typescript/native/package.json")),
      "bin/tsc",
    );

    fs.mkdirSync(cacheDir, { recursive: true });
    try {
      fs.writeFileSync(jsPath, jsBlock, "utf8");
      const output = execFileSync(
        process.execPath,
        [
          tscPath,
          "--ignoreConfig",
          "--checkJs",
          "--allowJs",
          "--noEmit",
          "--strict",
          "--target",
          "ES2023",
          jsPath,
        ],
        { encoding: "utf8" },
      );
      expect(output).toBe("");
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });
});

cases("Document & Lines boundaries", [
  [
    "leading blank lines with spaces, tabs, CRLF, and CR",
    "  \n\t\r\n\rhello",
    [text("  \n\t\r\n\rhello")],
  ],
  ["trailing blank lines and spaces without EOF newline", "hello\n  \n\t", [text("hello\n  \n\t")]],
  [
    "single line preserves leading and trailing horizontal whitespace",
    "  hello  ",
    [text("  hello  ")],
  ],
  ["single line with trailing EOL", "hello\n", [text("hello\n")]],
  ["mixed line endings inside Lines", "a\nb\r\nc\rd", [text("a\nb\r\nc\rd")]],
  [
    "multiple blank lines preserve exact whitespace between lines",
    "a\n  \t \n\nb",
    [text("a\n  \t \n\nb")],
  ],
  ["leading whitespace preserved on non-first lines", "a\n  b\n\tc", [text("a\n  b\n\tc")]],
  ["whitespace-only final line after content", "a\n  ", [text("a\n  ")]],
  ["multiple blank lines only", "\n\n\n", [text("\n\n\n")]],
]);

cases("LineContent & header whitespace handling", [
  ["text before Block on same line", "hi [:>] world", [text("hi "), block(">", [text("world")])]],
  [
    "hello [:**] hi drops single separator space",
    "hello [:**] hi",
    [text("hello "), block("**", [text("hi")])],
  ],
  [
    "[:;;;] ::: has single literal_block child with no stray space",
    "[:;;;] :::\n  x = 1",
    [block(";;;", [litBlock([text("x = 1")])])],
  ],
  ["[:>]   hi drops one separator space and keeps two", "[:>]   hi", [block(">", [text("  hi")])]],
  [
    "[:>]hi without separator space still parses same-line content",
    "[:>]hi",
    [block(">", [text("hi")])],
  ],
  [
    "text before LiteralBlock on same line",
    "hi :::\n  world",
    [text("hi "), litBlock([text("world")])],
  ],
  [
    "trailing markup on Block's same line stays inside Block",
    "[:>] a [**b] c",
    [block(">", [text("a "), tag("**", [text("b")]), text(" c")])],
  ],
  [
    "Tag does not end the line",
    "[**a] [b] c",
    [tag("**", [text("a")]), text(" "), tag("b", []), text(" c")],
  ],
  [
    "InlineLiteral does not end the line",
    "`a` [b] c",
    [lit("a"), text(" "), tag("b", []), text(" c")],
  ],
  [
    "trailing spaces after [:>] ::: header",
    "[:>] :::   \n  foo",
    [block(">", [litBlock([text("foo")])])],
  ],
  ["trailing spaces after [:>] before EOF", "[:>]   ", [block(">", [])]],
  [
    "trailing spaces after [:>] before indented body",
    "[:>]   \n  foo",
    [block(">", [text("foo")])],
  ],
  [
    "trailing spaces after [:>] before non-indented line",
    "[:>]   \nfoo",
    [block(">", []), text("\nfoo")],
  ],
  ["trailing spaces after ::: before EOF", ":::   ", [litBlock([])]],
  ["trailing spaces after ::: before indented body", ":::   \n  foo", [litBlock([text("foo")])]],
  [
    "trailing spaces after :::| before guttered body",
    ":::|   \n  | foo",
    [litBlock([text("foo")])],
  ],
]);

cases("bare, empty, and trailing gutter blocks", [
  ["bare gutter line", ":::|\n|", [litBlock([])]],
  ["bare gutter line with trailing space", ":::|\n| ", [litBlock([])]],
  ["indented bare gutter + trailing spaces", ":::|\n  |\n  |   ", [litBlock([text("\n  ")])]],
  [
    "gutter trailing spaces before trailing EOL",
    ":::|\n  |   \n",
    [litBlock([text("  ")]), text("\n")],
  ],
  [
    "gutter with content, bare gutter, blank line, outer text",
    ":::|\n  | hello\n  |\n\nhi",
    [litBlock([text("hello\n")]), text("\n\nhi")],
  ],
  ["empty gutter block when no space follows pipe", ":::|\n|x", [litBlock([]), text("\n|x")]],
  [
    "empty gutter block before un-guttered line",
    ":::|\n  hello",
    [litBlock([]), text("\n  hello")],
  ],
  ["empty gutter block before blank line", ":::|\n\nhi", [litBlock([]), text("\n\nhi")]],
]);

cases("ASCII triangle, outdented shapes, leading spaces, mixed tabs & spaces in :::|", [
  [
    "ASCII triangle in guttered block",
    ":::|\n  |   *\n  |  ***\n  | *****",
    [litBlock([text("  *\n ***\n*****")])],
  ],
  [
    "outdented continuation stops guttered block",
    ":::|\n  | a\n | b\nc",
    [litBlock([text("a")]), text("\n | b\nc")],
  ],
  [
    "leading spaces preserved inside guttered block",
    ":::|\n    |   indented\n    | base",
    [litBlock([text("  indented\nbase")])],
  ],
  [
    "tabs before gutter pipe are preserved as anchor",
    ":::|\n\t| tab-anchored\n\t| line2",
    [litBlock([text("tab-anchored\nline2")])],
  ],
  [
    "mixed tab and space mismatch stops guttered block",
    ":::|\n  | spaces\n\t| tab\n  | after",
    [litBlock([text("spaces")]), text("\n\t| tab\n  | after")],
  ],
  [
    "mixed tab-space before pipe must match exactly",
    ":::|\n\t | ok\n \t| nope",
    [litBlock([text("ok")]), text("\n \t| nope")],
  ],
  [
    "pipe characters inside gutter content are preserved",
    ":::|\n  | a | b\n  | | c",
    [litBlock([text("a | b\n| c")])],
  ],
  [
    "tab immediately after pipe does not qualify as gutter line",
    ":::|\n  |\ta",
    [litBlock([]), text("\n  |\ta")],
  ],
  ["tab after mandatory '| ' is preserved as content", ":::|\n  | \ta", [litBlock([text("\ta")])]],
  [
    "multiple leading bare gutter lines before content",
    ":::|\n  |\n  |\n  | a",
    [litBlock([text("\n\na")])],
  ],
  [
    "gutter line stops before non-guttered line at EOL",
    ":::|\n  | a\nb",
    [litBlock([text("a")]), text("\nb")],
  ],
  [
    "two consecutive gutter blocks separated by blank line",
    ":::|\n  | a\n\n:::|\n  | b",
    [litBlock([text("a")]), text("\n\n"), litBlock([text("b")])],
  ],
  [
    "tab header rejects space-indented gutter pipe",
    "\t:::|\n  | nope",
    [text("\t"), litBlock([]), text("\n  | nope")],
  ],
  [
    "space header rejects tab-indented gutter pipe",
    "  :::|\n\t| nope",
    [text("  "), litBlock([]), text("\n\t| nope")],
  ],
  [
    "CRLF line endings in guttered block",
    ":::|\r\n  | a\r\n  |\r\n  | b\r\n\r\nafter",
    [litBlock([text("a\r\n\r\nb")]), text("\r\n\r\nafter")],
  ],
  ["CR line endings in guttered block", ":::|\r  | a\r  |\r  | b", [litBlock([text("a\r\rb")])]],
]);

cases("guttered header-indent comparison, nested [:>], wrapped tags inside :::|<", [
  [
    "guttered header-indent >= matches equal indent",
    "  [<:> >] :::|<\n  | nested",
    [text("  "), block(">", [litBlock([text("nested")])])],
  ],
  [
    "guttered header-indent >= rejects shorter indent",
    "  [<:> >] :::|<\n | not nested",
    [text("  "), block(">", [litBlock([])]), text("\n | not nested")],
  ],
  [
    "nested [:>] inside :::|< with guttered blank line",
    ":::|<\n  | [<:> >]\n  |   nested\n  |\n  |   more\n  | back",
    [litBlock([block(">", [text("nested\n\nmore")]), text("\nback")])],
  ],
  [
    "wrapped tag inside :::|< does not strip gutters",
    ":::|<\n  | [<**line1\nline2>]",
    [litBlock([tag("**", [text("line1\nline2")])])],
  ],
  [
    "standalone ::: is disabled inside :::|<",
    ":::|<\n  | :::\n  |   still literal",
    [litBlock([text(":::\n  still literal")])],
  ],
  ["backticks are disabled inside :::|<", ":::|<\n  | `code`", [litBlock([text("`code`")])]],
  [
    "nested :::|< inside [<:> >] inside :::|<",
    ":::|<\n  | [<:> >] :::|<\n  |   | nested",
    [litBlock([block(">", [litBlock([text("nested")])])])],
  ],
  [
    "nested :::|< matching parent gutter indent",
    ":::|<\n  | [<:> >] :::|<\n  | | nested",
    [litBlock([block(">", [litBlock([text("nested")])])])],
  ],
  [
    "nested non-guttered ::: inside [<:> >] inside :::|<",
    ":::|<\n  | [<:> >]\n  |   :::\n  |     raw\n  |   after\n  | back",
    [litBlock([block(">", [litBlock([text("raw")]), text("\nafter")]), text("\nback")])],
  ],
  [
    "guttered blank line with extra spaces inside nested [:>]",
    ":::|<\n  | [<:> >]\n  |   a\n  |    \n  |   b",
    [litBlock([block(">", [text("a\n \nb")])])],
  ],
  [
    "guttered blank line with fewer spaces inside nested [:>]",
    ":::|<\n  | [<:> >]\n  |   a\n  |  \n  |   b",
    [litBlock([block(">", [text("a\n\nb")])])],
  ],
  [
    "nested [:>] inside :::|< stops at non-guttered line",
    ":::|<\n  | [<:> >]\n  |   a\n  | back\noutside",
    [litBlock([block(">", [text("a")]), text("\nback")]), text("\noutside")],
  ],
  [
    "wrapped tag inside :::|< keeps leading spaces literally",
    ":::|<\n  | [<**a\n  b>]",
    [litBlock([tag("**", [text("a\n  b")])])],
  ],
  [
    "wrapped tag inside :::|< keeps gutter bar literally",
    ":::|<\n  | [<**a\n  | b>]",
    [litBlock([tag("**", [text("a\n  | b")])])],
  ],
  [
    ":::|<< ignores level 0 and level 1 tags",
    ":::|<<\n  | [l0] [<l1>] [<<**l2>>]",
    [litBlock([text("[l0] [<l1>] "), tag("**", [text("l2")])])],
  ],
  [
    "guttered block inside indented [:>] stops cleanly at dedent",
    "  [:>]\n    :::|\n    | a\n    | b\n  after",
    [text("  "), block(">", [litBlock([text("a\nb")])]), text("\n  after")],
  ],
]);

cases("EOL-as-separator", [
  [
    "literal block leaves trailing blank lines outside",
    ":::\n  hello\n\nhi",
    [litBlock([text("hello")]), text("\n\nhi")],
  ],
  [
    "indented block leaves trailing blank lines outside",
    "[:>]\n  hello\n\nhi",
    [block(">", [text("hello")]), text("\n\nhi")],
  ],
  [
    "same-line block leaves trailing EOL outside",
    "[:>] hello\n\nhi",
    [block(">", [text("hello")]), text("\n\nhi")],
  ],
  ["empty literal block leaves header EOL outside", ":::\n\nhi", [litBlock([]), text("\n\nhi")]],
  ["empty block leaves header EOL outside", "[:>]\n\nhi", [block(">", []), text("\n\nhi")]],
  [
    "trailing EOL after block at end of doc",
    ":::\n  hello\n",
    [litBlock([text("hello")]), text("\n")],
  ],
  [
    "CRLFs work as EOL separator",
    ":::\r\n  hello\r\n\r\nhi",
    [litBlock([text("hello")]), text("\r\n\r\nhi")],
  ],
  ["CR line endings work", ":::\r  hello\r\rhi", [litBlock([text("hello")]), text("\r\rhi")]],
  ["empty document", "", []],
  ["whitespace-only document", "   \n\t\n  ", [text("   \n\t\n  ")]],
]);

cases("[:>] ::: nesting and literal blocks inside tags", [
  [
    "same-line [:>] ::: nests literal_block directly in block",
    "[:>] :::\n  foo\nbar",
    [block(">", [litBlock([text("foo")])]), text("\nbar")],
  ],
  ["indented ::: inside [:>]", "[:>]\n  :::\n    foo", [block(">", [litBlock([text("foo")])])]],
  [
    "literal block inside inline Tag",
    "[code :::\n  [not a tag]\n]",
    [tag("code", [litBlock([text("[not a tag]")]), text("\n")])],
  ],
  [
    "literal block directly after tag name with no separator",
    "[code:::\n  x\n]",
    [tag("code", [litBlock([text("x")]), text("\n")])],
  ],
  [
    "unclosed tag containing literal block",
    "[code :::\n  x\n",
    [tag("code", [litBlock([text("x")]), text("\n")])],
  ],
  [
    "guttered literal block on same line after [:>]",
    "  [:>] :::|\n  | a\n  | b\nout",
    [text("  "), block(">", [litBlock([text("a\nb")])]), text("\nout")],
  ],
  [
    "::: inside Tag inside :::< resets bodyIndent and lineIndent to ''",
    ":::< \n  before [<tag :::\n hi\n>]\n  after",
    [
      litBlock([
        text("before "),
        tag("tag", [litBlock([text("hi")]), text("\n")]),
        text("\nafter"),
      ]),
    ],
  ],
  [
    "::: inside Tag inside :::|< matches :::< behavior identically",
    ":::|<\n  | before [<tag :::\n hi\n>]\n  | after",
    [
      litBlock([
        text("before "),
        tag("tag", [litBlock([text("hi")]), text("\n")]),
        text("\nafter"),
      ]),
    ],
  ],
  [
    "column-0 content inside ::: inside Tag inside :::< does not nest",
    ":::< \n  before [<tag :::\nhi\n>]\n  after",
    [litBlock([text("before "), tag("tag", [litBlock([]), text("\nhi\n")]), text("\nafter")])],
  ],
]);

cases("Block header forms & nesting", [
  ["empty-name block [:]", "[:]", [block("", [])]],
  ["empty-name block with same-line text", "[:] hi", [block("", [text("hi")])]],
  ["empty-name block with space separator", "[: ] hi", [block("", [text("hi")])]],
  ["empty-name block with dot flag", "[:.] hi", [block("", [text("hi")], [flag(".")])]],
  ["block with trailing space separator", "[:> ] hi", [block(">", [text("hi")])]],
  ["block with dot flag", "[:>.] hi", [block(">", [text("hi")], [flag(".")])]],
  ["multi-char symbol block name", "[:**]\n  hi", [block("**", [text("hi")])]],
  ["alphanumeric block name", "[:foo]", [block("foo", [])]],
  ["block with dot flag and trailing space", "[:note. ]", [block("note", [], [flag(".")])]],
  ["two spaces inside block header stay empty attrs", "[:>  ]", [block(">", [])]],
  ["two dots inside block header parse as flag", "[:>..]", [block(">", [], [flag("..")])]],
  ["level-1 block with indented body", "[<:> >]\n  hello", [block(">", [text("hello")])]],
  [
    "level-1 block ignores single ] in same-line body",
    "[<:> >] a ] b",
    [block(">", [text("a ] b")])],
  ],
  ["unclosed level-1 block header captures lone ] as flag", "[<:>]", [block(">", [], [flag("]")])]],
  ["level-1 block header with dot flag", "[<:>.>]", [block(">", [], [flag(".")])]],
  [
    "level-2 block with level-2 mode disables level 0 and 1 tags",
    "[<<:> >>] [a] [<b] [<<c>>]",
    [block(">", [text("[a] [<b] "), tag("c", [])])],
  ],
  ["level-2 block header with extra spaces stays empty attrs", "[<<:>  >>]", [block(">", [])]],
  [
    "3-level nested blocks dedenting directly back to level 1",
    "[:>]\n  l1\n  [:>]\n    l2\n    [:>]\n      l3\n  back",
    [
      block(">", [
        text("l1\n"),
        block(">", [text("l2\n"), block(">", [text("l3")])]),
        text("\nback"),
      ]),
    ],
  ],
  [
    "Block inside Tag keeps closing ] inside Block's body",
    "[**[:>]]",
    [tag("**", [block(">", [text("]")])])],
  ],
]);

cases("tab/space incompatibility in IndentedBody", [
  [
    "tab header rejects space-indented body",
    "\t[:>]\n  nope",
    [text("\t"), block(">", []), text("\n  nope")],
  ],
  [
    "space header rejects tab-indented body",
    "  [:>]\n\tnope",
    [text("  "), block(">", []), text("\n\tnope")],
  ],
  [
    "tab header rejects space-indented literal block body",
    "\t:::\n  nope",
    [text("\t"), litBlock([]), text("\n  nope")],
  ],
  [
    "space header rejects tab-indented literal block body",
    "  :::\n\tnope",
    [text("  "), litBlock([]), text("\n\tnope")],
  ],
  [
    "tab body line 1 rejects space body line 2",
    "[:>]\n\tone\n  two",
    [block(">", [text("one")]), text("\n  two")],
  ],
  [
    "space body line 1 rejects tab body line 2",
    "[:>]\n  one\n\ttwo",
    [block(">", [text("one")]), text("\n\ttwo")],
  ],
  [
    "blank line stripping inside indented body",
    "[:>]\n  one\n    \n  two\n \nthree",
    [block(">", [text("one\n  \ntwo")]), text("\n \nthree")],
  ],
  [
    "leading blank lines before incompatible indent stay outside",
    "  [:>]\n\n  \n\tnope",
    [text("  "), block(">", []), text("\n\n  \n\tnope")],
  ],
  [
    "leading blank lines before dedented literal block stay outside",
    "  :::\n\n  not body",
    [text("  "), litBlock([]), text("\n\n  not body")],
  ],
  [
    "leading blank lines inside indented body before valid line",
    "[:>]\n\n  hello",
    [block(">", [text("\nhello")])],
  ],
  [
    "leading blank lines inside literal block before valid line",
    "  :::\n\n    body",
    [text("  "), litBlock([text("\nbody")])],
  ],
  [
    "tab body inside indented block with tab-space mix",
    "[:>]\n\t one\n\t two\n\t  three\n\tfour",
    [block(">", [text("one\ntwo\n three")]), text("\n\tfour")],
  ],
]);

cases("wrapped tags & lineIndent restoration", [
  [
    "wrapped tag preserves lineIndent for nested blocks",
    "[**[:>] world\n    [:>]\n     nested\n]",
    [
      tag("**", [
        block(">", [text("world")]),
        text("\n    "),
        block(">", [text("nested")]),
        text("\n"),
      ]),
    ],
  ],
  [
    "wrapped tag updates lineIndent from continuation whitespace",
    "[**hi\n    [:>]\n      in\n    out]",
    [tag("**", [text("hi\n    "), block(">", [text("in")]), text("\n    out")])],
  ],
  [
    "wrapped tag with inline same-line blocks keeps ] inside block",
    "[**hi\n  [:>] :::< ... after] [:>]\n  outer]",
    [
      tag("**", [
        text("hi\n  "),
        block(">", [text(":::< ... after] "), block(">", [])]),
        text("\n  outer"),
      ]),
    ],
  ],
  [
    "wrapped tag inside IndentedBody keeps outer block scope",
    "  [:>]\n    [**a\nb] [:>]\n    sibling",
    [
      text("  "),
      block(">", [tag("**", [text("a\nb")]), text(" "), block(">", []), text("\nsibling")]),
    ],
  ],
  [
    "Tag resets lineIndent to '' so indented sibling enters inner [:>]",
    "[:>]\n  [**[:>]\n  sibling]",
    [block(">", [tag("**", [block(">", [text("sibling]")])])])],
  ],
  [
    "Tag resets lineIndent to '' with closing ] on column 0",
    "[:>]\n  [**[:>]\n  sibling\n]",
    [block(">", [tag("**", [block(">", [text("sibling")]), text("\n")])])],
  ],
  ["wrapped tag with CRLF and CR newlines", "[**a\r\nb\rc]", [tag("**", [text("a\r\nb\rc")])]],
]);

cases("tags & names", [
  ["empty tag []", "[]", [tag("", [])]],
  ["space-separated nameless tag [ hello]", "[ hello]", [tag("", [text("hello")])]],
  [
    "leading dot is preserved in nameless tag [.hello] and [...]",
    "[.hello] [...]",
    [tag("", [text(".hello")]), text(" "), tag("", [text("...")])],
  ],
  ["word tag [foo bar]", "[foo bar]", [tag("foo", [text("bar")])]],
  [
    "alphanumeric tag names with digits",
    "[h1 title] [123 abc] [a1B2 text]",
    [
      tag("h1", [text("title")]),
      text(" "),
      tag("123", [text("abc")]),
      text(" "),
      tag("a1B2", [text("text")]),
    ],
  ],
  ["symbol tag [**bold]", "[**bold]", [tag("**", [text("bold")])]],
  [
    "every whitelisted symbol char in TAG_NAME",
    "[>a][!a][$a][%a][^a][&a][*a][=a][~a][?a][/a][#a][_a][-a][;a][\"a]['a][\\a]",
    [
      tag(">", [text("a")]),
      tag("!", [text("a")]),
      tag("$", [text("a")]),
      tag("%", [text("a")]),
      tag("^", [text("a")]),
      tag("&", [text("a")]),
      tag("*", [text("a")]),
      tag("=", [text("a")]),
      tag("~", [text("a")]),
      tag("?", [text("a")]),
      tag("/", [text("a")]),
      tag("#", [text("a")]),
      tag("_", [text("a")]),
      tag("-", [text("a")]),
      tag(";", [text("a")]),
      tag('"', [text("a")]),
      tag("'", [text("a")]),
      tag("\\", [text("a")]),
    ],
  ],
  [
    "backslash tag [\\] and block [:\\]",
    "[\\] [:\\] [\\\\]",
    [tag("\\", []), text(" "), block("\\", [tag("\\\\", [])])],
  ],
  [
    "repeated symbol chars in TAG_NAME",
    "[!!!hi] [---hi] [==hi] [;;;hi]",
    [
      tag("!!!", [text("hi")]),
      text(" "),
      tag("---", [text("hi")]),
      text(" "),
      tag("==", [text("hi")]),
      text(" "),
      tag(";;;", [text("hi")]),
    ],
  ],
  [
    "mixed symbol chars put only first repeated symbol in name",
    "[!*hi]",
    [tag("!", [text("*hi")])],
  ],
  ["alphanumeric immediately followed by symbol splits name", "[a*b]", [tag("a", [text("*b")])]],
  [
    "space-only separator rules preserve leading dots",
    "[foo.bar] [foo..bar] [foo  bar] [foo. bar] [foo .bar] [;.yamd] [;./a.sh] [$.5] [*...]",
    [
      tag("foo", [text(".bar")]),
      text(" "),
      tag("foo", [text("..bar")]),
      text(" "),
      tag("foo", [text(" bar")]),
      text(" "),
      tag("foo", [text(". bar")]),
      text(" "),
      tag("foo", [text(".bar")]),
      text(" "),
      tag(";", [text(".yamd")]),
      text(" "),
      tag(";", [text("./a.sh")]),
      text(" "),
      tag("$", [text(".5")]),
      text(" "),
      tag("*", [text("...")]),
    ],
  ],
  [
    "non-whitelisted leading symbol yields empty tag name",
    "[@hi] [,hi] [(hi)] [|hi]",
    [
      tag("", [text("@hi")]),
      text(" "),
      tag("", [text(",hi")]),
      text(" "),
      tag("", [text("(hi)")]),
      text(" "),
      tag("", [text("|hi")]),
    ],
  ],
  [
    ":-prefixed headers commit as Block with attributes and never fall back to Tag",
    "[:>hello] [:.foo]",
    [block(">", [block("", [], [flag(".foo")])], [flag("hello")])],
  ],
  [
    "space after colon yields unnamed block with flag",
    "[: foo]\n[:foo bar]",
    [block("", [], [flag("foo")]), text("\n"), block("foo", [], [flag("bar")])],
  ],
  ["level-1 :-prefixed empty block [<:> >]", "[<:> >]", [block(">", [])]],
  ["nested tags", "[**a [*b] c]", [tag("**", [text("a "), tag("*", [text("b")]), text(" c")])]],
  ["level-0 tag containing level-1 tag", "[a [<b >] c]", [tag("a", [tag("b", []), text(" c")])]],
  ["level-1 tag ignores level-0 opener", "[<a [b] >]", [tag("a", [text("[b] ")])]],
  [
    "level-1 tag ignores bare ] and closes on >]",
    "[<a ] b>]tail",
    [tag("a", [text("] b")]), text("tail")],
  ],
  ["level-2 tag ignores ] and >] and closes on >>]", "[<<a ] >] >>]", [tag("a", [text("] >] ")])]],
  ["level-2 tag ignores malformed >x> close", "[<<a >x> >>]", [tag("a", [text(">x> ")])]],
  ["extra > before closing >] stays in body text", "[<a >>>]", [tag("a", [text(">>")])]],
  ["unclosed tag parses cleanly to EOF", "[**hello", [tag("**", [text("hello")])]],
  ["unclosed nested tags parse cleanly to EOF", "[a [b [c", [tag("a", [tag("b", [tag("c", [])])])]],
  [
    "unclosed tag with newline parses cleanly",
    "[**hello\nworld",
    [tag("**", [text("hello\nworld")])],
  ],
  [
    "long > run inside [<...>] stays plain text until >]",
    "[<x " + ">".repeat(200) + ">]",
    [tag("x", [text(">".repeat(200))])],
  ],
  [
    "unclosed [< with long > run in body",
    "[<x " + ">".repeat(200),
    [tag("x", [text(">".repeat(200))])],
  ],
  [
    "unclosed multiline :-prefixed block header captures flags cleanly to EOF",
    "[:>hello\n  body",
    [block(">", [], [flag("hello"), flag("body")])],
  ],
]);

cases("inline literals", [
  ["empty closed double backtick literal", "``", [lit("")]],
  ["empty closed quad backtick literal", "````", [lit("")]],
  ["single backtick at EOF", "`", [lit("")]],
  ["unclosed inline literal runs to EOF", "`hello", [lit("hello")]],
  ["mismatched closing backticks stay inside literal", "`hello``", [lit("hello``")]],
  ["mismatched double backticks inside single-backtick literal", "`a``b`", [lit("a``b")]],
  ["double backtick trims single space around backtick", "`` ` ``", [lit("`")]],
  ["triple backticks wrap single and double backticks", "``` ` `` ```", [lit("` ``")]],
  ["single backticks wrap triple backticks", "`a```b`", [lit("a```b")]],
  ["single space inside backticks is not trimmed", "` `", [lit(" ")]],
  ["two spaces inside backticks are not trimmed", "`  `", [lit("  ")]],
  ["three spaces inside backticks are not trimmed", "`   `", [lit("   ")]],
  ["closed inline literal trims one space on each side", "` hello `", [lit("hello")]],
  ["closed inline literal trims only one space per side", "`  hello  `", [lit(" hello ")]],
  [
    "asymmetric leading/trailing space trimming when both sides have space",
    "`  a ` ` a  `",
    [lit(" a"), text(" "), lit("a ")],
  ],
  [
    "leading-only or trailing-only space is not trimmed",
    "` a` `a `",
    [lit(" a"), text(" "), lit("a ")],
  ],
  ["unclosed inline literal with outer spaces is not trimmed", "` a ", [lit(" a ")]],
  [
    "newlines and tabs at ends are not trimmed",
    "`\na\n` `\ta\t`",
    [lit("\na\n"), text(" "), lit("\ta\t")],
  ],
  [
    "multiline closed and unclosed inline literals",
    "`a\nb` `c\n\nd",
    [lit("a\nb"), text(" "), lit("c\n\nd")],
  ],
  [
    "inline literal suppresses tags, blocks, markers, and backslashes",
    "`[**a] [:>] ::: \\`",
    [lit("[**a] [:>] ::: \\")],
  ],
  [
    "unclosed inline literal inside Tag consumes closing ]",
    "[**`a] b]",
    [tag("**", [lit("a] b]")])],
  ],
  ["adjacent inline literals separated by space", "`a` `b`", [lit("a"), text(" "), lit("b")]],
]);

cases("literal backslash, plain punctuation, and Unicode", [
  [
    "backslash, brackets, double backslash stay plain text",
    "\\ [ ] \\\\",
    [text("\\ "), tag("", []), text(" \\\\")],
  ],
  ["lone backslash and closing bracket stay plain text", "\\ ] \\\\", [text("\\ ] \\\\")]],
  [
    "backslash before special syntax chars does not escape them",
    "\\[ \\] \\` \\\\ \\::: \\@ \\<",
    [text("\\"), tag("", [text("\\")]), text(" \\"), lit(" \\\\ \\::: \\@ \\<")],
  ],
  [
    "escaped-looking open bracket still opens tag",
    "\\[**bold]",
    [text("\\"), tag("**", [text("bold")])],
  ],
  ["escaped-looking backtick still opens inline literal", "\\`code`", [text("\\"), lit("code")]],
  [
    "lone angle brackets and unmatched closing brackets",
    "a < b > c >] ]",
    [text("a < b > c >] ]")],
  ],
  ["two colons stay plain text", ":: hello", [text(":: hello")]],
  [
    "Unicode and emoji in text, tag, inline literal, and literal block",
    "日本語 [**✨] `λ` :::\n  Привет 🌍",
    [
      text("日本語 "),
      tag("**", [text("✨")]),
      text(" "),
      lit("λ"),
      text(" "),
      litBlock([text("Привет 🌍")]),
    ],
  ],
]);

cases("LiteralMarker boundaries & ::: vs :::< vs :::<< nesting", [
  ["bare ::: at EOF", ":::", [litBlock([])]],
  ["bare :::| at EOF", ":::|", [litBlock([])]],
  ["bare :::< at EOF", ":::<", [litBlock([])]],
  ["bare :::|< at EOF", ":::|<", [litBlock([])]],
  [
    "non-EOL/EOF trailing tokens disable LiteralMarker",
    "::: hello\n:::x\n:::|x\n:::<x",
    [text("::: hello\n:::x\n:::|x\n:::<x")],
  ],
  [
    "four colons leave leading colon as text before :::",
    ":::: \n  x",
    [text(":"), litBlock([text("x")])],
  ],
  ["reversed :::|< order (:::<|) stays plain text", ":::<|\n  x", [text(":::<|\n  x")]],
  ["whitespace-only line after ::: stays outside", ":::\n   ", [litBlock([]), text("\n   ")]],
  [
    "dedented or equal-indent line after ::: stays outside",
    "  :::\n  not body\n not body",
    [text("  "), litBlock([]), text("\n  not body\n not body")],
  ],
  [
    "raw ::: disables tags, blocks, backticks, nested :::, and :::|",
    ":::\n  [**bold] `code` [:>]\n  :::\n    inner\n  :::|\n    | nope",
    [litBlock([text("[**bold] `code` [:>]\n:::\n  inner\n:::|\n  | nope")])],
  ],
  [
    ":::< enables level >= 1 tags only and disables :::|",
    ":::< \n  [ignored] [<**kept>] `no` :::\n  :::|\n    | no",
    [litBlock([text("[ignored] "), tag("**", [text("kept")]), text(" `no` :::\n:::|\n  | no")])],
  ],
  [
    ":::< allows [<:> >] to re-enter normal mode with :::",
    ":::< \n  [<:> >] :::\n    raw",
    [litBlock([block(">", [litBlock([text("raw")])])])],
  ],
  [
    ":::<< ignores level 0 and level 1 tags and backticks",
    ":::<<\n  [l0] [<l1>] [<<**l2>>] `no`",
    [litBlock([text("[l0] [<l1>] "), tag("**", [text("l2")]), text(" `no`")])],
  ],
  [
    "raw ::: inside [<...>] disables level-1 tags too",
    "[<:::\n  [not a tag]\n  [<**also literal>]\n>]",
    [tag("", [litBlock([text("[not a tag]\n[<**also literal>]")]), text("\n")])],
  ],
  [
    "raw ::: directly inside unnamed tag preserves all three colons",
    "[:::\n  hi\n]",
    [tag("", [litBlock([text("hi")]), text("\n")])],
  ],
  [
    ":::< inside [<...>] keeps level-1 tags active",
    "[< :::<\n  [not a tag]\n  [<**kept>]\n>]",
    [tag("", [litBlock([text("[not a tag]\n"), tag("**", [text("kept")])]), text("\n")])],
  ],
  [
    ":::< inside [<<...>>] inherits max level 2",
    "[<< [a] [<b] :::<\n  [<no>] [<<yes>>]\n>>]",
    [tag("", [text("[a] [<b] "), litBlock([text("[<no>] "), tag("yes", [])]), text("\n")])],
  ],
  [
    ":::<< inside [<...>] raises level to max 2",
    "[< :::<<\n  [<no>] [<<yes>>]\n>]",
    [tag("", [litBlock([text("[<no>] "), tag("yes", [])]), text("\n")])],
  ],
  [
    ":::|< inside [<<...>>] inherits max level 2",
    "[<< :::|<\n  | [<no>] [<<yes>>]\n>>]",
    [tag("", [litBlock([text("[<no>] "), tag("yes", [])]), text("\n")])],
  ],
]);

cases("state isolation across backtracks and parses", [
  [
    "multiple failed indented and guttered blocks in one document",
    "  [:>]\n | nope\n  :::|\n\t| nope\n  :::\n  nope\n[**ok] `yes`",
    [
      text("  "),
      block(">", []),
      text("\n | nope\n  "),
      litBlock([]),
      text("\n\t| nope\n  "),
      litBlock([]),
      text("\n  nope\n"),
      tag("**", [text("ok")]),
      text(" "),
      lit("yes"),
    ],
  ],
  ["multiple parses do not leak state across calls", ":::|\n|", [litBlock([])]],
  [
    "parse after failed gutter keeps root state clean",
    "  [<:> >] :::|<\n | not nested",
    [text("  "), block(">", [litBlock([])]), text("\n | not nested")],
  ],
  [
    "follow-up normal parse after failed gutter",
    "[**ok] `yes`",
    [tag("**", [text("ok")]), text(" "), lit("yes")],
  ],
]);

cases("named & positional slots (prefixes, blocks, hoisting, implicit items)", [
  [
    "1D list with [+] prefixes",
    "[:ul]\n  [+] First\n  [+] Second",
    [blockSlot("ul", list(1, [leaf([text("First\n")]), leaf([text("Second")])]))],
  ],
  [
    "1D list with [:+] blocks and implicit item between them",
    "[:ul]\n  [:+] First\n  Second\n  [:+] Third",
    [
      blockSlot(
        "ul",
        list(1, [leaf([text("First")]), leaf([text("\nSecond\n")]), leaf([text("Third")])]),
      ),
    ],
  ],
  [
    "1D list mixing [+] and [:+] freely",
    "[:ul]\n  [:+] One\n  [+] Two\n  [:+] Three",
    [blockSlot("ul", list(1, [leaf([text("One")]), leaf([text("Two\n")]), leaf([text("Three")])]))],
  ],
  [
    "leading and trailing empty cells with [+]",
    "[:ul]\n  [+] [+] b\n  [+] ",
    [blockSlot("ul", list(1, [leaf([]), leaf([text("b\n")]), leaf([])]))],
  ],
  [
    "LaTeX-style 2D table with bottom [@caption]",
    "[:table]\n  a [+] b [++]\n  c [+] d\n  [@caption] Quarterly [*Results]",
    [
      blockSlot(
        "table",
        list(
          2,
          [
            list(1, [leaf([text("a ")]), leaf([text("b ")])]),
            list(1, [leaf([text("\nc ")]), leaf([text("d\n")])]),
          ],
          { caption: [leaf([text("Quarterly "), tag("*", [text("Results")])])] },
        ),
      ),
    ],
  ],
  [
    "2D table with top [@caption] and [++] rows",
    "[:table]\n  [@caption] Quarterly [*Results]\n  [++] Metric [+] Q1 [+] Q2\n  [++] Revenue [+] $120k [+] $145k",
    [
      blockSlot(
        "table",
        list(
          2,
          [
            list(1, [leaf([text("Metric ")]), leaf([text("Q1 ")]), leaf([text("Q2\n")])]),
            list(1, [leaf([text("Revenue ")]), leaf([text("$120k ")]), leaf([text("$145k")])]),
          ],
          { caption: [leaf([text("Quarterly "), tag("*", [text("Results")]), text("\n")])] },
        ),
      ),
    ],
  ],
  [
    "nested-list-style 2D table with multi-paragraph cell",
    "[:table]\n  [++]\n    [+] aaaa\n    [+] bbbb\n\n    still bbbb\n  [++]\n    [+] cccc\n    [+] dddd",
    [
      blockSlot(
        "table",
        list(2, [
          list(1, [leaf([text("aaaa\n  ")]), leaf([text("bbbb\n\n  still bbbb\n")])]),
          list(1, [leaf([text("cccc\n  ")]), leaf([text("dddd")])]),
        ]),
      ),
    ],
  ],
  [
    "[:++] block rows with [+] cells and single-cell promotion",
    "[:table]\n  [:++] only one\n  [:++] a [+] b",
    [
      blockSlot(
        "table",
        list(2, [
          list(1, [leaf([text("only one")])]),
          list(1, [leaf([text("a ")]), leaf([text("b")])]),
        ]),
      ),
    ],
  ],
  [
    "two named 2D grids via [:@before] and [:@after] blocks",
    "[:diff]\n  [@caption] Matrix diff\n  [:@before]\n    a [+] b [++]\n    c [+] d\n  [:@after]\n    a [+] b [++]\n    c [+] e",
    [
      blockSlot(
        "diff",
        leaf([text("\n")], {
          caption: [leaf([text("Matrix diff\n")])],
          before: [
            list(2, [
              list(1, [leaf([text("a ")]), leaf([text("b ")])]),
              list(1, [leaf([text("\nc ")]), leaf([text("d")])]),
            ]),
          ],
          after: [
            list(2, [
              list(1, [leaf([text("a ")]), leaf([text("b ")])]),
              list(1, [leaf([text("\nc ")]), leaf([text("e")])]),
            ]),
          ],
        }),
      ),
    ],
  ],
  [
    "prefix [@before] and [@after] only consume up to [+] (not [@] > [+])",
    "[:diff]\n  [@caption] Matrix diff\n  [@before]\n    a [+] b [++]\n    c [+] d\n  [@after]\n    a [+] b [++]\n    c [+] e",
    [
      blockSlot(
        "diff",
        list(
          2,
          [
            list(1, [leaf([text("b ")])]),
            list(1, [leaf([text("\n  c ")]), leaf([text("d\n")])]),
            list(1, [leaf([text("b ")])]),
            list(1, [leaf([text("\n  c ")]), leaf([text("e")])]),
          ],
          {
            caption: [leaf([text("Matrix diff\n")])],
            before: [leaf([text("\n  a ")])],
            after: [leaf([text("\n  a ")])],
          },
        ),
      ),
    ],
  ],
  [
    "repeated named slots preserved in order without parse errors",
    "[:table]\n  [@caption] One\n  [@caption] Two\n  [++] a [+] b",
    [
      blockSlot(
        "table",
        list(2, [list(1, [leaf([text("a ")]), leaf([text("b")])])], {
          caption: [leaf([text("One\n")]), leaf([text("Two\n")])],
        }),
      ),
    ],
  ],
  [
    "hoisted [:@caption] between rows keeps rows separate and does not glue text",
    "[:table]\n  [:++] a [+] b\n  [:@caption] Sales\n  [:++] c [+] d",
    [
      blockSlot(
        "table",
        list(
          2,
          [
            list(1, [leaf([text("a ")]), leaf([text("b")])]),
            list(1, [leaf([text("c ")]), leaf([text("d")])]),
          ],
          { caption: [leaf([text("Sales")])] },
        ),
      ),
    ],
  ],
  [
    "[@] empty-name prefix exits named prefix back to default slot",
    "[card [@title] Hello [@] Body]",
    [tagSlot("card", leaf([text("Body")], { title: [leaf([text("Hello ")])] }))],
  ],
  [
    "semantic records: [:+] blocks containing [@field] prefixes",
    "[:datatable]\n  [:+]\n    [@lang] [**yamd]\n    [@escapes] None\n  [:+]\n    [@lang] Markdown\n    [@escapes] Backslash",
    [
      blockSlot(
        "datatable",
        list(1, [
          leaf([], {
            lang: [leaf([tag("**", [text("yamd")]), text("\n")])],
            escapes: [leaf([text("None")])],
          }),
          leaf([], {
            lang: [leaf([text("Markdown\n")])],
            escapes: [leaf([text("Backslash")])],
          }),
        ]),
      ),
    ],
  ],
  [
    "3D skipped dimension produces uniform 3D array",
    "[:cube]\n  a [+] b [+++]\n  c [+] d",
    [
      blockSlot(
        "cube",
        list(3, [
          list(2, [list(1, [leaf([text("a ")]), leaf([text("b ")])])]),
          list(2, [list(1, [leaf([text("\nc ")]), leaf([text("d")])])]),
        ]),
      ),
    ],
  ],
  [
    "level-escalated slots inside :::|< nested block",
    ":::|<\n  | [<:table>]\n  |   a [<+>] b",
    [litBlock([blockSlot("table", list(1, [leaf([text("a ")]), leaf([text("b")])]))])],
  ],
  [
    "slot markers at Document root degrade to Tag while unclosed slot headers stay slots",
    "[+] [table [@cap",
    [tag("", [text("+")]), text(" "), tagSlot("table", leaf([], { cap: [leaf([])] }))],
  ],
  [
    "prototype slot names like [@toString] do not collide",
    "[box [@toString] safe]",
    [tagSlot("box", leaf([], { toString: [leaf([text("safe")])] }))],
  ],
]);

cases("attributes on inline tags, blocks, and slots", [
  [
    'inline double-quoted shorthand @"..."',
    '[~@"https://example.com" link]',
    [tag("~", [text("link")], [val("https://example.com")])],
  ],
  [
    'inline @"..." without space separator',
    '[~@"https://example.com"link]',
    [tag("~", [text("link")], [val("https://example.com")])],
  ],
  [
    'inline @"..." preserves second space after separator',
    '[~@"https://example.com"  link]',
    [tag("~", [text(" link")], [val("https://example.com")])],
  ],
  [
    "inline @(...) with KV, flag, single-quoted, and backtick values",
    `[~@(href="https://example.com" newtab 'a "b"' \`c "d" 'e'\`) link]`,
    [
      tag(
        "~",
        [text("link")],
        [kv("href", "https://example.com"), flag("newtab"), val('a "b"'), val(`c "d" 'e'`)],
      ),
    ],
  ],
  [
    "inline @' and @` do NOT open attributes without parens",
    "[;@'foo'] [;@`bar`] [;@decorator]",
    [
      tag(";", [text("@'foo'")]),
      text(" "),
      tag(";", [text("@"), lit("bar")]),
      text(" "),
      tag(";", [text("@decorator")]),
    ],
  ],
  [
    'space between tag name and @(...) or @"..." disables inline attributes',
    '[; @(x)] [; @"y"]',
    [tag(";", [text("@(x)")]), text(" "), tag(";", [text('@"y"')])],
  ],
  [
    'unnamed inline tags with @(...) and @"..." work at root and inside slot scope',
    '[@"a" hi] [@(k=v) ho] [:>] [@"a" hi] [@(k=v) ho]',
    [
      tag("", [text("hi")], [val("a")]),
      text(" "),
      tag("", [text("ho")], [kv("k", "v")]),
      text(" "),
      block(">", [
        tag("", [text("hi")], [val("a")]),
        text(" "),
        tag("", [text("ho")], [kv("k", "v")]),
      ]),
    ],
  ],
  [
    "block header attributes: flagged, quoted, =val, KV, and no-space variants",
    '[:>quote]\n[:> "warn"]\n[:;;; "ts" lang=ts]\n[:;;;=ts]\n[: foo=bar]',
    [
      block(">", [], [flag("quote")]),
      text("\n"),
      block(">", [], [val("warn")]),
      text("\n"),
      block(";;;", [], [val("ts"), kv("lang", "ts")]),
      text("\n"),
      block(";;;", [], [val("ts")]),
      text("\n"),
      block("", [], [kv("foo", "bar")]),
    ],
  ],
  [
    "positional and named slot attributes (prefix and block forms)",
    '[:table]\n  [@caption "right"] Title\n  [++th] Metric [+ align="center" colspan=2] Q1\n  [:+ align=right] $120k\n  [:@note "small"] Footnote',
    [
      blockSlot(
        "table",
        list(
          2,
          [
            list(
              1,
              [
                leaf([text("Metric ")]),
                leaf([text("Q1\n")], {}, [kv("align", "center"), kv("colspan", "2")]),
                leaf([text("$120k")], {}, [kv("align", "right")]),
              ],
              {},
              [flag("th")],
            ),
          ],
          {
            caption: [leaf([text("Title\n")], {}, [val("right")])],
            note: [leaf([text("Footnote")], {}, [val("small")])],
          },
        ),
      ),
    ],
  ],
  [
    "multiline block header and multiline slot prefix preserve opening lineIndent",
    '  [:section\n    id="intro"\n    open\n  ]\n    hello\n  [:table]\n    [+\n      th\n      align="center"\n    ] cell',
    [
      text("  "),
      block("section", [text("hello")], [kv("id", "intro"), flag("open")]),
      text("\n  "),
      blockSlot("table", list(1, [leaf([text("cell")], {}, [flag("th"), kv("align", "center")])])),
    ],
  ],
  [
    "compact multiline block header closing on indented line still nests body",
    '  [:section\n    id="intro"]\n    hello',
    [text("  "), block("section", [text("hello")], [kv("id", "intro")])],
  ],
  [
    'keys cannot be quoted: ""="v" and "a"="b" yield two empty-key values',
    '[:x ""="v" "a"="b"]',
    [block("x", [], [val(""), val("v"), val("a"), val("b")])],
  ],
  [
    "quote in the middle of an unquoted value or flag starts a new value",
    `[:x a=foo"bar" b=foo'bar'baz c"d" a="x"b=y]`,
    [
      block(
        "x",
        [],
        [
          kv("a", "foo"),
          val("bar"),
          kv("b", "foo"),
          val("bar"),
          flag("baz"),
          flag("c"),
          val("d"),
          kv("a", "x"),
          kv("b", "y"),
        ],
      ),
    ],
  ],
  [
    "equals edge cases: query strings, empty values, bare =, and ==",
    "[:x href=https://example.com?a=1&b=2 a= b=c = == a==b]",
    [
      block(
        "x",
        [],
        [
          kv("href", "https://example.com?a=1&b=2"),
          kv("a", ""),
          kv("b", "c"),
          val(""),
          val("="),
          kv("a", "=b"),
        ],
      ),
    ],
  ],
  [
    "single-line double and single quotes stop at EOL without eating next line",
    '[:x "unclosed\n  next]\n[~@"unclosed\nnext]',
    [
      block("x", [], [val("unclosed"), flag("next")]),
      text("\n"),
      tag("~", [text("\nnext")], [val("unclosed")]),
    ],
  ],
  [
    "unquoted TAG_OPEN and ::: close unclosed attribute lists cleanly",
    "[~@(href=example.com [**bold]]\n[;;;@(lang=ts :::\n  code\n]\n[:> warn [**bold]",
    [
      tag("~", [tag("**", [text("bold")])], [kv("href", "example.com")]),
      text("\n"),
      tag(";;;", [litBlock([text("code")]), text("\n")], [kv("lang", "ts")]),
      text("\n"),
      block(">", [tag("**", [text("bold")])], [flag("warn")]),
    ],
  ],
  [
    "level-1 inline and block attributes allow literal level-0 brackets unquoted",
    '[<~@(data=arr[0]) x>]\n[<:> th>]\n[<:> "a]b">]',
    [
      tag("~", [text("x")], [kv("data", "arr[0]")]),
      text("\n"),
      block(">", [], [flag("th")]),
      text("\n"),
      block(">", [], [val("a]b")]),
    ],
  ],
  [
    "multiline backtick value inside attributes preserves newlines and quotes",
    "[:x alt=`line1\n\"line2\" 'line3'`]",
    [block("x", [], [kv("alt", "line1\n\"line2\" 'line3'")])],
  ],
]);

describe("totality fuzzing & linear-time stress tests", () => {
  function createPrng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const TOKENS = [
    "[",
    "[<",
    "[<<",
    "]",
    ">]",
    ">>]",
    ":",
    "::",
    ":::",
    ":::|",
    ":::<",
    ":::|<",
    "@",
    "@(",
    '@"',
    "@'",
    "@`",
    "+",
    "++",
    "[:+",
    "[:++",
    "[:@",
    "[@",
    "=",
    "==",
    '"',
    "'",
    "`",
    "``",
    "(",
    ")",
    "|",
    "| ",
    ">",
    "*",
    "**",
    ";",
    ";;;",
    "~",
    "\\",
    " ",
    "  ",
    "\t",
    "\n",
    "\r\n",
    "\r",
    "a",
    "th",
    "lang",
    "table",
    "caption",
    "日本語",
    "✨",
  ] as const;

  it("parses 2,000 seeded random adversarial inputs totally with valid AstSchema output", () => {
    const next = createPrng(0x7a1d2027);
    for (let i = 0; i < 2000; i++) {
      const length = 1 + Math.floor(next() * 48);
      let input = "";
      for (let j = 0; j < length; j++) {
        input += TOKENS[Math.floor(next() * TOKENS.length)];
      }
      const raw: unknown = parser.parse(input);
      const checked = AstSchema.safeParse(raw);
      expect(
        checked.success,
        `case #${String(i)} (${JSON.stringify(input)}): ${checked.success ? "" : checked.error.message}`,
      ).toBe(true);
    }
    // Verify state stays completely clean across thousands of backtracks
    expect(parse("[**ok] `yes`", "post-fuzz sanity")).toEqual([
      tag("**", [text("ok")]),
      text(" "),
      lit("yes"),
    ]);
  });

  it("handles pathological long repetitive inputs without quadratic blowup", () => {
    const inputs = [
      "[".repeat(300) + "a" + "]".repeat(300),
      "[:> ".repeat(200) + "x",
      "[:table]\n" + "  [+] a [++] b\n".repeat(150),
      ":::|\n" + "  | x\n".repeat(300),
      "[<x " + ">".repeat(1000) + ">]",
      '[:x "' + "a".repeat(1000) + "\n" + "  y ".repeat(200),
      "`".repeat(100) + "hello" + "`".repeat(99),
    ];
    for (const input of inputs) {
      const validated = AstSchema.safeParse(parser.parse(input));
      expect(validated.success).toBe(true);
    }
  });
});
