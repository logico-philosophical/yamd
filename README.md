<h1 align="center">yamd</h1>
<p align="center">yet another markdown alternative</p>
<p align="center">
  <a href="https://logico-philosophical.github.io/yamd/">demo</a> ·
  <a href="./docs/guide.md">guide</a> ·
  <a href="./docs/README.md">spec</a> ·
  <a href="./CONTRIBUTING.md">contributing</a> ·
  <a href="./LICENSE">MIT license</a>
</p>

One problem with Markdown is that it has all kinds of delimiters that conflict with each other, making it difficult to reliably apply complex formatting—so you fight backslash escapes and eventually just give up and embed raw HTML. To avoid this, **yamd** is built around just two ideas—uniform brackets and zero-escape literals:

* **Brackets (`[...]` / `[@...]`)**: used for every kind of tag and block
  * `[*italic text]` becomes `<i>italic text</i>` in HTML, much like `*italic text*` in Markdown
  * `[**bold text]` becomes `<b>bold text</b>` in HTML, much like `**bold text**` in Markdown
  * `[@>]` opens an indented or same-line block using the exact same syntax, and `[<...>]` lets you include literal brackets without escaping
* **Backticks (`` `...` ``) & literal blocks (`:::` / `:::|`)**: used to keep plain text unformatted—`\` is never an escape character
  * `` `[*italic text]` `` stays `[*italic text]` in HTML (not `<code>`)
  * `:::` and `:::|` keep multi-line raw or guttered text verbatim

```text
[=Hello, yamd]

Write [*italic], [**bold], [;inline code], and [$e^{i\pi} + 1 = 0]
with one uniform bracket syntax—and never fight a backslash again.

[@>]
  Indent a block, or write it inline—the grammar doesn't care.

[@;;;] :::
  const ok = a < b && b < c;
```

## Why yamd?

- **Zero backslash escaping.** `\` never escapes anything. Need literal brackets or markup? Wrap it in backticks (`` `[**not bold]` ``), a raw block (`:::`), or escalate your bracket level (`[<...>]`, `[<<...>>]`).
- **One uniform syntax.** Every construct—headings, bold, quotes, math, code, or your own custom elements—uses the same `[name ...]` / `[@name]` form. No competing punctuation grammars to memorize.
- **No syntax errors on unfinished input.** Unclosed brackets, unclosed backticks, and half-typed lines degrade cleanly instead of blowing up the parser—ideal for live previews and editors.
- **Syntax is decoupled from semantics.** `[>quote]` and `[@>] quote` mean the exact same thing; backticks and `:::` are purely syntactic literals, never hardcoded to `<code>` or `<pre>`.
- **Zero built-in elements & zero heavy dependencies.** `@yamd/renderer` starts completely empty, and `@yamd/tags` has zero third-party runtime dependencies—math and syntax highlighting use dependency-injected adapters (`MathAdapter`, `HighlightAdapter`), so you bring KaTeX, MathJax, highlight.js, Shiki, or whatever you prefer.
- **Exact whitespace & ASCII-art support.** Guttered literal blocks (`:::|`) let you preserve leading spaces, outdented shapes, and blank lines without ambiguity.
- **Loud, non-fatal errors.** Unknown tags, invalid nesting, and tag-level validation failures (like unsafe URLs or bad entities) never throw or silently swallow content; they record structured errors and render clean placeholders.
- **Tiny, validated AST.** Just 5 render-only node types (`text`, `inline_literal`, `tag`, `block`, `literal_block`), validated at runtime with Zod.

---

## Using yamd as a Library

### 1. Basic Setup (Core Zero-Dependency Tags)

```ts
import { parse } from "@yamd/parser";
import { createRenderer } from "@yamd/renderer";
import { registerDefaultTags } from "@yamd/tags";

