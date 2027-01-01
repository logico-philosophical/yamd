# Evaluation & HTML Rendering Specification

The pure evaluator/renderer engine lives in [packages/renderer/render.ts](../packages/renderer/render.ts), and the standard tag suite lives separately in [packages/tags/index.ts](../packages/tags/index.ts).

## Core Design Rules

### 1. Zero Built-in Elements & Public Registration API
The renderer starts empty (`createRenderer()`) with a private internal tag registry. Every element—standard and custom alike—is added **exclusively** through the renderer's public `.define(name | names, def)` API:

```ts
type Renderer = {
  define: (name: string | readonly string[], def: ElementDef) => Renderer;
  has: (name: string) => boolean;
  render: (nodes: readonly AstNode[]) => RenderResult;
};
```

Even automatic paragraphs use the registered `"p"` tag (never a hardcoded `<p>`). The registry uses a private `Map<string, ElementDef>` and snapshots definitions on `define(...)`, avoiding prototype collisions and post-registration mutation.

### 2. Syntax Decoupled from Semantics
`tag` (`[...]`) and `block` (`[@...]`) evaluate identically via the registered `ElementDef` for `node.name`. Both `[>hey]` and `[@>] hey`, `[**hi]` and `[@**] hi` produce the same output.

### 3. Element Contract & Content Compatibility
```ts
type Emits = "plain" | "inline" | "block";
type Accepts = "plain" | "inline" | "blocks";
type SlotCardinality = "optional" | "required" | "many";

type SlotSpec = {
  accepts: Accepts;
  dimension?: number;
  cardinality?: SlotCardinality;
};

type ElementRenderResult =
  | { readonly type: "ok"; readonly value: string }
  | { readonly type: "error"; readonly message: string };

type ElementDef =
  | {
      type: "leaf";
      accepts: Accepts;
      emits: Emits;
      slots?: Readonly<Record<string, SlotSpec>>;
      render: (content: string, slots: EvaluatedNamedSlots) => ElementRenderResult;
    }
  | {
      type: "list";
      accepts: Accepts;
      emits: Emits;
      slots?: Readonly<Record<string, SlotSpec>>;
      render: (input: { items: readonly string[]; slots: EvaluatedNamedSlots }) => ElementRenderResult;
    }
  | {
      type: "grid";
      accepts: Accepts;
      emits: Emits;
      slots?: Readonly<Record<string, SlotSpec>>;
      render: (input: { rows: readonly (readonly string[])[]; slots: EvaluatedNamedSlots }) => ElementRenderResult;
    }
  | {
      type: "structured";
      accepts: Accepts;
      dimension: number;
      emits: Emits;
      slots?: Readonly<Record<string, SlotSpec>>;
      render: (input: { body: EvaluatedSlotBody; slots: EvaluatedNamedSlots }) => ElementRenderResult;
    };
```

Document root evaluates with `accepts: "blocks"`.

| Parent `accepts` | Accepts `"plain"` | Accepts `"inline"` | Accepts `"block"` |
|---|---|---|---|
| `"plain"` | Yes | No | No |
| `"inline"` | Yes | Yes | No |
| `"blocks"` | Yes | Yes | Yes |

- `"plain"` strings stay **unescaped** until converted into HTML inside `"inline"` or `"blocks"`. Elements with `accepts: "plain"` receive raw unescaped text (so `[;;; ["a < b]]` receives `"“a < b”"` and escapes HTML once).

### 4. Pure-Syntax Literals (No `defs` Entries)
- `inline_literal` (backticks) **never** renders `<code>`. It always emits `"plain"` with `node.value` verbatim.
- `literal_block` (`:::` / `:::|` / `:::<` / `:::|<`) **never** renders `<pre><code>` and is not a `"block"` element. It is transparent:
  - Forwards its parent's `accepts` mode to its children.
  - Turns its direct `text` children into `"plain"` (not `"source_text"`).
  - Splices its evaluated children straight into the parent.
- When an inline `tag` ends with `[..., literal_block, text]` where the trailing `text` matches a single closing dedent line (`/^(?:\r\n|\n|\r)[ \t]*$/`), that trailing dedent line is stripped so `[** :::\n  foo[bar]\n]` renders `<p><b>foo[bar]</b></p>` without a stray newline.

### 5. Auto-Paragraphs (Only in `"blocks"` Containers)
- Raw AST `text` nodes stay tagged internally as `"source_text"`, separate from evaluated `"plain"` values.
- Only `"source_text"` splits on blank-line runs:
  `/(?:\r\n|\n|\r)(?:[ \t]*(?:\r\n|\n|\r))+/`
- Blank lines inside `"plain"` (from `inline_literal`, `literal_block`, or `emits: "plain"` elements like `["a\n\nb]`) never trigger paragraph splits.
- Single newlines stay literal `\n` (never `<br>`).
- Any child with `emits: "block"` flushes the current paragraph run before itself and starts a fresh run after itself.
- Leading/trailing whitespace is trimmed on raw `"source_text"` at the outer edges of each flushed paragraph run; `"plain"` content is never mutated.
- Empty runs (or runs containing only whitespace-only `"source_text"`) are dropped. Remaining runs are wrapped via `defs.p.render(...)`.

