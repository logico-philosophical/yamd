{
  // --- Type Definitions (JSDoc / tsc --checkJs compatible) ---

  /**
   * Normal markup mode (outside LiteralBlocks).
   * Active: '[' (>= level), '`', ':::'. When `inBracket` is true, the closing
   * delimiter '>'*level + ']' is also active.
   * @typedef {{ type: "normal", level: number, inBracket: boolean }} NormalMode
   */

  /**
   * Inside ':::<', ':::<<', ... or ':::|<', ':::|<<', ... (level >= 1).
   * Active: '[' (>= level) only; '`' and standalone ':::' are disabled.
   * @typedef {{ type: "literal", level: number }} LiteralMode
   */

  /**
   * Inside bare ':::' or ':::|'. No markup is active; everything is plain text until dedent.
   * @typedef {{ type: "raw" }} RawMode
   */

  /** @typedef {NormalMode | LiteralMode | RawMode} Mode */

  /** @typedef {{ type: "raw", guttered: boolean } | { type: "literal", level: number, guttered: boolean }} LiteralMarkerInfo */
  /** @typedef {{ type: "none" } | { type: "body", nodes: Node[] }} BodyResult */

  /** @typedef {{ type: "text", value: string }} TextNode */
  /** @typedef {{ type: "inline_literal", value: string }} InlineLiteralNode */
  /** @typedef {{ type: "tag", name: string, children: Node[] }} TagNode */
  /** @typedef {{ type: "block", name: string, children: Node[] }} BlockNode */
  /** @typedef {{ type: "literal_block", children: Node[] }} LiteralBlockNode */
  /** @typedef {TextNode | InlineLiteralNode | TagNode | BlockNode | LiteralBlockNode} Node */

  // --- Parser State (three independent stacks + non-stacked scratch values) ---

  /** @type {Mode} */
  let mode = { type: "normal", level: 0, inBracket: false };
  /** @type {Mode[]} */
  const modeStack = [];

  /**
   * Exact prefix required on and stripped from lines in the active body.
   * Starts at "" for Document root. Ends with "| " directly inside a guttered
   * literal block (`:::|` / `:::|<`).
   * @type {string}
   */
  let bodyIndent = "";
  /** @type {string[]} */
  const bodyIndentStack = [];

  /**
   * Exact prefix of the line currently being parsed. Updated in place on
   * wrapped newlines inside BracketItem, and becomes `pendingHeaderIndent` for
   * any indented or guttered block opened on that line.
   * @type {string}
   */
  let lineIndent = "";
  /** @type {string[]} */
  const lineIndentStack = [];

  /**
   * Single-use parameter passed into IndentedBody or GutteredBody immediately
   * before entering it: the exact prefix of the header line. Read once before
   * any recursion occurs, so it needs no stack.
   * @type {string}
   */
  let pendingHeaderIndent = "";

  /**
   * Loop-control flag for LineContent: true once the most recently parsed Item
   * ended the current logical line (a block or literal_block). Always overwritten
   * right after each Item returns, so nested LineContent calls never interfere.
   * @type {boolean}
   */
  let lineEnded = false;

  /**
   * Scratch end offset used by BODY_PREFIX and GUTTER_PREFIX (non-recursive).
   * @type {number}
   */
  let prefixEnd = 0;

  // --- Stack Helpers ---

  /**
   * Internal helper used only by the typed pop functions below. Throws on
   * underflow because every push must be paired with a matching pop.
   * @template T
   * @param {T[]} stack
   * @returns {T}
   */
  function popStack(stack) {
    const value = stack.pop();
    if (value == null) throw new Error("Parser stack underflow");
    return value;
  }

  /**
   * @param {Mode} nextMode
   * @returns {void}
   */
  function pushMode(nextMode) {
    modeStack.push(mode);
    mode = nextMode;
  }

  /** @returns {void} */
  function popMode() {
    mode = popStack(modeStack);
  }

  /**
   * @param {string} nextIndent
   * @returns {void}
   */
  function pushBodyIndent(nextIndent) {
    bodyIndentStack.push(bodyIndent);
    bodyIndent = nextIndent;
  }

  /** @returns {void} */
  function popBodyIndent() {
    bodyIndent = popStack(bodyIndentStack);
  }

  /**
   * @param {string} nextIndent
   * @returns {void}
   */
  function pushLineIndent(nextIndent) {
    lineIndentStack.push(lineIndent);
    lineIndent = nextIndent;
  }

  /** @returns {void} */
  function popLineIndent() {
    lineIndent = popStack(lineIndentStack);
  }

  // --- AST & Whitespace Helpers ---

  /**
   * @param {string} value
   * @returns {TextNode}
   */
  function textNode(value) {
    return { type: "text", value };
  }

  /**
   * @param {Node} node
   * @returns {boolean}
   */
  function endsLine(node) {
    return node.type === "block" || node.type === "literal_block";
  }

  /**
   * @param {Node[]} nodes
   * @returns {Node[]}
   */
  function mergeNodes(nodes) {
    /** @type {Node[]} */
    const out = [];
    for (const node of nodes) {
      if (node.type === "text" && !node.value) continue;
      if (node.type === "text" && out.length > 0) {
        const previous = out[out.length - 1];
        if (previous.type === "text") {
          previous.value += node.value;
          continue;
        }
      }
      out.push(node);
    }
    return out;
  }

  /**
   * Strips `indent` from compatible blank lines, drops shorter or incompatible
   * blank/gutter prefixes before EOL, and preserves extra trailing whitespace
   * beyond `indent`.
   * @param {string} blank
   * @param {string} [indent]
   * @returns {string}
   */
  function stripBlank(blank, indent = bodyIndent) {
    if (!indent) return blank;
    if (blank.startsWith(indent)) return blank.slice(indent.length);
    if (blank.endsWith("\r\n")) return "\r\n";
    return blank.at(-1) ?? "";
  }
}