const renderer = registerDefaultTags(createRenderer());
const { html, errors } = renderer.render(parse("[=Hello]\n\nWrite [**bold] and [~example.com]."));
```

### 2. Injecting Math (`MathAdapter`) & Syntax Highlighting (`HighlightAdapter`)

Neither `@yamd/renderer` nor `@yamd/tags` bundles a math or code-highlighting library. Pass any library via the `MathAdapter` / `HighlightAdapter` types—either through `registerDefaultTags(renderer, { math, highlight })` or standalone via `registerMathTags` / `registerHighlightTags`:

```ts
import { createRenderer } from "@yamd/renderer";
import { registerDefaultTags, type HighlightAdapter, type MathAdapter } from "@yamd/tags";
import hljs from "highlight.js";
import katex from "katex";

const math: MathAdapter = {
  render: (tex, { displayMode }) =>
    katex.renderToString(tex, { displayMode, throwOnError: false }),
};

const highlight: HighlightAdapter = {
  highlight: (code, options) =>
    options?.language != null
      ? hljs.highlight(code, { language: options.language }).value
      : hljs.highlightAuto(code).value,
};

const renderer = registerDefaultTags(createRenderer(), { math, highlight });
```

Prefer **MathJax** or **Shiki**? Implement the same 1-function `MathAdapter` / `HighlightAdapter` type—nothing inside yamd depends on KaTeX or highlight.js. If an adapter throws, `@yamd/tags` catches it and turns it into a non-fatal `element_error`.

### 3. Defining Custom Tags (with Tag-Level Errors)

All tags are registered exclusively through `renderer.define(...)`. Return `renderOk(output)` on success or `renderError(message)` to report validation failures through the same `{ html, errors }` + `onError` pipeline:

```ts
import { createRenderer, renderError, renderOk } from "@yamd/renderer";
import { registerDefaultTags } from "@yamd/tags";

const renderer = registerDefaultTags(createRenderer()).define(["!", "note"], {
  accepts: "blocks",
  emits: "block",
  render: (html) =>
    html ? renderOk(`<aside class="note">${html}</aside>`) : renderError("Empty note"),
});
```

### 4. Shipping & Importing the Starter CSS

`@yamd/tags` exports a standalone, scoped starter stylesheet (`@yamd/tags/styles.css`, backed by `packages/tags/yamd.default.css`):

```ts
import "@yamd/tags/styles.css";
```

Wrap rendered HTML in a container with `class="yamd"` (e.g., `<div class="yamd">...</div>`) so the default styles for headings, paragraphs, links, blockquotes, code blocks, images, `<hr>`, and `.yamd-error` apply without leaking into the rest of your app. Override any `--yamd-*` custom property on `.yamd` to theme it.

---

## Documentation

- [User Guide](./docs/guide.md) — Learn how to write yamd and define custom tags.
- [Language Specification](./docs/README.md) — Detailed syntax, AST, and evaluation specs.
- [Contributing Guide](./CONTRIBUTING.md) — Repo layout, coding conventions, and development workflow.

## Workspace & Quick Start

This repo is a Turborepo monorepo:

- `packages/parser` (`@yamd/parser`) — Peggy grammar, validated `parse()`, and Zod AST schema
- `packages/renderer` (`@yamd/renderer`) — Pure, zero-built-in evaluator & HTML renderer
- `packages/tags` (`@yamd/tags`) — Zero-dependency standard tag suite, DI adapter types, and starter CSS
- `packages/utils` (`@yamd/utils`) — Exhaustive union matching (`matchString`, `matchObject`, `assertNever`)
- `apps/web` (`@yamd/web`) — Interactive Svelte + CodeMirror playground

```bash
npm install
npm run dev        # Launch the web playground
npm run lint       # Run typescript-eslint (strictTypeChecked) + Svelte lint
npm test           # Run all parser, renderer, tag, and util tests
npm run typecheck  # Typecheck all packages (TypeScript 7)
npm run build      # Build the web playground
```

## Disclaimer

The **yamd** language is designed by the author, while 100% of the code in this repository is written by AI under the author's direction.

## License

[MIT](./LICENSE) © 2019-2027 logico-philosophical