### 6. Non-Fatal, Loud Error Handling
Unknown elements, `accepts`/`emits` mismatches, slot errors (`unknown_slot`, `missing_slot`, `too_many_slots`, `invalid_dimension`), tag-level validation failures (`renderError(message)`), and missing `p` definitions never throw, abort rendering, auto-split tags, or silently unwrap:
- Each error is recorded in `result.errors` (discriminated on `type`: `"unknown_element"`, `"incompatible_content"`, `"unknown_slot"`, `"missing_slot"`, `"too_many_slots"`, `"invalid_dimension"`, `"element_error"`, `"missing_paragraph_def"`).
- A placeholder is emitted via `options.onError(error)` (defaulting to `defaultOnError`, which emits plain text when `parentAccepts === "plain"` and `<span class="yamd-error">…</span>` in HTML contexts).

## Standard Tag Suite (`@yamd/tags`)

`registerDefaultTags(renderer, options?)` registers all standard zero-dependency tags exclusively through `renderer.define(...)`. Every symbol tag has an alphanumeric counterpart sharing the exact same `ElementDef`. Symbols such as `#`, `!`, and `?` are intentionally left unassigned for user-defined elements.

Math (`$`/`$$`) and syntax-highlighted code (`;;;`) have **no built-in default implementation**—callers inject their preferred library via the library-agnostic `MathAdapter` and `HighlightAdapter` types (passed in `options` or via `registerMathTags` / `registerHighlightTags`).

| Symbol | Word Alias | `accepts` | `emits` | Output |
|---|---|---|---|---|
| — | `p` | `"inline"` | `"block"` | `<p>…</p>` |
| `>` | `quote` | `"blocks"` | `"block"` | `<blockquote>…</blockquote>` |
| `*` | `i` | `"inline"` | `"inline"` | `<i>…</i>` |
| `**` | `b` | `"inline"` | `"inline"` | `<b>…</b>` |
| `***` | `bi` | `"inline"` | `"inline"` | `<b><i>…</i></b>` |
| — | `u` | `"inline"` | `"inline"` | `<u>…</u>` |
| — | `s` | `"inline"` | `"inline"` | `<s>…</s>` |
| — | `sup` | `"inline"` | `"inline"` | `<sup>…</sup>` |
| — | `sub` | `"inline"` | `"inline"` | `<sub>…</sub>` |
| `=` … `======` | `h1` … `h6` | `"inline"` | `"block"` | `<h1>…</h1>` … `<h6>…</h6>` |
| `;` | `code` | `"inline"` | `"inline"` | `<code>…</code>` |
| `;;` | `pre` | `"inline"` | `"block"` | `<pre><code>…</code></pre>` |
| `"` | `q` | `"plain"` | `"plain"` | `“…”` |
| `'` | `sq` | `"plain"` | `"plain"` | `‘…’` |
| `\` | `br` | `"plain"` | `"inline"` | `<br>` |
| — | `hr` | `"plain"` | `"block"` | `<hr>` |
| `&` | `entity` | `"plain"` | `"inline"` | `&…;` (strictly validated named/numeric entity) |
| `~` | `link` | `"plain"` | `"inline"` | `<a href="…">…</a>` (OWASP-validated URL; `rel="noopener noreferrer"` on external URLs) |
| — | `img` | `"plain"` | `"block"` | `<img src="…" alt="">` (OWASP-validated HTTP(S) or relative URL) |
| — | `ul` | `"blocks"` (1D `list`) | `"block"` | `<ul><li>…</li></ul>` |
| — | `ol` | `"blocks"` (1D `list`) | `"block"` | `<ol><li>…</li></ol>` |
| — | `table` | `"blocks"` (2D `grid`, optional inline `caption` slot) | `"block"` | `<table><caption>…</caption><tbody><tr><td>…</td></tr></tbody></table>` |
| `;;;` *(opt-in)* | `hl` | `"plain"` | `"block"` | `<pre class="hl"><code>${adapter.highlight(s)}</code></pre>` |
| `$` *(opt-in)* | `math` | `"plain"` | `"inline"` | `adapter.render(s, { displayMode: false })` |
| `$$` *(opt-in)* | `dmath` | `"plain"` | `"block"` | `adapter.render(s, { displayMode: true })` |

`@yamd/tags/styles.css` ships an optional `.yamd`-scoped starter stylesheet (`packages/tags/yamd.default.css`).

## Open / Planned Spec Decisions (TODO)

These items are still under discussion and not yet implemented:

- **Header attributes & semantic tables:** Design attribute syntax on closed headers (`th`, `align=center`, `lang=ts`, `[:href]` links, `[:alt]` images) and semantic tables (`[@datatable]` supporting desktop table, transpose, and mobile card/list views).
- **Comments:** Decide between `[// ...]` tag (e.g. with a `"void"` emit kind) vs. dedicated raw comment syntax in the grammar.