// Entry rule. Root starts with bodyIndent "" and collects leading and trailing
// blank lines and whitespace around Lines (which treats EOL as a separator and
// leaves outer newlines unconsumed).
Document
  = leading:BLANK_LINE*
  nodes:Lines?
  trailing:BLANK_LINE*
  ws:_
  EOF
  {
    return mergeNodes([
      textNode(leading.join("")),
      ...(nodes ?? []),
      textNode(trailing.join("") + ws)
    ]);
  }

// One or more non-blank lines sharing the active `bodyIndent` prefix, with EOL
// treated as a separator between consecutive lines. Stops before EOL on dedent
// or tab/space mismatch so trailing newlines remain in the enclosing scope.
Lines
  = first:Line
  rest:(
    eol:EOL
    blanks:BLANK_LINE*
    line:Line
    {
      const gap = eol + blanks.map(blank => stripBlank(blank)).join("");
      return [textNode(gap), ...line];
    }
  )*
  {
    return mergeNodes([...first, ...rest.flat()]);
  }

// Single non-blank line inside Lines, without consuming its trailing EOL.
// Strips `bodyIndent`, preserves extra leading whitespace verbatim, and records
// `lineIndent` for child blocks opened on this line.
Line
  = prefix:BODY_PREFIX
  ws:_
  !(EOL / EOF)
  &{ lineIndent = prefix + ws; return true; }
  nodes:LineContent
  {
    return ws ? [textNode(ws), ...nodes] : nodes;
  }

// One or more items on the current logical line, stopping before (without
// consuming) EOL, EOF, or right after a line-ending node (block or literal_block).
// Non-recursive via `lineEnded`; guaranteed non-empty so Peggy sees Line and
// IndentedBody always consume input.
LineContent
  = &{ lineEnded = false; return true; }
  @(
    &{ return !lineEnded; }
    item:Item
    &{ lineEnded = endsLine(item); return true; }
    { return item; }
  )+

