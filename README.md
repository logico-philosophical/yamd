<h1 align="center">yamd</h1>
<p align="center">yet another markdown alternative</p>
<p align="center">
  <a href="https://logico-philosophical.github.io/yamd/">demo</a> ·
  <a href="https://logico-philosophical.github.io/yamd/docs/">docs</a>
</p>
<p align="center">
  <a href="https://github.com/logico-philosophical/yamd/actions/workflows/ci-and-deploy.yml">
    <img src="https://github.com/logico-philosophical/yamd/actions/workflows/ci-and-deploy.yml/badge.svg" alt="CI & Deploy Demo">
  </a>
</p>

Markdown starts out effortless, then falls apart the moment your document gets serious. Competing punctuation delimiters collide, nested lists and multi-paragraph table cells break, backslash escapes multiply, and you eventually give up and embed raw HTML. Want to add something Markdown wasn't born with—like `$` for math, callouts, or custom components? You have to hack the parser with fragile regexes, pray `$5 and $10` doesn't turn into an equation, and spawn yet another incompatible Markdown dialect. Heavyweight markup languages solve the power problem—at the cost of making everyday writing feel heavy.

**yamd is a heavyweight markup language that can do lightweight stuff too.** Write quick notes, headings, emphasis, and lists with Markdown-level brevity—and when you need nested blocks, multi-dimensional tables with named slots, LaTeX math, exact ASCII-art whitespace, or your own interactive UI components, the exact same syntax scales up cleanly without ever dropping into HTML or fighting a single backslash. Better yet, **the parser doesn't care about tag names at all**: every standard element (`[*]`, `[=]`, `[$]`, `[:table]`) is defined through the exact same public API you use to add your own, and custom elements can render either static HTML **or live Svelte, Astro, React, and Vue components**—even nested inside blockquotes, lists, or tables—with zero framework dependencies in `yamd`.

```text
[=Hello, yamd]

Write [*italic], [**bold], [;inline code], [~@"https://example.com" labeled links],
and [$e^{i\pi} + 1 = 0] with one uniform syntax—and never escape a backslash again.

[:>]
  Indent a block, or write it inline—the grammar doesn't care.

[:table]
  [@caption] Compact 2D [*table] with headers & alignment
  [++th] Metric [+align="right"] Q1 [+align="right"] Q2
  [++] [+th] Revenue [+align="right"] $120k [+align="right"] $145k

[:;;; "ts"] :::
  const ok = a < b && b < c; // raw text until dedent
```

Everything in **yamd** comes down to two primitives:

