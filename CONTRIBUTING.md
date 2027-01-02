# Contributing to yamd

This guide records the workspace structure, tooling conventions, and coding rules for **yamd**.

## Repository Structure

This is a **Turborepo** monorepo managed with **npm workspaces** (`packages/*`, `apps/*`):

```text
yamd/
├── docs/                  # Pure .yamd documentation source files (separated from site builder)
├── packages/
│   ├── yamd/              # yamd — Publishable ESM bundle (yamd, yamd/codemirror, yamd/astro, yamd/styles.css)
│   ├── parser/            # @yamd/parser — Peggy grammar, build-time pre-compiler, Zod AST schema
│   ├── renderer/          # @yamd/renderer — Pure evaluator/renderer engine (zero built-in tags)
│   ├── tags/              # @yamd/tags — Standard tag suite registered via renderer.define()
│   └── utils/             # @yamd/utils — Exhaustive union matching (matchString, matchObject, assertNever)
└── apps/
    ├── docs/              # @yamd/docs — Astro Starlight docs site powered by yamd/astro
    └── web/               # @yamd/web — Svelte 5 + Vite + CodeMirror playground
```

## Common Commands

Run from the repository root:

- `npm run format` — Formats all supported files (`.ts`, `.js`, `.mjs`, `.svelte`, `.astro`, `.css`, `.html`, `.json`, `.yml`, `.md`) with Prettier.
- `npm run format:check` — Verifies Prettier formatting without modifying files.
- `npm run lint` — Runs ESLint (`typescript-eslint` `strictTypeChecked` + `eslint-plugin-svelte`) across all `.ts` and `.svelte` files.
- `npm run typecheck` — Runs TypeScript 7 (`tsc --noEmit` and `svelte-check --tsgo`) across all workspaces.
- `npm test` — Runs Vitest across `@yamd/parser`, `@yamd/renderer`, `@yamd/tags`, `@yamd/utils`, and `yamd` (portability & built-bundle consumer tests).
- `npm run build` — Pre-compiles `@yamd/parser`, bundles `yamd` (`dist/*.js`, `dist/*.d.ts`, `dist/styles.css`), builds `@yamd/docs` via Astro, and builds `@yamd/web` via Vite.
- `npm run verify:pkg` — Runs `publint --strict` and `attw --pack --profile esm-only` on `packages/yamd`.
- `npm run dev` — Starts the web playground dev server.

Targeted workspace commands also work, e.g. `npm -w @yamd/parser test` or `npm -w @yamd/renderer test`.

## Type-Driven Development

We practice **type-driven development** and want Rust-enum-level static exhaustiveness guarantees for every string literal union and tagged union:

- **Use `type` instead of `interface`:** Always declare object shapes with `type` aliases, never `interface`.
- **Use property function syntax in type definitions, never method signatures:** Inside object `type` definitions, declare callable members as properties (`fun: (param: string) => string`) rather than method signatures (`fun(param: string): string`) to avoid TypeScript's bivariant parameter checking.
- **Prefer `function` declarations for runtime functions:** The rule above applies only to type definitions. For runtime function values and implementations, prefer regular `function fun(param: string): string { ... }` declarations over arrow functions.
- **Use tagged unions—never untagged unions or special-meaning `null`:**
  - Never return untagged unions like `string | ElementRenderError`; use an explicit tagged union (`{ type: "ok"; value: string } | { type: "error"; message: string }`).
  - Never use `T | null` where `null` carries a special semantic meaning that requires reading comments to understand (e.g., `level: number | null` meaning raw mode, or `Node[] | null` distinguishing "no body" from "empty body"). Model such states explicitly as tagged unions (`LiteralMarkerInfo`, `BodyResult`, `ParseResult`).
- **Use `"type"` (or `"tag"`) as the discriminant key, and avoid redundant `"Type"` names:** Name tagged union discriminants `"type"` (or `"tag"`) by default—not `"kind"`, `"sort"`, or `"code"`. Avoid redundant `"Type"` or `"Kind"` suffixes in type names (prefer `Accepts`, `Emits`, `UrlTarget`).
- **Use `matchString(value, arms)`** from `@yamd/utils` when dispatching on finite string literal unions (`Accepts`, `Emits`, etc.). It rejects wide `string`, requires every variant arm, and rejects excess arms at compile time.
- **Use `matchObject(object, arms)`** from `@yamd/utils` when dispatching on `"type"`-discriminated tagged unions (`AstNode`, `RenderError`, `ElementRenderResult`, `EvaluatedItem`, etc.). It narrows each arm's argument to the exact variant, requires every variant arm, and rejects excess arms.
- **Use `assertNever(value)`** from `@yamd/utils` wherever you use `if` / `else if` / `switch` chains—**including inside Svelte templates** (`{#if ...}...{:else if ...}...{:else}{assertNever(x)}{/if}`). Never rely on an unchecked fallback `{:else}` branch for a finite union.
- **Never assume runtime shapes:** `parse()` returns `unknown` and is always validated through Zod (`AstSchema`).

