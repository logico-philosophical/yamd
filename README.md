<h1 align="center">yamd</h1>
<p align="center">yet another markdown alternative</p>
<p align="center">
  <a href="https://logico-philosophical.github.io/yamd/">demo</a> ·
  <a href="https://logico-philosophical.github.io/yamd/docs/guide.html">guide</a> ·
  <a href="https://logico-philosophical.github.io/yamd/docs/api.html">api</a> ·
  <a href="https://logico-philosophical.github.io/yamd/docs/">docs</a> ·
  <a href="./CONTRIBUTING.md">contributing</a> ·
  <a href="./LICENSE">MIT license</a>
</p>
<p align="center">
  <a href="https://github.com/logico-philosophical/yamd/actions/workflows/ci-and-deploy.yml">
    <img src="https://github.com/logico-philosophical/yamd/actions/workflows/ci-and-deploy.yml/badge.svg" alt="CI & Deploy Demo">
  </a>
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

- **Runs anywhere.** Pure ESM with a pre-compiled parser, zero `node:*` built-ins, zero DOM globals, and zero runtime `peggy` compiler—works identically in **Node.js, browsers, Deno, Bun, Cloudflare Workers, and edge runtimes**.
- **Zero backslash escaping.** `\` never escapes anything. Need literal brackets or markup? Wrap it in backticks (`` `[**not bold]` ``), a raw block (`:::`), or escalate your bracket level (`[<...>]`, `[<<...>>]`).
- **One uniform syntax.** Every construct—headings, bold, quotes, math, code, or your own custom elements—uses the same `[name ...]` / `[@name]` form. No competing punctuation grammars to memorize.
- **No syntax errors on unfinished input.** Unclosed brackets, unclosed backticks, and half-typed lines degrade cleanly instead of blowing up the parser—ideal for live previews and editors.
- **Syntax is decoupled from semantics.** `[>quote]` and `[@>] quote` mean the exact same thing; backticks and `:::` are purely syntactic literals, never hardcoded to `<code>` or `<pre>`.
- **Zero built-in elements & zero heavy dependencies.** The renderer starts completely empty, and math / syntax highlighting use dependency-injected adapters (`MathAdapter`, `HighlightAdapter`), so you bring KaTeX, MathJax, highlight.js, Shiki, or whatever you prefer.
- **Exact whitespace & ASCII-art support.** Guttered literal blocks (`:::|`) let you preserve leading spaces, outdented shapes, and blank lines without ambiguity.
- **Loud, non-fatal errors.** Unknown tags, invalid nesting, and tag-level validation failures (like unsafe URLs or bad entities) never throw or silently swallow content; they record structured errors and render clean placeholders.
- **Tiny, validated AST.** Just 5 render-only node types (`text`, `inline_literal`, `tag`, `block`, `literal_block`), validated at runtime with Zod.

## Using yamd as a Library

### 1. Basic Setup (Core Zero-Dependency Tags)

```ts
import { createRenderer, parse, registerDefaultTags } from "yamd";

const renderer = registerDefaultTags(createRenderer());
const { html, errors } = renderer.render(parse("[=Hello]\n\nWrite [**bold] and [~example.com]."));
```

### 2. Injecting Math (`MathAdapter`) & Syntax Highlighting (`HighlightAdapter`)

`yamd` never bundles a math or code-highlighting library. Pass any library via the `MathAdapter` / `HighlightAdapter` types—either through `registerDefaultTags(renderer, { math, highlight })` or standalone via `registerMathTags` / `registerHighlightTags`:

```ts
import {
  createRenderer,
  registerDefaultTags,
  type HighlightAdapter,
  type MathAdapter,
} from "yamd";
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

Prefer **MathJax** or **Shiki**? Implement the same 1-function `MathAdapter` / `HighlightAdapter` type—nothing inside yamd depends on KaTeX or highlight.js. If an adapter throws, it is caught and turned into a non-fatal `element_error`.

### 3. Defining Custom Tags (with Tag-Level Errors)

All tags are registered exclusively through `renderer.define(...)`. Return `renderOk(output)` on success or `renderError(message)` to report validation failures through the same `{ html, errors }` + `onError` pipeline:

```ts
import { createRenderer, registerDefaultTags, renderError, renderOk } from "yamd";

const renderer = registerDefaultTags(createRenderer()).define(["!", "note"], {
  type: "leaf",
  accepts: "blocks",
  emits: "block",
  render: (html) =>
    html ? renderOk(`<aside class="note">${html}</aside>`) : renderError("Empty note"),
});
```