- **Brackets (`[...]` / `[:...]`)** for every tag, block, and slot—`[*italic]`, `[**bold]`, `[:>]` indented or same-line blocks, `[+]` / `[@name]` slots for lists, tables, and custom components, and `[<...>]` level escalation to include literal brackets without escaping.
- **Literals (`` `...` ``, `:::`, `:::|`)** for raw plain text—`\` is **never** an escape character. Backticks keep inline text verbatim (never hardcoded to `<code>`), `:::` keeps indented blocks raw, and `:::|` anchors exact leading whitespace and blank lines with a visible gutter.

## Design Goals

- **Simple things simple, complex things straightforward.** Everyday formatting feels as light as Markdown, while nested blocks, ragged or multi-paragraph tables, mixed literal/markup blocks, and custom structured components compose cleanly from the same few rules—no cliff where you abandon the language for raw HTML.
- **Built for both humans and computers.** We won't accept monstrous parser complexity (Markdown's delimiter-run heuristics) or a pile of arbitrary edge-case quirks (HTML's parsing rules) just to save a character in the simplest case—those shortcuts always come back to bite you. Every construct has a small, unambiguous, predictable rule that both authors and parsers can reason about cleanly.
- **Tag-agnostic parser, one uniform syntax.** The parser has no hardcoded list of tags and doesn't know what `**`, `=`, `$`, or `table` mean—it only parses `[name ...]`, `[:name]`, literals, and slots. Headings, emphasis, math, tables, and your own custom components all share one predictable syntax with zero conflicting delimiters.
- **Zero built-ins—custom & interactive elements are first-class.** Even standard elements (including `p`, `**`, `>`, `ul`, `table`, and `$`) are registered through the exact same public `.define(...)` API as user-defined elements. Adding a new tag, multi-slot widget, or interactive framework component (`renderComponent(...)` + `renderTree(ast)` for Svelte, Astro Islands, React, or Vue) never requires parser plugins, MDX, or syntax hacks—and never collides with ordinary prose like `$5 and $10`.
- **Zero backslash escaping.** `\` is always literal text. Write LaTeX (`\frac{\sqrt{\pi}}{2}`), regular expressions, Windows paths, and code snippets verbatim; escape markup structurally with backticks, `:::` blocks, or `[<...>]` level escalation.
- **Syntax decoupled from semantics.** `[>quote]` and `[:>] quote` evaluate identically; backticks and `:::` are purely syntactic literals, never hardcoded to `<code>` or `<pre>`.
- **Total parsing, loud non-fatal errors.** Unfinished or malformed input never crashes the parser (built for live editors and previews), while unknown tags, invalid nesting, slot mismatches, and unsafe URLs produce structured errors and clean placeholders instead of silently swallowing content.
- **Portable and dependency-light.** Pre-compiled pure ESM with zero `node:*` built-ins, zero DOM globals, and zero runtime `peggy` compiler—runs identically in **Node.js, browsers, Deno, Bun, Cloudflare Workers, and edge runtimes**, with math and syntax highlighting injected via library-agnostic adapters.

## At a Glance

| Need                   | yamd                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| Formatting             | `[*italic]`, `[**bold]`, `[***both]`, `[;code]`, `["curly quotes]`, `[~@"https://example.com" link]`     |
| Attributes             | `[~@"url" label]`, `[~@(href="url") label]`, `[:> "warn"]`, `[:;;; "ts"]`, `[++th]`, `[+align="right"]`  |
| Blocks                 | `[:>]` indented or same-line—indistinguishable from `[>...]` to the renderer                             |
| Lists & tables         | `[:ul]` with `[+]` / `[:+]`, `[:table]` with `[++th]` / `[+align="right"]` and `[@caption]`              |
| Literal text           | `` `[**literal]` ``, raw `:::`, guttered `:::\|`, or bracket escalation `[<**has [brackets]>]`           |
| Math & code            | `[$e^{i\pi} + 1 = 0]`, `[$$...]`, `[:;;] :::`, `[:;;;] :::` (bring KaTeX, MathJax, Shiki, hljs)          |
| Interactive components | `renderComponent(...)` + `renderTree(ast)` — mount live Svelte, Astro, React, or Vue components anywhere |
| Authoring & docs       | Built-in CodeMirror 6 highlighting (`yamd/codemirror`) & Astro Starlight loader (`yamd/astro`)           |

## Using yamd as a Library

### 1. Basic Setup (Zero-Dependency Core Tags)

```ts
import { createRenderer, parse, registerDefaultTags } from "yamd";

const renderer = registerDefaultTags(createRenderer());
const { html, errors } = renderer.render(parse("[=Hello]\n\nWrite [**bold] and [~example.com]."));
```

### 2. Injecting Math (`MathAdapter`) & Syntax Highlighting (`HighlightAdapter`)

`yamd` never bundles a math or highlighting engine. Plug in KaTeX, MathJax, highlight.js, Shiki, or Lezer through a 1-function adapter—if an adapter throws, it is caught and reported as a non-fatal `element_error`:

```ts
import { createRenderer, registerDefaultTags, type HighlightAdapter, type MathAdapter } from "yamd";
import hljs from "highlight.js";
import katex from "katex";

const math: MathAdapter = {
  render: (tex, { displayMode }) => katex.renderToString(tex, { displayMode, throwOnError: false }),
};

const highlight: HighlightAdapter = {
  highlight: (code, options) =>
    options?.language != null
      ? hljs.highlight(code, { language: options.language }).value
      : hljs.highlightAuto(code).value,
};

const renderer = registerDefaultTags(createRenderer(), { math, highlight });
```

### 3. Defining Custom & Interactive Components

Every element—standard or custom—is registered through `renderer.define(...)`. Return `renderOk(html)` for static HTML, `renderError(message)` for non-fatal validation errors, or `renderComponent(name, props, { children })` + `renderer.renderTree(ast)` to emit a **framework-agnostic `RenderNode` tree** that mounts live **Svelte, Astro, React, or Vue** components—even nested inside `<blockquote>`, `<ul>`, or `<table>` (component-free branches auto-fold into static HTML for zero overhead):

```ts
import { createRenderer, registerDefaultTags, renderComponent, renderError, renderOk } from "yamd";

const renderer = registerDefaultTags(createRenderer())
  .define(["!", "note"], {
    type: "leaf",
    accepts: "blocks",
    emits: "block",
    render: (html) =>
      html ? renderOk(`<aside class="note">${html}</aside>`) : renderError("Empty note"),
  })
  .define("example", {
    type: "leaf",
    accepts: "blocks",
    emits: "block",
    slots: {
      title: { accepts: "inline", count: "required" },
      in: { accepts: "plain", count: "required" },
      out: { accepts: "plain", count: "optional" },
    },
    render: (_noteHtml, slots, noteNodes) =>
      renderComponent(
        "example",
        {
          titleHtml: slots.title.body.value,
          input: slots.in.body.value,
          output: slots.out != null ? slots.out.body.value : null,
        },
        { children: noteNodes },
      ),
  });

const { nodes, errors } = renderer.renderTree(ast);
```

Walk `nodes` (`html` | `element` | `component`) with a ~15-line recursive component in your framework of choice—for example, in Svelte 5:

```svelte
{#each nodes as node}
  {#if node.type === "html"}
    {@html node.html}
  {:else if node.type === "element"}
    <svelte:element this={node.tag} {...node.attrs}>
      <YamdNodes nodes={node.children} {components} />
    </svelte:element>
  {:else if node.type === "component"}
    {@const Comp = components[node.name]}
    <Comp {...node.props}>
      {#if node.children}<YamdNodes nodes={node.children} {components} />{/if}
    </Comp>
  {/if}
{/each}
```

See full **Svelte, React, Astro Starlight, and `renderNodesToHtml`** guides in [Custom Elements & Adapters](https://logico-philosophical.github.io/yamd/docs/library/custom-elements/) and [Integrations & Tooling](https://logico-philosophical.github.io/yamd/docs/library/integrations/), or inspect it live on the [Language Specification](https://logico-philosophical.github.io/yamd/docs/spec/), where all 64 `[:example]` cards render as hydrated Svelte 5 islands inside Astro Starlight—with zero MDX and zero framework dependencies in `yamd`.

### 4. Starter Stylesheet (`yamd/styles.css`)

```ts
import "yamd/styles.css";
```

Strictly scoped under `.yamd` so it never leaks into host styles, with `--yamd-*` custom properties for theming (see [Integrations & Tooling](https://logico-philosophical.github.io/yamd/docs/library/integrations/)).

### 5. CodeMirror 6 Highlighting (`yamd/codemirror`)

Stateful CodeMirror 6 stream highlighting with optional peer dependencies:

```ts
import { EditorState } from "@codemirror/state";
import { yamdHighlighting } from "yamd/codemirror";

const state = EditorState.create({
  doc: "[=Hello, yamd]\n\nWrite [**bold] and [$e^{i\\pi} + 1 = 0].",
  extensions: [yamdHighlighting],
});
```

### 6. Astro & Starlight Docs Loader (`yamd/astro`)

Build Read-the-Docs–style documentation sites in [Astro Starlight](https://starlight.astro.build/) directly from `.yamd` files with zero Markdown—complete with extracted page titles, heading anchors, right-hand TOCs, Pagefind full-text search, and dev hot reload:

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

yamd's own documentation is written in [`docs/`](./docs/), built with Astro Starlight via `yamd/astro`, and published live:

- [Environment Setup](https://logico-philosophical.github.io/yamd/docs/setup/) ([source](./docs/setup.yamd)) — Playground, npm library, adapters, CodeMirror 6, and Astro Starlight.
- [Language Basics](https://logico-philosophical.github.io/yamd/docs/basics/) ([source](./docs/basics.yamd)) — Writing yamd: formatting, blocks, lists, tables, literals, and math.
- [Language Specification](https://logico-philosophical.github.io/yamd/docs/spec/) ([source](./docs/spec/index.yamd)) — Single-page, implementation-independent normative spec with 64 verified examples.
- [JavaScript Library](https://logico-philosophical.github.io/yamd/docs/library/api/) ([`docs/library/`](./docs/library/)) — Public API, SemVer contract, AST & Zod schemas, custom elements, and integrations.
- [Changelog](./CHANGELOG.md) — Release history and `0.4.0 → 0.5.0` migration notes.
- [Contributing Guide](./CONTRIBUTING.md) — Workspace layout, coding conventions, and development workflow.

## Workspace & Quick Start

This repo is a Turborepo monorepo:

- `packages/yamd` (`yamd`) — Publishable ESM package (`yamd`, `yamd/codemirror`, `yamd/astro`, `yamd/styles.css`)
- `packages/parser` (`@yamd/parser`) — Internal Peggy grammar, build-time pre-compiler, and Zod AST schema
- `packages/renderer` (`@yamd/renderer`) — Internal pure, zero-built-in evaluator & HTML renderer
- `packages/tags` (`@yamd/tags`) — Internal zero-dependency standard tag suite, DI adapter types, and starter CSS
- `packages/utils` (`@yamd/utils`) — Internal exhaustive union matching (`matchString`, `matchObject`, `assertNever`)
- `apps/web` (`@yamd/web`) — Interactive Svelte + CodeMirror playground
- `apps/docs` (`@yamd/docs`) — Astro Starlight documentation site powered by `yamd/astro`
- `docs/` — Pure `.yamd` documentation source files (separated from the site builder)

```bash
npm install
npm run dev         # Launch the web playground & docs dev servers
npm run lint        # Run typescript-eslint (strictTypeChecked) + Svelte lint
npm test            # Run all unit, grammar, portability, and consumer tests
npm run typecheck   # Typecheck all packages (TypeScript 7)
npm run build       # Pre-compile parser, bundle yamd, and build web & Starlight docs
npm run verify:pkg  # Validate npm package exports & types with publint + attw
```

## Disclaimer

The **yamd** language is designed by the author, while 100% of the code in this repository is written by AI under the author's direction.

## License

[MIT](./LICENSE) © 2019-2027 logico-philosophical