## General Code Style

- **TypeScript 7 + `typescript-eslint` (`strict: true`, `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `noEmit: true`):** Packages share [tsconfig.base.json](./tsconfig.base.json). Type-checking runs on TypeScript 7.1.2 (`@typescript/native` via `npm:typescript@^7.1.2`, with `svelte-check --tsgo` and `@sveltejs/ts-content-mapper` for `@yamd/web` and `@yamd/docs`). `typescript@^6.0.3` is installed alongside it as `typescript` because `typescript-eslint` v8's `projectService` with `extraFileExtensions: [".svelte"]` still requires the TypeScript 6 JS compiler API for typed linting of `.svelte` files.
- **Formatting (`.prettierrc.json`):** Prettier formats all code, Svelte (`prettier-plugin-svelte`), Astro (`prettier-plugin-astro`), JSON, CSS, YAML, and Markdown files (`printWidth: 100`). `eslint-config-prettier` disables conflicting ESLint style rules.
- **Linting (`eslint.config.js`):** Uses ESLint 10 flat config with `tseslint.configs.strictTypeChecked`, `svelte.configs.recommended`, and global `extraFileExtensions: [".svelte"]` so strict typed rules run inside both `.ts` and `.svelte` files.
- **Markdown docs:** Do not put horizontal rules (`---`) between sections in Markdown files.
- **Nullish checks:** Use `== null` / `!= null` for nullish checks. Avoid `undefined` in code and JSDoc. Keep `===` / `!==` for `type`, string, numeric, and character checks.
- **No unnecessary indirection:** Inline one-off helpers/rules at their call site; avoid cryptic abbreviations; keep code clean and mechanism-apparent.
- **Safe dictionary lookups:** Use `Map` (as in `createRenderer`) or `Object.hasOwn(map, key)` when indexing user-provided tag names so prototype properties (`toString`, `constructor`, etc.) never collide.
- **Never assume the AST shape:** `parse()` returns `unknown`. Always validate parser output with `AstSchema` from `@yamd/parser/ast` (Zod v4 `z.strictObject` + `z.discriminatedUnion` + native recursive `get children()`).

## Peggy Grammar Rules (`packages/parser/grammar.peggy`)

- **Compile with `cache: false`:** The grammar relies on mutable per-parse state; packrat caching breaks stateful predicates.
- **Zero Peggy warnings:** `grammar.test.ts` asserts `warnings === []` (including `Possible infinite loop when parsing`).
- **3-variant `Mode` tagged union (JSDoc / `tsc --checkJs` compatible):**
  - `NormalMode`: `{ type: "normal", level: number, inBracket: boolean }`
  - `LiteralMode`: `{ type: "literal", level: number }`
  - `RawMode`: `{ type: "raw" }`
  - Do not flatten mode flags or use `Infinity` sentinels. Likewise, model `LiteralMarkerInfo` (`raw` vs `literal`) and `BodyResult` (`none` vs `body`) as tagged unions rather than `| null` sentinels.
- **Three independent stacks:** `mode`, `bodyIndent`, and `lineIndent`, mutated only through explicit `void`-returning `push*` / `pop*` helpers (`pushMode`/`popMode`, `pushBodyIndent`/`popBodyIndent`, `pushLineIndent`/`popLineIndent`). Internal `popStack()` throws on underflow and is only called by those helpers.
- **Unstacked scratch vars only where non-recursive:** Currently `pendingHeaderIndent`, `lineEnded`, and `prefixEnd`.
- **Zero state leaks on backtrack:** Every push must be paired with a guaranteed pop on both success and failure paths (e.g., `/ &{ popLineIndent(); popBodyIndent(); return false; }`). Never leave a stack pushed inside `&(...)` without a backtrack pop guard.
- **Semantic predicates:** Write `; return true;` explicitly in `&{ ... }` side-effect predicates.
- **Naming & plucking:**
  - `SCREAMING_SNAKE_CASE` for plain-string rules; `PascalCase` for everything else.
  - Always use Peggy's `@` pluck operator when a rule contains predicates/ignored tokens so `SCREAMING_SNAKE_CASE` rules actually return `string` (never an array tuple).
  - Avoid unnecessary parentheses (e.g., `$(...)+` instead of `$((...)+)`).
- **Layout & lexing:**
  - Keep `Document` at the top and rules mostly topologically sorted.
  - Put a concise comment above every rule explaining what it is and why it exists.
  - Reuse `EOF = !.` everywhere; keep lexing inside grammar rules rather than duplicating scanners in JS.

## Evaluator & Renderer Rules (`packages/renderer/` & `packages/tags/`)

- **Module split:** Keep the `RenderNode` IR, result builders (`renderOk`, `renderElement`, `renderComponent`, `renderNodes`, `renderError`), HTML escaping, folding, and HTML serialization in `packages/renderer/render-nodes.ts`; keep attribute specs, typed inference, and validation in `packages/renderer/attrs.ts`; keep the slot evaluator, registry, and `createRenderer()` engine in `packages/renderer/render.ts` (re-exporting from `./render-nodes.ts` and `./attrs.ts`). In `@yamd/tags`, keep URL validation in `packages/tags/url.ts`, HTML table rendering in `packages/tags/table.ts`, and tag registrations in `packages/tags/index.ts`.

- **Strict separation of renderer and tags:** `@yamd/renderer` contains zero tag definitions and zero tag-specific dependencies (such as KaTeX). Its tag registry is private; new tags may ONLY be added via `renderer.define(name | names, def)`.
- **Zero hardcoded elements:** Every element (including `p` for auto-paragraphs) must be registered through `renderer.define(...)` (e.g., via `registerDefaultTags(renderer)` from `@yamd/tags`).
- **Decoupled syntax and semantics:** `tag` and `block` nodes evaluate through the exact same registry lookup.
- **Pure-syntax literals:** Never register tags for `inline_literal` or `literal_block`. `inline_literal` emits `"plain"` verbatim; `literal_block` forwards the parent's `accepts` mode and converts its direct `text` children to `"plain"`.
- **Escaping discipline:** Keep `"plain"` values unescaped until they enter HTML (`"inline"` or `"blocks"`). Never double-escape.
- **DOM-independent rendering:** Keep rendering pure string-to-string so it runs identically in Node and the browser (e.g., `katex.renderToString()`).
- **Non-fatal errors:** Never throw on unknown elements or `accepts`/`emits` mismatches; append structured entries to `errors[]` and emit `onError(error)`.

## Svelte Playground Rules (`apps/web/`)

- Use Svelte 5 runes (`$state`, `$derived`, `$props`, `$bindable`, `$effect`) and `{#snippet}` recursion.
- Use `class={{ active: cond }}` instead of deprecated `class:active={cond}` directives so Vite and `svelte-check` stay at 0 warnings.
- Compile `grammar.peggy` at build/dev time via the Vite plugin in `apps/web/vite.config.ts` (`cache: false`, `output: "source"`, `format: "es"`) rather than shipping the Peggy compiler to the browser.
- When rendering exact text inside `white-space: pre` containers (such as `AstBoxes.svelte`), avoid template indentation/newlines inside the container so displayed whitespace matches the AST verbatim.

## Change & Verification Checklist

1. Do not change language semantics or public API silently—update [docs/](./docs/) (including [docs/library/api.yamd](./docs/library/api.yamd)) and [CHANGELOG.md](./CHANGELOG.md) alongside grammar, evaluator, or API changes.
2. Add or update tests in `packages/parser/grammar.test.ts` (syntax/AST), `packages/renderer/render.test.ts` (evaluator engine), `packages/tags/tags.test.ts` (standard tag suite), and `packages/yamd/package.test.ts` (built-bundle portability & consumer API).
3. Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `build:`, `ci:`, `chore:`, with `!` or `BREAKING CHANGE:` for breaking changes) so commits drive SemVer bumps, changelogs, and release notes. Mark AI-authored commits clearly with `[AI]` in the subject and a `Generated-by: Antigravity AI` trailer.
4. Run all checks and confirm zero errors and zero warnings:
   - `npm run format:check`
   - `npm run lint`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npm run verify:pkg`