// One atomic element allowed in either LineContent or BracketItem context.
// Block is tried before Tag so closed empty `@`-prefixed headers consume their
// following indented or same-line body rather than opening an empty inline tag.
Item
  = Block
  / Tag
  / LiteralBlock
  / InlineLiteral
  / text:LINE_TEXT { return textNode(text); }

// `@`-prefixed block header with an empty closed bracket body (e.g. `[@>]`,
// `[<@>.>]`, `[@]`). Consumes either an IndentedBody after EOL (leaving the
// header EOL unconsumed if no valid body line follows) or an optional single
// space separator plus the rest of the current line (where a following
// `:::` / `:::|` nests naturally as a LiteralBlock). Falls back cleanly to Tag
// if the header doesn't close immediately.
Block
  = open:TAG_OPEN
  "@"
  name:TAG_NAME
  ("." / " ")?
  &{ pushMode({ type: "normal", level: open.length - 1, inBracket: true }); return true; }
  close:TAG_CLOSE?
  &{ popMode(); return true; }
  &{ return close != null; }
  &{ pushMode({ type: "normal", level: open.length - 1, inBracket: false }); return true; }
  children:(
    _ &(EOL / EOF)
    @(
      EOL
      &{ pendingHeaderIndent = lineIndent; return true; }
      body:IndentedBody
      &{ return body.type === "body"; }
      { return body.nodes; }
      / "" { return []; }
    )
    / " "? @LineContent
    / &{ popMode(); return false; }
  )
  &{ popMode(); return true; }
  {
    return { type: "block", name, children };
  }

// Inline bracket construct `[name sep body]` (or `[<...>]`, ...); never fails
// or backtracks once opened. Resets `bodyIndent` and `lineIndent` to "" so line
// 1 behaves identically to wrapped BracketItem lines, restoring both on exit.
// Keeps `"@"?` so non-empty/unclosed headers like `[@>hello]` still strip `@`
// and parse as inline tags rather than body text.
Tag
  = open:TAG_OPEN
  "@"?
  name:TAG_NAME
  ("." / " ")?
  &{
    pushBodyIndent("");
    pushLineIndent("");
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    return true;
  }
  items:BracketItem*
  TAG_CLOSE?
  &{
    popMode();
    popLineIndent();
    popBodyIndent();
    return true;
  }
  {
    return { type: "tag", name, children: mergeNodes(items) };
  }

// One item inside Tag's bracket body, stopping before TAG_CLOSE so Tag consumes
// it. Handles EOL + leading whitespace itself so `lineIndent` stays current for
// any LiteralBlock or Block opened on a wrapped line (restored on popLineIndent).
BracketItem
  = !TAG_CLOSE
  @(
    eol:EOL
    ws:_
    &{ lineIndent = ws; return true; }
    { return textNode(eol + ws); }
    / Item
  )

// Standalone nameless literal block introduced by `:::`, `:::<`, `:::|`, `:::|<`,
// etc. at EOL/EOF. Leaves the header EOL unconsumed if no valid body line follows.
// `marker.type === "raw"` enters raw mode; otherwise keeps the stricter of
// `mode.level` and `marker.level`.
LiteralBlock
  = &{ return mode.type === "normal"; }
  marker:LiteralMarker
  nodes:(
    EOL
    &{
      if (mode.type !== "normal") return false;
      pendingHeaderIndent = lineIndent;
      pushMode(
        marker.type === "raw"
          ? { type: "raw" }
          : { type: "literal", level: Math.max(mode.level, marker.level) }
      );
      return true;
    }
    body:(
      &{ return marker.guttered; } @GutteredBody
      / IndentedBody
    )
    &{ popMode(); return true; }
    &{ return body.type === "body"; }
    { return body.nodes; }
    / "" { return []; }
  )
  {
    return { type: "literal_block", children: nodes };
  }