### 4. Starter CSS (`yamd/styles.css`)

`yamd` ships a standalone, `.yamd`-scoped starter stylesheet:

```ts
import "yamd/styles.css";
```

Wrap rendered HTML in `<div class="yamd">...</div>` so default styles for headings, paragraphs, links, blockquotes, code blocks, lists, tables, images, `<hr>`, and `.yamd-error` apply without leaking into the rest of your app. Override any `--yamd-*` custom property on `.yamd` to theme it (see [API Reference](https://logico-philosophical.github.io/yamd/docs/api/)).

### 5. CodeMirror 6 Syntax Highlighting (`yamd/codemirror`)

Building an editor? Import the stateful CodeMirror 6 extension directly—its peer dependencies are optional so core `yamd` users pay zero cost:

```ts
import { EditorState } from "@codemirror/state";
import { yamdHighlighting } from "yamd/codemirror";

const state = EditorState.create({
  doc: "[=Hello, yamd]\n\nWrite [**bold] and [$e^{i\\pi} + 1 = 0].",
  extensions: [yamdHighlighting],
});
```

### 6. Astro & Starlight Docs Loader (`yamd/astro`)

Build Read-the-Docs–style documentation sites in [Astro Starlight](https://starlight.astro.build/) directly from `.yamd` files with zero Markdown—including automatic page titles, right-hand TOC heading anchors, Pagefind search, and dev-mode hot reload:

```ts
import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { yamdLoader } from "yamd/astro";

export const collections = {
  docs: defineCollection({
    loader: yamdLoader({ base: "./docs" }),
    schema: docsSchema(),
  }),
};
```

## Documentation

The documentation is dogfooded in yamd itself ([`docs/*.yamd`](./docs/)), built with Astro Starlight via `yamd/astro`, and published live on GitHub Pages:

- [User Guide](https://logico-philosophical.github.io/yamd/docs/guide/) ([source](./docs/guide.yamd)) — Learn how to write yamd and define custom tags.
- [Public API & SemVer Contract](https://logico-philosophical.github.io/yamd/docs/api/) ([source](./docs/api.yamd)) — Complete API surface (`yamd`, `yamd/codemirror`, `yamd/astro`, `yamd/styles.css`) and stability guarantees.
- [Language Specification](https://logico-philosophical.github.io/yamd/docs/) ([`docs/`](./docs/)) — Detailed syntax, AST, and evaluation specs.
- [Changelog](./CHANGELOG.md) — Release history and `0.4.0 → 0.5.0` migration notes.
- [Contributing Guide](./CONTRIBUTING.md) — Repo layout, coding conventions, and development workflow.

## Workspace & Quick Start

This repo is a Turborepo monorepo:

- `packages/yamd` (`yamd`) — Publishable, portable ESM package (`yamd`, `yamd/codemirror`, `yamd/astro`, `yamd/styles.css`)
- `packages/parser` (`@yamd/parser`) — Internal Peggy grammar, pre-compiled parser, and Zod AST schema
- `packages/renderer` (`@yamd/renderer`) — Internal pure, zero-built-in evaluator & HTML renderer
- `packages/tags` (`@yamd/tags`) — Internal zero-dependency standard tag suite, DI adapter types, and starter CSS
- `packages/utils` (`@yamd/utils`) — Internal exhaustive union matching (`matchString`, `matchObject`, `assertNever`)
- `apps/web` (`@yamd/web`) — Interactive Svelte + CodeMirror playground
- `apps/docs` (`@yamd/docs`) — Astro Starlight documentation site powered by `yamd/astro`
- `docs/` — Pure `.yamd` documentation source files (separated from the site builder)

```bash
npm install
npm run dev         # Launch the web playground
npm run lint        # Run typescript-eslint (strictTypeChecked) + Svelte lint
npm test            # Run all unit, grammar, portability, and consumer tests
npm run typecheck   # Typecheck all packages (TypeScript 7)
npm run build       # Pre-compile parser, bundle yamd, and build the web playground
npm run verify:pkg  # Validate npm package exports & types with publint + attw
```

## Disclaimer

The **yamd** language is designed by the author, while 100% of the code in this repository is written by AI under the author's direction.

## License

[MIT](./LICENSE) © 2019-2027 logico-philosophical
