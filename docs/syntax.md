# Syntax Specification

## Core Principles

1. **Zero backslash escaping:** `\` never escapes `[`, `]`, `` ` ``, `:`, or itself. Everywhere outside a tag-name position (immediately after `[` or `[@`), `\` is literal plain text.
2. **No syntax errors on malformed markup:** Unclosed tags, unclosed inline literals, unmatched `]`, and malformed headers never backtrack with errors; they degrade cleanly to plain text or close at `EOF`.
3. **Indentation is strict and prefix-based:** Spaces and tabs are strictly incompatible (`startsWith` exact prefix matching).
4. **`EOL` is a separator, never trailing:** Line terminators (`\r\n`, `\n`, `\r`) separate lines within a block and remain unconsumed after a block's last line for the enclosing scope.

## Delimiters & Nesting Levels

### Opening & Closing Brackets
- An active opener `TAG_OPEN` is `[` followed by zero or more `<` characters (`[`, `[<`, `[<<`, …).
  - Its **level** is the count of `<` characters (`open.length - 1`).
  - It is active in any non-`raw` mode whenever `level >= mode.level`.
- A matching closer `TAG_CLOSE` is `>` repeated `mode.level` times followed by `]` (`]`, `>]`, `>>]`, …).
  - Active only in `normal` mode when `inBracket === true`.
  - Checked in O(1) via prefix inspection so long `>` runs never cause quadratic backtracking.

### Tag Names & Separators
Right after `TAG_OPEN` (and optional `@`):
- `TAG_NAME` is either:
  1. One or more repetitions of a single whitelisted symbol character:
     `>`, `!`, `$`, `%`, `^`, `&`, `*`, `=`, `~`, `?`, `/`, `#`, `_`, `-`, `;`, `"`, `'`, `\`
  2. Or zero or more ASCII alphanumerics (`[a-zA-Z0-9]*`).
  (`+` is reserved for positional slots `[+]` / `[++]` / `[@+]` / `[@++]`, and `:` is reserved for named slots `[:name]` / `[@:name]`.)
- Zero-length tag names are valid (e.g., `[]`, `[ hello]`, `[.hello]`, `[@]`).
- Mixed symbols do not combine into one name: `[!*hi]` parses as name `"!"` with body `"*hi"`.
- After `TAG_NAME`, an optional single-character separator (`"."` or `" "`) is consumed. Extra dots or spaces stay in the body (`[foo..bar]` → body `".bar"`, `[foo  bar]` → body `" bar"`).

## Blocks (`[@...]`) vs. Tags (`[...]`)

### `Block`
A `Block` starts with a closed, empty `@`-prefixed header (`[@>]`, `[<@>.>]`, `[@]`, `[@;;]`, `[@foo]`).
- After closing the header, the block enters `normal` mode at the header's `level` with `inBracket: false`.
- **Indented form:** If only horizontal whitespace (`[ \t]*`) precedes `EOL` / `EOF`:
  - Attempts `IndentedBody` after `EOL` using the header line's `lineIndent`.
  - If no valid body line follows, the block is empty (`children: []`) and leaves the header `EOL` unconsumed.
- **Same-line form:** Otherwise consumes an optional single `" "` separator followed by `LineContent` (the rest of the current logical line).
  - `hello [@**] hi` → `text("hello ")`, `block("**", [text("hi")])`.
  - `[@;;;] :::\n  x = 1` → `block(";;;", [literal_block([text("x = 1")])])` (no stray leading space).
  - `[@>]   hi` → drops one separator space and keeps `"  hi"`.
- If an `@`-prefixed header does not close immediately (e.g. `[@>hello]`, `[@>  ]`, `[<@>]`), it falls back to `Tag`, which strips `@` and parses as an inline `tag`.

### `Tag`
An inline bracket construct `[name sep body]` (or `[<...>]`, …) that never fails once opened.
- Resets both `bodyIndent` and `lineIndent` to `""` on entry and restores both on exit, so line 1 inside a `Tag` behaves identically to wrapped lines inside `BracketItem`.
- Inside `BracketItem`, each `EOL` + leading horizontal whitespace `ws` updates `lineIndent = ws` in place (restored on tag exit) and does **not** strip outer gutters.
- Unclosed tags run cleanly to `EOF`.

## Indentation (`IndentedBody`)

Used by indented `Block` headers and non-guttered `LiteralBlock` headers:
- Collects zero or more leading `BLANK_LINE`s.
- Anchors `bodyIndent` to the first non-blank line whose full indent (`prefix + ws`) **strictly extends** `pendingHeaderIndent` (`fullIndent.startsWith(pendingHeaderIndent) && fullIndent.length > pendingHeaderIndent.length`).
- If no qualifying line exists, backtracks over leading blanks and returns empty, leaving the header `EOL` unconsumed.
- Subsequent lines continue while they start with `bodyIndent`. Blank lines inside the body strip `bodyIndent` if compatible, drop shorter/incompatible prefixes before `EOL`, and preserve extra whitespace beyond `bodyIndent`.
- Blank runs leading into a dedented or tab/space-incompatible line remain unconsumed for the enclosing scope.

