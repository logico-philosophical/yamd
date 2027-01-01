# Public API Reference & SemVer Contract

This document defines the **entire public API** of the `yamd` package (`packages/yamd`). Semantic Versioning (SemVer) guarantees apply **only** to the entry points, symbols, types, and CSS hooks documented here.

## Runtime & Module Format

- **Module format:** Pure ESM (`"type": "module"`).
- **Portability ("runs anywhere"):** Zero `node:*` imports, zero DOM globals, and zero runtime `peggy` compiler dependency. The parser is pre-compiled at build time and runs identically in **Node.js (≥ 20.19.0)**, **browsers**, **Deno**, **Bun**, **Cloudflare Workers**, and other WinterCG / ES2023 JavaScript runtimes.
- **Runtime dependencies:** `zod` (`^4.6.7`).
- **Optional peer dependencies (only for `yamd/codemirror`):** `@codemirror/language` (`^6.0.0`), `@codemirror/state` (`^6.0.0`), `@lezer/highlight` (`^1.0.0`).

## Entry Points

| Import specifier | Purpose |
|---|---|
| `yamd` | Core parser, Zod AST schemas, zero-built-in renderer, standard tag registrars, and URL normalizer. |
| `yamd/codemirror` | CodeMirror 6 language & syntax highlighting extension (`yamdHighlighting`). |
| `yamd/styles.css` | Optional `.yamd`-scoped starter stylesheet and `--yamd-*` theming custom properties. |

No other subpath imports are supported.

## 1. Main Entry (`yamd`)

### Parser & AST Validation

#### `parse(input: string): Ast`
Parses yamd source text into a validated AST (`AstNode[]`). Never throws on unclosed tags or backticks; validates output against `AstSchema` before returning.

#### Zod Schemas
- `TextNodeSchema`
- `InlineLiteralNodeSchema`
- `LeafSlotBodySchema`
- `ListSlotBodySchema`
- `SlotBodySchema`
- `SlotSchema`
- `TagNodeSchema`
- `BlockNodeSchema`
- `LiteralBlockNodeSchema`
- `AstNodeSchema` — `z.discriminatedUnion("type", [...])` over the 5 strict node schemas above
- `AstSchema` — `z.array(AstNodeSchema)`

#### AST Types
```ts
type TextNode = { type: "text"; value: string };
type InlineLiteralNode = { type: "inline_literal"; value: string };
type LeafSlotBody = { type: "leaf"; children: AstNode[] };
type ListSlotBody = { type: "list"; dimension: number; items: Slot[] };
type SlotBody = LeafSlotBody | ListSlotBody;
type Slot = { named: Record<string, Slot[]>; body: SlotBody };
type TagNode = { type: "tag"; name: string; named: Record<string, Slot[]>; body: SlotBody };
type BlockNode = { type: "block"; name: string; named: Record<string, Slot[]>; body: SlotBody };
type LiteralBlockNode = { type: "literal_block"; children: AstNode[] };
type AstNode = TextNode | InlineLiteralNode | TagNode | BlockNode | LiteralBlockNode;
type Ast = AstNode[];
```

### Renderer Engine

The renderer starts with **zero built-in elements**. Every tag—including `"p"` for automatic paragraphs—must be registered through `renderer.define(...)`.

#### `createRenderer(options?: RendererOptions): Renderer`
Creates a new renderer instance with a private tag registry.