// Body of a guttered literal block (`:::|` or `:::|<`). Requires the first line
// to match `bodyIndent`, optional horizontal whitespace (extending
// `pendingHeaderIndent`), and either mandatory "| " or bare "|" at EOL/EOF.
// Anchors `bodyIndent` to `<prefix>| ` and joins GutterLines with EOL as a
// separator. Returns `{ type: "none" }` if the first line doesn't qualify
// (leaving the header EOL unconsumed), or `{ type: "body", nodes }` otherwise.
GutteredBody
  = &(
    prefix:BODY_PREFIX
    ws:_
    "|"
    (" " / &(EOL / EOF))
    &{
      const beforePipe = prefix + ws;
      if (!beforePipe.startsWith(pendingHeaderIndent)) return false;
      const anchor = beforePipe + "| ";
      pushBodyIndent(anchor);
      pushLineIndent(anchor);
      return true;
    }
  )
  @(
    first:GutterLine
    rest:(
      eol:EOL
      line:GutterLine
      { return [textNode(eol), ...line]; }
    )*
    {
      popLineIndent();
      popBodyIndent();
      return { type: "body", nodes: mergeNodes([...first, ...rest.flat()]) };
    }
    / &{ popLineIndent(); popBodyIndent(); return false; }
  )
  / "" { return { type: "none" }; }

// Single line inside a guttered block, without consuming its trailing EOL.
// Parses BODY_PREFIX + ws once, accepting either content after mandatory "| ",
// trailing spaces at EOL/EOF, or a bare "|" right before EOL/EOF.
GutterLine
  = BODY_PREFIX
  ws:_
  nodes:(
    &(EOL / EOF) { return []; }
    / &{ lineIndent = bodyIndent + ws; return true; }
    @LineContent
  )
  {
    return ws ? [textNode(ws), ...nodes] : nodes;
  }
  / GUTTER_PREFIX &(EOL / EOF) { return []; }

// Body of an indented or non-guttered literal block. Anchors `bodyIndent` to the
// first non-blank line strictly extending `pendingHeaderIndent` (exact prefix
// match keeps tabs and spaces incompatible), then delegates directly to Lines.
// Backtracks over leading blanks and returns `{ type: "none" }` if no valid
// first line exists (leaving the header EOL unconsumed).
IndentedBody
  = blanks:BLANK_LINE*
  &(
    prefix:BODY_PREFIX
    ws:_
    !(EOL / EOF)
    &{
      const fullIndent = prefix + ws;
      if (!fullIndent.startsWith(pendingHeaderIndent) || fullIndent.length <= pendingHeaderIndent.length) {
        return false;
      }
      pushBodyIndent(fullIndent);
      pushLineIndent(fullIndent);
      return true;
    }
  )
  @(
    nodes:Lines
    {
      const anchor = bodyIndent;
      popLineIndent();
      popBodyIndent();
      if (blanks.length === 0) return { type: "body", nodes };
      const leading = blanks.map(blank => stripBlank(blank, anchor)).join("");
      return { type: "body", nodes: mergeNodes([textNode(leading), ...nodes]) };
    }
    / &{ popLineIndent(); popBodyIndent(); return false; }
  )
  / "" { return { type: "none" }; }