## Literal Blocks (`:::`, `:::<`, `:::|`, `:::|<`, …)

Active only in `normal` mode. A `LiteralMarker` is `:::`, optional `|` (guttered), zero or more `<`, optional horizontal whitespace, followed by `&(EOL / EOF)`.

### Modes
- **Bare `:::` / `:::|` (0 `<`):** Enters `raw` mode — all markup (`[`, `` ` ``, `:::`) is disabled until dedent.
- **Escaped `:::<` / `:::|<` (1+ `<`):** Enters `literal` mode with `level = Math.max(mode.level, marker.level)`.
  - Only `TAG_OPEN` at or above `level` is active; backticks and standalone `:::` are disabled.
  - Opening a `[<...>]` tag or `[<@>.>]` block inside `literal` mode re-enters `normal` mode at that opener's level.

### Guttered Bodies (`:::|` / `:::|<`)
- First line must match `bodyIndent`, optional horizontal whitespace `ws` such that `(prefix + ws).startsWith(pendingHeaderIndent)` (`>=`, not strictly `>`), followed by `"| "` or bare `"|"` at `EOL`/`EOF`.
- Anchors `bodyIndent` to `beforePipe + "| "`.
- Subsequent lines require either `bodyIndent` (`<prefix>| `) or bare `<prefix>|` right before `EOL`/`EOF`.
- Inside nested `[@>]` blocks beneath a guttered block, `BLANK_LINE` recognizes guttered blanks (`<gutter>` / `<gutter> <ws>`).
- Inside `:::|<`, wrapped inline tags (`  | [<**line1\nline2>]`) do **not** strip gutters on continuation lines.
- Because `Tag` resets `bodyIndent` and `lineIndent` to `""`, a `:::` block opened inside a `Tag` inside `:::<` or `:::|<` anchors relative to column 0 (any indent `> ""` nests; column-0 lines do not).

## Named & Positional Slots (`[:name]`, `[@:name]`, `[+]`, `[@+]`)

Active inside any `Tag`, `Block`, `NamedSlotBlock`, or `PositionalSlotBlock` (paused at `Document` root and directly inside `LiteralBlock` so internal slot tokens never leak into the AST). All four forms reuse `TAG_OPEN` / `TAG_CLOSE`, so level escalation (`[<+>]`, `[<@:before>]`) works automatically.

### Forms
- **Named slot prefix (`[:name]`, `[:]`):** 0D leaf prefix consuming content up to the next slot marker of any kind (prefix or block, named or positional) or end of scope. Drops an optional single space after `]`. Empty `[:]` exits an active named prefix back to the default slot.
- **Named slot block (`[@:name]`):** Scoped block (requiring non-empty `[a-zA-Z0-9_-]+` name) consuming an indented or same-line body resolved in its own isolated scope (enabling multi-dimensional named slots such as `[@:before]` / `[@:after]`).
- **Positional slot prefix (`[+]`, `[++]`, …):** Flat prefix at dimension $d = \text{count}(\text{"+"})$ ($d \ge 1$). Drops an optional single space after `]`. Trailing markers always create an empty slot entry.
- **Positional slot block (`[@+]`, `[@++]`, …):** Scoped block at dimension $d = \text{count}(\text{"+"})$ consuming an indented or same-line body resolved in its own isolated scope (enabling named sub-slots inside list records).

### Resolution (Total, Zero Parse Errors)
Each scope resolves in two passes directly inside the parser:
1. **Named slot hoisting:** Every `[:name]` and `[@:name]` is hoisted into `named[name]` (`Slot[]`, preserving order and duplicates losslessly) from anywhere in the scope (top, bottom, or middle), inserting a boundary so positional prefixes before a named slot never glue onto content after it.
2. **Top-down positional partitioning ($d = D_{\max} \to 1$):** `[+]` prefixes and `[@+]` blocks mix freely at the same dimension. Leading whitespace before the first marker is dropped; any non-whitespace content before the first marker or after a closed block starts an implicit item. Lower-dimensional block entries are promoted to uniform depth $d - 1$.

## Inline Literals (`` `...` ``)

Active only in `normal` mode.
- Opens with a contiguous run of `N` backticks (`` ` ``, ```` `` ````, ```` ``` ````, …).
- Consumes everything verbatim (including newlines, brackets, backslashes, and backtick runs of any length `!== N`) until an exact-length run of `N` backticks or `EOF`.
- **Single-space trimming:** When closed (not `EOF`), `value.length >= 3`, both first and last characters are ASCII `" "`, and `value` contains at least one non-space character, one space is trimmed from each end (e.g., ```` `` ` `` ```` → `` ` ``, `` ` hello ` `` → `hello`, while `` ` ` `` → `" "` and `` `   ` `` → `"   "`).