```ts
type Accepts = "plain" | "inline" | "blocks";
type Emits = "plain" | "inline" | "block";
type SlotCardinality = "optional" | "required" | "many";

type SlotSpec = {
  accepts: Accepts;
  dimension?: number;
  cardinality?: SlotCardinality;
};

type EvaluatedSlotBody =
  | { readonly type: "leaf"; readonly value: string }
  | { readonly type: "list"; readonly dimension: number; readonly items: readonly EvaluatedSlot[] };

type EvaluatedSlot = {
  readonly named: Readonly<Record<string, readonly EvaluatedSlot[]>>;
  readonly body: EvaluatedSlotBody;
};

type EvaluatedNamedSlots = Partial<Readonly<Record<string, readonly EvaluatedSlot[]>>>;

type ElementRenderOk = {
  readonly type: "ok";
  readonly value: string;
};

type ElementRenderError = {
  readonly type: "error";
  readonly message: string;
};

type ElementRenderResult = ElementRenderOk | ElementRenderError;

type LeafElementDef = {
  type: "leaf";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (content: string, slots: EvaluatedNamedSlots) => ElementRenderResult;
};

type ListElementDef = {
  type: "list";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: { items: readonly string[]; slots: EvaluatedNamedSlots }) => ElementRenderResult;
};

type GridElementDef = {
  type: "grid";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: {
    rows: readonly (readonly string[])[];
    slots: EvaluatedNamedSlots;
  }) => ElementRenderResult;
};

type StructuredElementDef = {
  type: "structured";
  accepts: Accepts;
  dimension: number;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: {
    body: EvaluatedSlotBody;
    slots: EvaluatedNamedSlots;
  }) => ElementRenderResult;
};

type ElementDef = LeafElementDef | ListElementDef | GridElementDef | StructuredElementDef;

type RenderError =
  | {
      type: "unknown_element";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "incompatible_content";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
      emits: Emits;
    }
  | {
      type: "unknown_slot";
      name: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "missing_slot";
      name: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "too_many_slots";
      name: string;
      slotName: string;
      count: number;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "invalid_dimension";
      name: string;
      slotName: string;
      expected: number;
      actual: number;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "element_error";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
      message: string;
    }
  | {
      type: "missing_paragraph_def";
    };

type RendererOptions = {
  onError?: (error: RenderError) => string;
};

type RenderResult = {
  html: string;
  errors: RenderError[];
};

type Renderer = {
  define: (name: string | readonly string[], def: ElementDef) => Renderer;
  has: (name: string) => boolean;
  render: (nodes: readonly AstNode[]) => RenderResult;
};
```

#### `renderOk(value: string): ElementRenderOk`
Constructs a successful `ElementRenderResult` (`{ type: "ok", value }`).

#### `renderError(message: string): ElementRenderError`
Constructs a non-fatal tag-level error result (`{ type: "error", message }`). The renderer records an `element_error` entry in `result.errors` and emits the `onError` placeholder.

#### `defaultOnError(error: RenderError): string`
Default error placeholder formatter: returns plain text (`[error: ...]`) when `parentAccepts === "plain"` and `<span class="yamd-error">...</span>` otherwise.

#### `escapeHtml(text: string): string`
Escapes `&`, `<`, `>`, `"`, and `'` for safe HTML text and attribute interpolation.

### Standard Tag Suite & Dependency-Injected Adapters

#### `registerDefaultTags(renderer: Renderer, options?: DefaultTagOptions): Renderer`
Registers the zero-dependency standard tag suite via `renderer.define(...)` and returns `renderer`. If `options.math` or `options.highlight` is provided, also registers the corresponding adapter tags.

```ts
type MathAdapter = {
  render: (tex: string, options: { displayMode: boolean }) => string;
};

type HighlightAdapter = {
  highlight: (code: string, options?: { language?: string }) => string;
};

type DefaultTagOptions = {
  math?: MathAdapter;
  highlight?: HighlightAdapter;
};
```

Core registered tags (all symbol tags share an `ElementDef` with their alphanumeric counterpart):
- `p`, `>` / `quote`, `*` / `i`, `**` / `b`, `***` / `bi`, `u`, `s`, `sup`, `sub`
- `=`–`======` / `h1`–`h6`
- `;` / `code`, `;;` / `pre`
- `"` / `q`, `'` / `sq`, `\` / `br`, `hr`
- `&` / `entity`, `~` / `link`, `img`
- `ul`, `ol`, `table` (with optional inline `caption` slot)

User-reserved symbols (`#`, `!`, `?`) are intentionally left unassigned.

