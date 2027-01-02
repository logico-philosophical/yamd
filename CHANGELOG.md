# Changelog

All notable changes to **yamd** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) based on the public API documented in [docs/library/api.yamd](./docs/library/api.yamd).

## [Unreleased] (`0.5.0-alpha.0`)

Complete ground-up redesign of **yamd** as a portable, zero-escape-sequence markup language and ESM library.

### Added

- **Portable, pre-compiled ESM package (`yamd`):** Zero `node:*` imports, zero DOM globals, and zero runtime `peggy` dependency—runs identically in Node.js (≥ 20.19.0), browsers, Deno, Bun, Cloudflare Workers, and edge runtimes.
- **Validated 5-node AST:** Strict Zod v4 schemas (`AstSchema`, `AstNodeSchema`, and individual node schemas) covering `text`, `inline_literal`, `tag`, `block`, and `literal_block`.
- **Bracket level escalation & literal blocks:** `[<...>]` / `[<<...>>]` delimiters, raw `:::` / `:::<` blocks, and guttered `:::|` / `:::|<` blocks for exact whitespace and ASCII art.
- **Zero-built-in functional renderer (`createRenderer`):** Private tag registry with `.define()`, strict `Accepts` / `Emits` type compatibility, auto-paragraphs via registered `p`, tagged-union `renderOk` / `renderNodes` / `renderElement` / `renderComponent` / `renderError` results, and structured non-fatal `{ html, errors }` reporting.
- **Framework-agnostic `RenderNode` IR (`renderer.renderTree`):** Emits serializable `html` | `element` | `component` trees (folding component-free subtrees into static HTML automatically) plus `foldRenderNodes` and `renderNodesToHtml` helpers for mounting interactive Svelte, React, Astro, or Vue components inside yamd documents.
- **Named & positional slots (`[@name]`, `[:@name]`, `[+]`, `[++]`, `[:+]`, `[:++]`):** Total, zero-parse-error slot hoisting and multi-dimensional partitioning directly in the parser, with typed `ElementDef` variants (`leaf`, `list`, `grid`, `structured`) and compile-time + runtime named-slot inference by declared `SlotCount` (`"optional"` | `"required"` | `"many"`) and `dimension`.
- **Space-only tag separator:** Simplified tag/block header separation to a single optional space (`" "`), removing `"."` as a header separator.
- **Attributes on inline tags, blocks, and slots:** Uniform `@(...)` and `@"..."` syntax on inline tags and direct multiline attributes on closed headers (`[:name ...]`, `[+...]`, `[:+...]`, `[@name ...]`, `[:@name ...]`), supporting boolean flags (`th`), unnamed values (`"ts"` / `=ts`, aliasing to a declared default key), and key-value pairs (`align="center"`), with typed compile-time & runtime validation in `@yamd/renderer`.
- **Zero-dependency standard tag suite (`registerDefaultTags`):** Core tags with alphanumeric counterparts (`*`/`i`, `**`/`b`, `***`/`bi`, `>`/`quote` with `type`, `=`–`======`/`h1`–`h6`, `;`/`code`, `;;`/`pre`, `"`/`q` & `'`/`sq` with `type`, `\`/`br`, `&`/`entity`, `~`/`link` with labeled `href`, `img` with `src`/`alt`, `p`, `u`, `s`, `sup`, `sub`, `hr`, `ul`, `ol` with `start`/`value`, `table` with `[@caption]`, `[++th]`/`[+th]` headers, `align`, `colspan`, and `rowspan`) and OWASP-aligned `normalizeUrl`.
- **Library-agnostic DI adapters:** `registerMathTags` (`MathAdapter`) and `registerHighlightTags` (`HighlightAdapter`) with no bundled math or syntax-highlighting dependencies.
- **CodeMirror 6 subpath (`yamd/codemirror`):** Stateful `yamdHighlighting` extension with optional peer dependencies.
- **Astro / Starlight Content Loader (`yamd/astro`):** `yamdLoader` and `slugifyHeading` for building Astro Starlight documentation sites directly from `.yamd` files with automatic heading IDs, TOC extraction, `RenderNode[]` metadata, and dev hot reload.
- **Scoped starter stylesheet (`yamd/styles.css`):** `.yamd`-scoped CSS with `--yamd-*` custom properties.
- **Normative specification & library docs:** Single-page, implementation-independent spec ([docs/spec/index.yamd](./docs/spec/index.yamd)) with auto-numbered executable examples and `[ref]` cross-references, plus separate setup, basics, and JavaScript library guides ([docs/library/api.yamd](./docs/library/api.yamd)).

### Breaking Changes from `0.4.0`

- **ESM-only (`"type": "module"`):** Dropped CommonJS `require()` build, Webpack UMD bundle, and Node < 20.19 support.
- **Functional POJO API replaces OO classes:** Replaced `new Tag(...)`, `yamd.render()`, `yamd.cascade()`, and `yamd.set()` with `parse(input)` + `createRenderer().define(...)` + `registerDefaultTags(renderer, options)`.
- **Explicit error & result types:** `renderer.render(ast)` returns `{ html, errors }` instead of a bare HTML string; custom `ElementDef.render` returns `renderOk(value)` or `renderError(message)`.
- **DI adapters replace `options.katex` / `options.hljs`:** Pass library-agnostic `MathAdapter` / `HighlightAdapter` objects to `registerDefaultTags`, `registerMathTags`, or `registerHighlightTags`.
- **CodeMirror 6 replaces CodeMirror 5:** Replaced `addCodeMirrorMode` with `import { yamdHighlighting } from "yamd/codemirror"`.
- **New block & literal grammar:** Uses `[:name ...]` blocks, `:::` / `:::|` literal blocks, `[<...>]` escalation, `[+...]`/`[++...]`/`[@name ...]` slots, and `@(...)`/`@"..."` inline attributes; semantic tables (`[:datatable]`) and comments are planned next.
