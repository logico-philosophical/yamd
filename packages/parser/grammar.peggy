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

  /** @typedef {{ type: "flag", name: string } | { type: "value", value: string } | { type: "kv", key: string, value: string }} Attr */
  /** @typedef {{ type: "text", value: string }} TextNode */
  /** @typedef {{ type: "inline_literal", value: string }} InlineLiteralNode */
  /** @typedef {{ type: "leaf", children: Node[] } | { type: "list", dimension: number, items: Slot[] }} SlotBody */
  /** @typedef {{ attrs: Attr[], named: Record<string, Slot[]>, body: SlotBody }} Slot */
  /** @typedef {{ type: "tag", name: string, attrs: Attr[], named: Record<string, Slot[]>, body: SlotBody }} TagNode */
  /** @typedef {{ type: "block", name: string, attrs: Attr[], named: Record<string, Slot[]>, body: SlotBody }} BlockNode */
  /** @typedef {{ type: "literal_block", children: Node[] }} LiteralBlockNode */
  /** @typedef {TextNode | InlineLiteralNode | TagNode | BlockNode | LiteralBlockNode} Node */

  /** @typedef {{ type: "slot_named_prefix", name: string, attrs: Attr[] }} SlotNamedPrefixToken */
  /** @typedef {{ type: "slot_named_block", name: string, slot: Slot }} SlotNamedBlockToken */
  /** @typedef {{ type: "slot_pos_prefix", dimension: number, attrs: Attr[] }} SlotPosPrefixToken */
  /** @typedef {{ type: "slot_pos_block", dimension: number, slot: Slot }} SlotPosBlockToken */
  /** @typedef {Node | SlotNamedPrefixToken | SlotNamedBlockToken | SlotPosPrefixToken | SlotPosBlockToken} ScopeToken */
  /** @typedef {Node | SlotPosPrefixToken | SlotPosBlockToken | { type: "boundary" }} PositionalToken */
  /** @typedef {{ type: "none" } | { type: "body", nodes: ScopeToken[] }} BodyResult */
  /** @typedef {{ type: "none" } | { type: "open", implicit: boolean, attrs: Attr[], tokens: PositionalToken[] }} ActiveSlice */
  /** @typedef {{ type: "none" } | { type: "open", name: string, attrs: Attr[], nodes: Node[] }} ActiveNamedPrefix */

  // --- Parser State (four independent stacks + non-stacked scratch values) ---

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
   * True inside any slot-bearing scope (Tag, Block, NamedSlotBlock,
   * PositionalSlotBlock); false at Document root and directly inside
   * LiteralBlock so internal slot tokens can never leak into the AST.
   * @type {boolean}
   */
  let inSlotScope = false;
  /** @type {boolean[]} */
  const slotScopeStack = [];

  /**
   * Single-use parameter passed into IndentedBody or GutteredBody immediately
   * before entering it: the exact prefix of the header line. Read once before
   * any recursion occurs, so it needs no stack.
   * @type {string}
   */
  let pendingHeaderIndent = "";

  /**
   * Loop-control flag for LineContent: true once the most recently parsed Item
   * ended the current logical line (a block, literal_block, or slot block).
   * Always overwritten right after each Item returns, so nested LineContent
   * calls never interfere.
   * @type {boolean}
   */
  let lineEnded = false;

  /**
   * Scratch end offset used by BODY_PREFIX and GUTTER_PREFIX (non-recursive).
   * @type {number}
   */
  let prefixEnd = 0;

  /**
   * True while parsing the interior of inline `@(...)` so `)` terminates the
   * attribute list; false inside closed bracket headers (`[:...]`, `[+...]`,
   * `[@...]`). Never recursive because attributes cannot nest.
   * @type {boolean}
   */
  let inParenAttrs = false;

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

  /**
   * @param {boolean} nextInSlotScope
   * @returns {void}
   */
  function pushSlotScope(nextInSlotScope) {
    slotScopeStack.push(inSlotScope);
    inSlotScope = nextInSlotScope;
  }

  /** @returns {void} */
  function popSlotScope() {
    inSlotScope = popStack(slotScopeStack);
  }

  // --- AST, Slot & Whitespace Helpers ---

  /**
   * @param {string} value
   * @returns {TextNode}
   */
  function textNode(value) {
    return { type: "text", value };
  }

  /**
   * @param {ScopeToken} token
   * @returns {boolean}
   */
  function endsLine(token) {
    return (
      token.type === "block" ||
      token.type === "literal_block" ||
      token.type === "slot_named_block" ||
      token.type === "slot_pos_block"
    );
  }

  /**
   * Merges adjacent text nodes and drops empty text nodes.
   * @template {ScopeToken} T
   * @param {T[]} tokens
   * @returns {T[]}
   */
  function mergeTokens(tokens) {
    /** @type {T[]} */
    const out = [];
    for (const token of tokens) {
      if (token.type === "text" && !token.value) continue;
      if (token.type === "text" && out.length > 0) {
        const previous = out[out.length - 1];
        if (previous.type === "text") {
          previous.value += token.value;
          continue;
        }
      }
      out.push(token);
    }
    return out;
  }

  /**
   * Casts tokens from a non-slot scope (Document / LiteralBlock) to Node[].
   * @param {ScopeToken[]} tokens
   * @returns {Node[]}
   */
  function asNodes(tokens) {
    /** @type {Node[]} */
    const out = [];
    for (const token of tokens) {
      if (
        token.type === "text" ||
        token.type === "inline_literal" ||
        token.type === "tag" ||
        token.type === "block" ||
        token.type === "literal_block"
      ) {
        out.push(token);
      }
    }
    return mergeTokens(out);
  }

  /**
   * @param {PositionalToken[]} tokens
   * @returns {boolean}
   */
  function isWhitespaceOnly(tokens) {
    for (const token of tokens) {
      if (token.type === "boundary") continue;
      if (token.type !== "text" || !/^[ \t\r\n]*$/.test(token.value)) return false;
    }
    return true;
  }

  /**
   * Promotes a Slot's positional body up to `targetDimension` so sibling
   * entries in a d-dimensional list all have uniform depth `d - 1`.
   * @param {Slot} slot
   * @param {number} targetDimension
   * @returns {Slot}
   */
  function promoteSlot(slot, targetDimension) {
    const currentDim = slot.body.type === "leaf" ? 0 : slot.body.dimension;
    if (currentDim >= targetDimension) return slot;
    /** @type {SlotBody} */
    let body = slot.body;
    for (let dim = currentDim + 1; dim <= targetDimension; dim++) {
      body = { type: "list", dimension: dim, items: [{ attrs: [], named: {}, body }] };
    }
    return { attrs: slot.attrs, named: slot.named, body };
  }

  /**
   * Top-down positional partitioner for Phase 2 (from `dimension` down to 0).
   * Handles mixed `[+]` prefixes and `[:+]` blocks uniformly via implicit items.
   * @param {PositionalToken[]} tokens
   * @param {number} dimension
   * @returns {SlotBody}
   */
  function partitionPositional(tokens, dimension) {
    if (dimension === 0) {
      /** @type {Node[]} */
      const children = [];
      for (const token of tokens) {
        if (
          token.type === "text" ||
          token.type === "inline_literal" ||
          token.type === "tag" ||
          token.type === "block" ||
          token.type === "literal_block"
        ) {
          children.push(token);
        }
      }
      return { type: "leaf", children: mergeTokens(children) };
    }

    let hasMarkerAtDimension = false;
    for (const token of tokens) {
      if (
        (token.type === "slot_pos_prefix" || token.type === "slot_pos_block") &&
        token.dimension === dimension
      ) {
        hasMarkerAtDimension = true;
        break;
      }
    }

    if (!hasMarkerAtDimension) {
      return {
        type: "list",
        dimension,
        items: [{ attrs: [], named: {}, body: partitionPositional(tokens, dimension - 1) }],
      };
    }

    /** @type {Slot[]} */
    const items = [];
    /** @type {ActiveSlice} */
    let current = { type: "none" };

    /** @returns {void} */
    function flushCurrent() {
      if (current.type === "none") return;
      if (current.implicit && isWhitespaceOnly(current.tokens)) {
        current = { type: "none" };
        return;
      }
      items.push({
        attrs: current.attrs,
        named: {},
        body: partitionPositional(current.tokens, dimension - 1),
      });
      current = { type: "none" };
    }

    for (const token of tokens) {
      if (token.type === "slot_pos_block" && token.dimension === dimension) {
        flushCurrent();
        items.push(promoteSlot(token.slot, dimension - 1));
      } else if (token.type === "slot_pos_prefix" && token.dimension === dimension) {
        flushCurrent();
        current = { type: "open", implicit: false, attrs: token.attrs, tokens: [] };
      } else if (token.type === "boundary") {
        flushCurrent();
      } else if (current.type === "open") {
        current.tokens.push(token);
      } else if (token.type !== "text" || !/^[ \t\r\n]*$/.test(token.value)) {
        current = { type: "open", implicit: true, attrs: [], tokens: [token] };
      }
    }
    flushCurrent();

    return { type: "list", dimension, items };
  }

  /**
   * Resolves all named and positional slot tokens inside a lexical scope into
   * `{ attrs, named, body }` in two total, zero-error passes (hoisting + partitioning).
   * @param {ScopeToken[]} tokens
   * @param {Attr[]} [attrs]
   * @returns {Slot}
   */
  function resolveScope(tokens, attrs = []) {
    /** @type {Record<string, Slot[]>} */
    const named = {};
    /** @type {PositionalToken[]} */
    const defaultTokens = [];
    /** @type {ActiveNamedPrefix} */
    let activeNamed = { type: "none" };

    /**
     * @param {string} name
     * @param {Slot} slot
     * @returns {void}
     */
    function addNamed(name, slot) {
      if (Object.hasOwn(named, name)) {
        named[name].push(slot);
      } else {
        named[name] = [slot];
      }
    }

    /** @returns {void} */
    function flushNamed() {
      if (activeNamed.type === "none") return;
      addNamed(activeNamed.name, {
        attrs: activeNamed.attrs,
        named: {},
        body: { type: "leaf", children: mergeTokens(activeNamed.nodes) },
      });
      activeNamed = { type: "none" };
    }

    let maxDimension = 0;
    for (const token of tokens) {
      if (token.type === "slot_named_block") {
        flushNamed();
        defaultTokens.push({ type: "boundary" });
        addNamed(token.name, token.slot);
      } else if (token.type === "slot_named_prefix") {
        flushNamed();
        defaultTokens.push({ type: "boundary" });
        if (token.name !== "") {
          activeNamed = { type: "open", name: token.name, attrs: token.attrs, nodes: [] };
        }
      } else if (token.type === "slot_pos_prefix" || token.type === "slot_pos_block") {
        flushNamed();
        if (token.dimension > maxDimension) maxDimension = token.dimension;
        defaultTokens.push(token);
      } else if (activeNamed.type === "open") {
        activeNamed.nodes.push(token);
      } else {
        defaultTokens.push(token);
      }
    }
    flushNamed();

    return { attrs, named, body: partitionPositional(defaultTokens, maxDimension) };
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

// Entry rule. Root starts with bodyIndent "" and inSlotScope false, collecting
// leading and trailing blank lines and whitespace around Lines.
Document
  = leading:BLANK_LINE*
  nodes:Lines?
  trailing:BLANK_LINE*
  ws:_
  EOF
  {
    return asNodes([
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
    return mergeTokens([...first, ...rest.flat()]);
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
// consuming) EOL, EOF, or right after a line-ending node (block, literal_block,
// or slot block). Non-recursive via `lineEnded`; guaranteed non-empty so Peggy
// sees Line and IndentedBody always consume input.
LineContent
  = &{ lineEnded = false; return true; }
  @(
    &{ return !lineEnded; }
    item:Item
    &{ lineEnded = endsLine(item); return true; }
    { return item; }
  )+

// One atomic element allowed in either LineContent or BracketItem context.
// Slot blocks and regular blocks are tried before slot prefixes and inline tags
// so closed `:`-prefixed headers consume their following body cleanly.
Item
  = PositionalSlotBlock
  / NamedSlotBlock
  / Block
  / PositionalSlotPrefix
  / NamedSlotPrefix
  / Tag
  / LiteralBlock
  / InlineLiteral
  / text:LINE_TEXT { return textNode(text); }

// Scoped positional slot block (`[:+]`, `[:++th]`, `[<:+ align="center">]`, ...).
// Active only inside a slot-bearing scope; commits immediately on `[:+` and
// never falls back to Tag. Consumes an indented or same-line body resolved in
// its own isolated scope so nested slots never leak outward.
PositionalSlotBlock
  = &{ return inSlotScope; }
  open:TAG_OPEN
  ":"
  pluses:$"+"+
  &{
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    inParenAttrs = false;
    return true;
  }
  attrs:AttrList
  TAG_CLOSE?
  &{
    popMode();
    pushMode({ type: "normal", level: open.length - 1, inBracket: false });
    pushSlotScope(true);
    return true;
  }
  tokens:(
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
    / &{ popSlotScope(); popMode(); return false; }
  )
  &{ popSlotScope(); popMode(); return true; }
  {
    return { type: "slot_pos_block", dimension: pluses.length, slot: resolveScope(tokens, attrs) };
  }

// Scoped named slot block (`[:@caption]`, `[:@in "yamd"]`, `[<:@before>]`, ...).
// Active only inside a slot-bearing scope; requires a non-empty slot name,
// commits immediately, and resolves its indented or same-line body in its own
// isolated scope.
NamedSlotBlock
  = &{ return inSlotScope; }
  open:TAG_OPEN
  ":@"
  name:$[a-zA-Z0-9_-]+
  &{
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    inParenAttrs = false;
    return true;
  }
  attrs:AttrList
  TAG_CLOSE?
  &{
    popMode();
    pushMode({ type: "normal", level: open.length - 1, inBracket: false });
    pushSlotScope(true);
    return true;
  }
  tokens:(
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
    / &{ popSlotScope(); popMode(); return false; }
  )
  &{ popSlotScope(); popMode(); return true; }
  {
    return { type: "slot_named_block", name, slot: resolveScope(tokens, attrs) };
  }

// `:`-prefixed block header (`[:>]`, `[:> "warn"]`, `[:>quote]`, `[<:> >]`, `[:]`).
// Commits on `:` (except when starting `:::`, which opens a LiteralBlock inside
// an unnamed Tag) and never falls back to Tag. Supports multiline attributes
// while keeping `lineIndent` anchored to the header's opening line.
Block
  = open:TAG_OPEN
  ":" !"::"
  name:TAG_NAME
  &{
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    inParenAttrs = false;
    return true;
  }
  attrs:AttrList
  TAG_CLOSE?
  &{
    popMode();
    pushMode({ type: "normal", level: open.length - 1, inBracket: false });
    pushSlotScope(true);
    return true;
  }
  tokens:(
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
    / &{ popSlotScope(); popMode(); return false; }
  )
  &{ popSlotScope(); popMode(); return true; }
  {
    const slot = resolveScope(tokens, attrs);
    return { type: "block", name, attrs: slot.attrs, named: slot.named, body: slot.body };
  }

// Flat positional slot prefix (`[+]`, `[++th]`, `[+ align="center"]`, ...).
// Active only inside a slot-bearing scope; commits immediately on `[+` and
// drops an optional single space after the closer.
PositionalSlotPrefix
  = &{ return inSlotScope; }
  open:TAG_OPEN
  pluses:$"+"+
  &{
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    inParenAttrs = false;
    return true;
  }
  attrs:AttrList
  TAG_CLOSE?
  &{ popMode(); return true; }
  " "?
  {
    return { type: "slot_pos_prefix", dimension: pluses.length, attrs };
  }

// Flat 0D named slot prefix (`[@caption]`, `[@caption "right"]`, `[@]`, ...).
// Active only inside a slot-bearing scope; non-empty names commit immediately
// with optional attributes, while empty `[@]` exits an active named prefix back
// to the default slot. Unnamed tags with inline attrs (`[@"val" body]`,
// `[@(a=1) body]`) do not match here and fall through to Tag.
NamedSlotPrefix
  = &{ return inSlotScope; }
  open:TAG_OPEN
  "@"
  @(
    name:$[a-zA-Z0-9_-]+
    &{
      pushMode({ type: "normal", level: open.length - 1, inBracket: true });
      inParenAttrs = false;
      return true;
    }
    attrs:AttrList
    TAG_CLOSE?
    &{ popMode(); return true; }
    " "?
    {
      return { type: "slot_named_prefix", name, attrs };
    }
    / &{ pushMode({ type: "normal", level: open.length - 1, inBracket: true }); return true; }
    ATTR_WS*
    close:TAG_CLOSE?
    &{ popMode(); return true; }
    &{ return close != null; }
    " "?
    {
      return { type: "slot_named_prefix", name: "", attrs: [] };
    }
  )

// Inline bracket construct `[name attrs? sep? body]` (or `[<...>]`, ...); never
// fails or backtracks once opened. Only `@(...)` and `@"..."` immediately after
// TAG_NAME open inline attributes (`@'` and ``@` `` require parens). Resets
// `bodyIndent` and `lineIndent` to "" so line 1 behaves identically to wrapped
// BracketItem lines, restoring both on exit.
Tag
  = open:TAG_OPEN
  name:TAG_NAME
  &{
    pushBodyIndent("");
    pushLineIndent("");
    pushSlotScope(true);
    pushMode({ type: "normal", level: open.length - 1, inBracket: true });
    return true;
  }
  attrs:InlineAttrs?
  " "?
  items:BracketItem*
  TAG_CLOSE?
  &{
    popMode();
    popSlotScope();
    popLineIndent();
    popBodyIndent();
    return true;
  }
  {
    const slot = resolveScope(items, attrs ?? []);
    return { type: "tag", name, attrs: slot.attrs, named: slot.named, body: slot.body };
  }

// Inline attribute attachment immediately after TAG_NAME: either `@(...)` or
// double-quoted shorthand `@"..."`.
InlineAttrs
  = "@("
  &{ inParenAttrs = true; return true; }
  attrs:AttrList
  &{ inParenAttrs = false; return true; }
  ")"?
  { return attrs; }
  / "@" value:DoubleQuotedAttr
  { return [{ type: "value", value }]; }

// Zero or more attribute entries separated by optional whitespace (including
// newlines). Terminates cleanly at `)` (inside `@(...)`), TAG_CLOSE, TAG_OPEN,
// LiteralMarker (`:::`), or EOF.
AttrList
  = entries:(ATTR_WS* @AttrEntry)* ATTR_WS*
  { return entries; }

// One attribute entry: quoted string (unnamed value), `=value` (unnamed value),
// `key=value` (named KV; keys cannot be quoted), or bare flag.
AttrEntry
  = value:QuotedAttrValue
  { return { type: "value", value }; }
  / "=" value:AttrValue
  { return { type: "value", value }; }
  / key:BareAttrKey "=" value:AttrValue
  { return { type: "kv", key, value }; }
  / name:BareAttrFlag
  { return { type: "flag", name }; }

// Single-line double-quoted attribute string (stops at matching `"`, EOL, or EOF).
DoubleQuotedAttr
  = '"' value:$(!'"' !EOL .)* '"'?
  { return value; }

// Single-line single-quoted attribute string (stops at matching `'`, EOL, or EOF).
SingleQuotedAttr
  = "'" value:$(!"'" !EOL .)* "'"?
  { return value; }

// Quoted attribute value: single-line `"..."` / `'...'`, or yamd InlineLiteral `` `...` ``.
QuotedAttrValue
  = DoubleQuotedAttr
  / SingleQuotedAttr
  / lit:InlineLiteral { return lit.value; }

// Value part after `=`: quoted string, or unquoted run (may be empty, may
// contain `=`, stops before quotes, whitespace, or ATTR_END).
AttrValue
  = QuotedAttrValue
  / $UnquotedAttrValChar*

BareAttrKey
  = $UnquotedAttrKeyChar+

BareAttrFlag
  = $UnquotedAttrKeyChar+

UnquotedAttrKeyChar
  = !ATTR_WS !"=" !'"' !"'" !"`" !ATTR_END .

UnquotedAttrValChar
  = !ATTR_WS !'"' !"'" !"`" !ATTR_END .

ATTR_END
  = &{ return inParenAttrs; } ")"
  / TAG_CLOSE
  / TAG_OPEN
  / LiteralMarker

ATTR_WS
  = [ \t\r\n]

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
// Pauses `inSlotScope` to false so slot tokens never leak into `literal_block`.
LiteralBlock
  = &{ return mode.type === "normal"; }
  marker:LiteralMarker
  nodes:(
    EOL
    &{
      if (mode.type !== "normal") return false;
      pendingHeaderIndent = lineIndent;
      pushSlotScope(false);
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
    &{ popMode(); popSlotScope(); return true; }
    &{ return body.type === "body"; }
    { return asNodes(body.nodes); }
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
      return { type: "body", nodes: mergeTokens([...first, ...rest.flat()]) };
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
      return { type: "body", nodes: mergeTokens([textNode(leading), ...nodes]) };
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
// zero-length tag names implicitly without an optional wrapper. `+` is reserved
// for positional slots (`[+]`, `[++]`, `[:+]`, `[:++]`).
TAG_NAME
  = $(">"+ / "!"+ / "$"+ / "%"+ / "^"+ / "&"+ / "*"+ / "="+ / "~"+ / "?"+ / "/"+ / "#"+ / "_"+ / "-"+ / ";"+ / "\""+ / "'"+ / "\\"+)
  / $[a-zA-Z0-9]*

// Contiguous backtick run, matched atomically so InlineLiteral ignores wrong lengths.
TICKS
  = $"`"+

// Whitespace-only line outside guttered scopes, or `<gutter>` / `<gutter> <ws>`
// line inside a nested `[:>]` beneath a guttered block. Callers pass it through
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