#### `registerMathTags(renderer: Renderer, adapter: MathAdapter): Renderer`
Registers `$` / `math` (`displayMode: false`, inline) and `$$` / `dmath` (`displayMode: true`, block) using the supplied `MathAdapter`. Any thrown adapter error is caught and converted to a non-fatal `element_error`.

#### `registerHighlightTags(renderer: Renderer, adapter: HighlightAdapter): Renderer`
Registers `;;;` / `hl` (plain-accepting block) using the supplied `HighlightAdapter`. Any thrown adapter error is caught and converted to a non-fatal `element_error`.

#### `normalizeUrl(raw: string, target: UrlTarget): NormalizedUrlResult`
OWASP-aligned URL validator used by `[~]` / `[link]` and `[img]`.

```ts
type UrlTarget = "link" | "image";

type NormalizedUrlResult =
  | { readonly type: "ok"; readonly url: string; readonly isExternal: boolean }
  | { readonly type: "error"; readonly error: string };
```

Allows `http:`, `https:`, safe relative paths (`/`, `./`, `../`), bare domains (upgraded to `https://`), plus `#fragment` and `mailto:` for `"link"` only. Rejects `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative `//`, backslashes, whitespace, control characters, and embedded credentials.

## 2. CodeMirror 6 Extension (`yamd/codemirror`)

Requires optional peer dependencies `@codemirror/language`, `@codemirror/state`, and `@lezer/highlight`.

#### `yamdHighlighting: Extension`
CodeMirror 6 `Extension` providing stateful yamd stream lexing (bracket level escalation, raw `:::` / `:::<` blocks, guttered `:::|` / `:::|<` blocks, inline backtick literals, and tag names) paired with a highlight style using CSS custom properties (`--hl-bracket`, `--hl-tag`, `--hl-attr`, `--hl-string`, `--hl-atom`).

## 3. Starter Stylesheet (`yamd/styles.css`)

Optional stylesheet scoped strictly under `.yamd` so it never leaks into surrounding app styles.

### Public CSS Hooks
- Container scope class: `.yamd`
- Error placeholder class: `.yamd-error`
- Theme custom properties (overridable on `.yamd`):
  - `--yamd-border`
  - `--yamd-surface-subtle`
  - `--yamd-accent`
  - `--yamd-error-bg`
  - `--yamd-error-text`
  - `--yamd-error-border`
  - `--yamd-mono`

## SemVer Stability Policy

Following [Semantic Versioning 2.0.0](https://semver.org/):
- While on **`0.x.y`**, breaking changes bump the **minor** version (`0.x.0`) and non-breaking changes/fixes bump the **patch** version (`0.x.y`).
- Starting at **`1.0.0`**, breaking changes bump the **major** version, backwards-compatible additions bump the **minor** version, and bug fixes bump the **patch** version.

### Considered Breaking
- Removing or renaming any documented export, subpath, or type.
- Narrowing accepted argument types or widening return types incompatibly.
- Changing AST node shapes, discriminant keys (`type`), or `RenderError["type"]` variants.
- Changing markup parsing or evaluation semantics for previously valid documents (except fixing documented spec bugs).
- Removing or renaming `.yamd`, `.yamd-error`, or documented `--yamd-*` custom properties.

### Considered Non-Breaking
- Adding new optional options, subpath exports, or helper functions.
- Adding new standard tags in `registerDefaultTags` (without claiming user-reserved symbols `#`, `!`, `?`).
- Refining human-readable wording inside `defaultOnError(...)` or `element_error.message` (match on `error.type`, not message strings).
- Visual polish to `yamd/styles.css` that preserves `.yamd` scoping and `--yamd-*` hooks.

### Explicitly Non-Public (Not Covered by SemVer)
- Internal monorepo packages (`@yamd/parser`, `@yamd/renderer`, `@yamd/tags`, `@yamd/utils`) and their file layouts.
- Raw Peggy grammar rule names and internal parser state variables.
- Any file path not exposed in `packages/yamd/package.json`'s `exports` field.