// Backtick-delimited inline literal closed only by an exact-length run or EOF.
// Trims one leading/trailing space when closed and containing non-space text,
// enabling literal backticks via `` ` ``.
InlineLiteral
  = &{ return mode.type === "normal"; }
  ticks:TICKS
  value:$(
    run:TICKS &{ return run.length !== ticks.length; }
    / [^`]+
  )*
  close:(run:TICKS &{ return run.length === ticks.length; })?
  {
    if (
      close != null &&
      value.length >= 3 &&
      value[0] === " " &&
      value[value.length - 1] === " " &&
      /[^ ]/.test(value)
    ) {
      value = value.slice(1, -1);
    }
    return { type: "inline_literal", value };
  }

// --- Lexing & delimiter rules ---

// Maximal non-empty run of plain text within a single line (never contains
// newlines, since Trigger stops at EOL and BracketItem handles EOL itself).
LINE_TEXT
  = $(!Trigger .)+

// Any active markup boundary that stops LINE_TEXT. Reuses the real grammar rules
// instead of mirroring them in JS.
Trigger
  = EOL
  / TAG_CLOSE
  / TAG_OPEN
  / &{ return mode.type === "normal"; } ("`" / LiteralMarker)

// Matches `:::`, optional `|` (guttered mode), and any `<` run up to (without
// consuming) EOL/EOF so callers decide whether to consume the header newline.
// Returns `{ type: "raw" }` for `:::` / `:::|` or `{ type: "literal", level }` (>= 1).
LiteralMarker
  = ":::"
  gutter:"|"?
  level:"<"*
  _
  &(EOL / EOF)
  {
    return level.length === 0
      ? { type: "raw", guttered: gutter != null }
      : { type: "literal", level: level.length, guttered: gutter != null };
  }

// Active opening bracket delimiter (`[`, `[<`, ...) in any non-raw mode at or
// above `mode.level`.
TAG_OPEN
  = @open:$("[" "<"*)
  &{ return mode.type !== "raw" && open.length - 1 >= mode.level; }

// Closing bracket delimiter (`]`, `>]`, ...) matching the active bracket's
// exact level. Checks `]` and `>` prefix up front to stay O(1) on long '>' runs.
TAG_CLOSE
  = &{
    if (mode.type !== "normal" || !mode.inBracket) return false;
    const end = offset() + mode.level;
    if (input[end] !== "]") return false;
    for (let i = offset(); i < end; i++) {
      if (input[i] !== ">") return false;
    }
    return true;
  }
  @$(">"* "]")

// Shared name rule for Block and Tag. Putting `$[a-zA-Z0-9]*` last allows
// zero-length tag names implicitly without an optional wrapper.
TAG_NAME
  = $(">"+ / "!"+ / "$"+ / "%"+ / "^"+ / "&"+ / "*"+ / "+"+ / "="+ / "~"+ / "?"+ / "/"+ / "#"+ / "_"+ / "-"+ / ";"+ / "\""+ / "'"+ / "\\"+)
  / $[a-zA-Z0-9]*

// Contiguous backtick run, matched atomically so InlineLiteral ignores wrong lengths.
TICKS
  = $"`"+

// Whitespace-only line outside guttered scopes, or `<gutter>` / `<gutter> <ws>`
// line inside a nested `[@>]` beneath a guttered block. Callers pass it through
// stripBlank for the active bodyIndent.
BLANK_LINE
  = &{ return bodyIndent.includes("|"); }
  @$(GUTTER_PREFIX (" " _)? EOL)
  / &{ return !bodyIndent.includes("|"); }
  @$(_ EOL)

// Consumes the active `bodyIndent` prefix verbatim (matches "" at Document root).
BODY_PREFIX
  = &{
    if (!input.startsWith(bodyIndent, offset())) return false;
    prefixEnd = offset() + bodyIndent.length;
    return true;
  }
  @$(&{ return offset() < prefixEnd; } .)*

// Consumes the active gutter prefix (up through the last "|" of `bodyIndent`).
// Guaranteed to consume at least one character for Peggy's loop check.
GUTTER_PREFIX
  = &{
    const index = bodyIndent.lastIndexOf("|");
    if (index === -1) return false;
    const gutter = bodyIndent.slice(0, index + 1);
    if (!input.startsWith(gutter, offset())) return false;
    prefixEnd = offset() + gutter.length;
    return true;
  }
  @$(&{ return offset() < prefixEnd; } .)+

// Zero or more horizontal whitespace characters (spaces or tabs).
_
  = $[ \t]*

// Single line terminator (CRLF, LF, or CR), consumed atomically.
EOL
  = "\r\n" / "\n" / "\r"

// End of input (succeeds without consuming anything when at the end of `input`).
EOF
  = !.