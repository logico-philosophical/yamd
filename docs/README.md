# yamd Specification (Draft)

This directory tracks the current design and implemented specification of **yamd** — a minimal, human-friendly, zero-escape-sequence plain-text markup language.

> Written in Markdown for now; intended to be rewritten in yamd once the spec stabilizes.

## Documents

- [guide.md](./guide.md) — User guide for writing yamd and defining custom tags.
- [api.md](./api.md) — Complete public API reference and SemVer stability contract.
- [syntax.md](./syntax.md) — Lexical rules, tags, blocks, indentation, literal blocks, and inline literals.
- [ast.md](./ast.md) — The 5-node render-only AST contract and Zod validation schema.
- [evaluation.md](./evaluation.md) — Evaluator semantics, `ElementDef` contract, auto-paragraphs, error handling, standard tags, and open design items.
