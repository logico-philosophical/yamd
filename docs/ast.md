# AST Specification

The parser produces an array of `AstNode` values (`Ast = AstNode[]`).

Every node contains **only** `type` and its render-relevant fields. No auxiliary parser metadata (such as `level`, `closedBy`, `tag`, `separator`, `mode`, or `ticks`) is permitted on AST nodes.

## Node Types

| Type | Shape | Description |
|---|---|---|
| `text` | `{ type: "text", value: string }` | Plain source text (adjacent `text` nodes are merged by the parser). Preserves exact newlines and whitespace. |
| `inline_literal` | `{ type: "inline_literal", value: string }` | Backtick-delimited literal text (after optional single-space trim). |
| `tag` | `{ type: "tag", name: string, children: AstNode[] }` | Inline bracket construct `[name ...]` (including fallback `@`-prefixed non-empty/unclosed headers with `@` stripped). |
| `block` | `{ type: "block", name: string, children: AstNode[] }` | Closed empty `@`-prefixed block `[@name]` with indented or same-line children. |
| `literal_block` | `{ type: "literal_block", children: AstNode[] }` | Indented or guttered `:::` / `:::<` / `:::|` / `:::|<` block. |

## Runtime Validation

The parser's output is never assumed by downstream consumers. The canonical schema lives in [packages/parser/ast.ts](../packages/parser/ast.ts) using Zod v4 `z.strictObject` + `z.discriminatedUnion("type", ...)`:

- Unknown or auxiliary keys on any node fail validation.
- Both the parser test suite ([packages/parser/grammar.test.ts](../packages/parser/grammar.test.ts)) and the web playground ([apps/web/src/App.svelte](../apps/web/src/App.svelte)) validate `parse(input): unknown` through `AstSchema`.
