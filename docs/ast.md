# AST Specification

The parser produces an array of `AstNode` values (`Ast = AstNode[]`).

Every node contains **only** `type` and its render-relevant fields. No auxiliary parser metadata (such as `level`, `closedBy`, `tag`, `separator`, `mode`, `ticks`, or raw `slot_prefix` tokens) is permitted on AST nodes—all named and positional slots are resolved directly by the parser into `{ named, body }`.

## Node Types

| Type | Shape | Description |
|---|---|---|
| `text` | `{ type: "text", value: string }` | Plain source text (adjacent `text` nodes are merged by the parser). Preserves exact newlines and whitespace. |
| `inline_literal` | `{ type: "inline_literal", value: string }` | Backtick-delimited literal text (after optional single-space trim). |
| `tag` | `{ type: "tag", name: string, named: Record<string, Slot[]>, body: SlotBody }` | Inline bracket construct `[name ...]` (including fallback `@`-prefixed non-empty/unclosed headers with `@` stripped). |
| `block` | `{ type: "block", name: string, named: Record<string, Slot[]>, body: SlotBody }` | Closed empty `@`-prefixed block `[@name]` with indented or same-line body resolved into `{ named, body }`. |
| `literal_block` | `{ type: "literal_block", children: AstNode[] }` | Indented or guttered `:::` / `:::<` / `:::|` / `:::|<` block. |

## Slot Types

```ts
type SlotBody =
  | { type: "leaf"; children: AstNode[] }
  | { type: "list"; dimension: number; items: Slot[] };

type Slot = {
  named: Record<string, Slot[]>;
  body: SlotBody;
};
```

- A 0D element with no named slots (e.g. `[**bold]`) has `named: {}` and `body: { type: "leaf", children: [...] }`.
- A $d$-dimensional element (e.g. `[@ul]` with `[+]` or `[@table]` with `[++]` / `[+]`) has `body: { type: "list", dimension: d, items: Slot[] }`, recursively descending to `leaf` at depth 0.
- `named` maps each hoisted named slot (`[:name]` / `[@:name]`) to an ordered `Slot[]` so the parser stays 100% total with zero parse errors.

## Runtime Validation

The parser's output is never assumed by downstream consumers. The canonical schema lives in [packages/parser/ast.ts](../packages/parser/ast.ts) using Zod v4 `z.strictObject` + `z.discriminatedUnion("type", ...)`:

- Unknown or auxiliary keys on any node or slot fail validation.
- Both the parser test suite ([packages/parser/grammar.test.ts](../packages/parser/grammar.test.ts)) and the web playground ([apps/web/src/App.svelte](../apps/web/src/App.svelte)) validate `parse(input): unknown` through `AstSchema`.
