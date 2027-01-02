<script lang="ts">
  import { AstSchema, type AstNode } from "@yamd/parser/ast";
  import { parse } from "@yamd/parser/grammar.peggy";
  import { createRenderer, type RenderResult } from "@yamd/renderer";
  import { registerDefaultTags } from "@yamd/tags";
  import { assertNever } from "@yamd/utils";
  import { z } from "zod";
  import { jsHighlightAdapter, katexMathAdapter } from "./adapters";
  import AstBoxes from "./AstBoxes.svelte";
  import CodeEditor from "./CodeEditor.svelte";
  import HtmlViewer from "./HtmlViewer.svelte";

  const renderer = registerDefaultTags(createRenderer(), {
    math: katexMathAdapter,
    highlight: jsHighlightAdapter,
  });

  const PRESETS: Record<string, string> = {
    Overview: `[=yamd Playground]

Hello [*italic], [**bold], [***bold-italic], [u underline], [s strike], x[sup 2], and [;inline code]!
Smart ["quoted <text>], ['@"corner" single], [&nabla], [~@"https://example.com" labeled link], raw \`a < b\`, and math [$e^{i\\pi} + 1 = 0].

[$$\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}]

[:>]
  Indented block with [**nested markup] and [\\]line break.

[:ul]
  [+] Lists use \`[+]\` prefixes (or \`[:+]\` blocks)
  [+] Nesting works naturally
    [:ol]
      [+] Ordered sub-item 1
      [+] Ordered sub-item 2

[:table]
  [@caption] Compact 2D [*table] with headers & alignment
  [++th] Metric [+align="right"] Q1 [+align="right"] Q2
  [++] [+th] Revenue [+align="right"] $120k [+align="right"] $145k

[hr]

[:;;; "ts"] :::
  const ok = a < b && b < c;
  // syntax highlighted via injected HighlightAdapter

:::|<
  | [<:> >]
  |   nested inside gutter
  |
  |   still nested
  | back to gutter`,
    "Lists & Tables": `[==Lists & Tables]

[:ul]
  [+] First item
  [+] Second item
  [:+] Block item
  Implicit item between blocks
  [:+] Last item

[:table]
  a [+] b [++]
  c [+] d
  [@caption] Bottom caption

[:table]
  [++]
    [+] aaaa
    [+] bbbb

    still bbbb
  [++]
    [+] cccc
    [+] dddd`,
    "Math (KaTeX)": `[==Quadratic Formula]

Inline math: [$ax^2 + bx + c = 0].

[$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}]`,
    "Guttered literal": `:::|
  |   *
  |  ***
  | *****`,
    "Nested levels": `:::<<
  [l0] [<l1>] [<<**l2>>]`,
    "Styled code": `[:;;] :::<
  [<**const>] answer = 42;`,
    "Inline literals": "`` ` `` ` hello ` `a\n\nb` `unclosed",
    "Error cases": `Before [typo hello], [**[>bad]], [~javascript:alert(1)], [&bad;], [;;; [**nope]], and [:;;; "ts" lang=ts] x After`,
  };

  let input = $state(PRESETS.Overview);
  let showWhitespace = $state(false);
  let astView = $state<"boxes" | "json">("boxes");
  let renderView = $state<"preview" | "html">("preview");
  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  type ParseResult =
    | { type: "ok"; ast: AstNode[]; astJson: string; rendered: RenderResult }
    | { type: "syntax_error"; error: string }
    | { type: "validation_error"; error: string };

  const result = $derived.by((): ParseResult => {
    let raw: unknown;
    try {
      raw = parse(input);
    } catch (err) {
      return {
        type: "syntax_error",
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const validated = AstSchema.safeParse(raw);
    if (!validated.success) {
      return {
        type: "validation_error",
        error: z.prettifyError(validated.error),
      };
    }

    return {
      type: "ok",
      ast: validated.data,
      astJson: JSON.stringify(validated.data, null, 2),
      rendered: renderer.render(validated.data),
    };
  });

  function loadPreset(event: Event): void {
    const select = event.currentTarget as HTMLSelectElement;
    if (Object.hasOwn(PRESETS, select.value)) {
      input = PRESETS[select.value];
    }
  }

  $effect(() => {
    return () => {
      if (copyTimer != null) clearTimeout(copyTimer);
    };
  });

  async function copyAstJson(): Promise<void> {
    if (result.type !== "ok") return;
    try {
      await navigator.clipboard.writeText(result.astJson);
      copied = true;
      if (copyTimer != null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied = false;
        copyTimer = null;
      }, 1200);
    } catch {
      copied = false;
    }
  }
</script>

<div class="shell">
  <header class="topbar">
    <div class="brand">
      <h1>yamd</h1>
      <span class="subtitle">Playground</span>
    </div>
    <div class="controls">
      <a class="docs-link" href="./docs/">Docs</a>
      <select aria-label="Load sample" onchange={loadPreset}>
        {#each Object.keys(PRESETS) as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
      <button type="button" onclick={copyAstJson} disabled={result.type !== "ok"}>
        {copied ? "Copied" : "Copy AST JSON"}
      </button>
    </div>
  </header>

  <main class="panes">
    <section class="pane">
      <div class="pane-header">
        <div class="header-left">
          <span>Input</span>
          <span class="meta">Tab / Shift+Tab · {input.length} chars</span>
        </div>
        <button
          type="button"
          class={["toggle-btn", { active: showWhitespace }]}
          aria-pressed={showWhitespace}
          onclick={() => (showWhitespace = !showWhitespace)}
        >
          Whitespace
        </button>
      </div>
      <CodeEditor bind:value={input} {showWhitespace} />
    </section>

    <section class="pane">
      <div class="pane-header">
        <div class="header-left">
          <span>AST</span>
          {#if result.type === "ok"}
            <span class="meta">{result.ast.length} node{result.ast.length === 1 ? "" : "s"}</span>
          {:else if result.type === "validation_error"}
            <span class="meta error-label">Invalid AST</span>
          {:else if result.type === "syntax_error"}
            <span class="meta error-label">Parse error</span>
          {:else}
            {assertNever(result)}
          {/if}
        </div>
        <div class="segmented" role="group" aria-label="AST view mode">
          <button
            type="button"
            class={{ active: astView === "boxes" }}
            onclick={() => (astView = "boxes")}
          >
            Boxes
          </button>
          <button
            type="button"
            class={{ active: astView === "json" }}
            onclick={() => (astView = "json")}
          >
            JSON
          </button>
        </div>
      </div>
      {#if result.type !== "ok"}
        <pre class="error-box">{result.error}</pre>
      {:else if astView === "boxes"}
        <AstBoxes nodes={result.ast} />
      {:else if astView === "json"}
        <pre class="output">{result.astJson}</pre>
      {:else}
        {assertNever(astView)}
      {/if}
    </section>

    <section class="pane">
      <div class="pane-header">
        <div class="header-left">
          <span>Rendered</span>
          {#if result.type === "ok" && result.rendered.errors.length > 0}
            <span class="meta error-label">
              {result.rendered.errors.length} error{result.rendered.errors.length === 1 ? "" : "s"}
            </span>
          {/if}
        </div>
        <div class="segmented" role="group" aria-label="Rendered view mode">
          <button
            type="button"
            class={{ active: renderView === "preview" }}
            onclick={() => (renderView = "preview")}
          >
            Preview
          </button>
          <button
            type="button"
            class={{ active: renderView === "html" }}
            onclick={() => (renderView = "html")}
          >
            HTML
          </button>
        </div>
      </div>
      {#if result.type !== "ok"}
        <pre class="error-box">{result.error}</pre>
      {:else}
        {#if renderView === "preview"}
          <div class="yamd preview">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- intentional HTML preview of renderer output -->
            {@html result.rendered.html}
          </div>
        {:else if renderView === "html"}
          <HtmlViewer code={result.rendered.html} />
        {:else}
          {assertNever(renderView)}
        {/if}
        {#if result.rendered.errors.length > 0}
          <div class="render-errors">
            <div class="render-errors-title">Render errors ({result.rendered.errors.length})</div>
            <ul>
              {#each result.rendered.errors as err, index (index)}
                <li><code>{JSON.stringify(err)}</code></li>
              {/each}
            </ul>
          </div>
        {/if}
      {/if}
    </section>
  </main>
</div>

<style>
  .shell {
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.65rem 1rem;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .brand {
    display: flex;
    align-items: baseline;
    gap: 0.55rem;
  }

  h1 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .subtitle {
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  select,
  button,
  .docs-link {
    font-family: var(--sans);
    font-size: 0.82rem;
    color: var(--text);
    background: var(--surface-subtle);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 0.35rem 0.65rem;
    cursor: pointer;
    text-decoration: none;
  }

  select:focus-visible,
  button:focus-visible,
  .docs-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .panes {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    min-height: 0;
  }

  .pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--surface);
  }

  .pane + .pane {
    border-left: 1px solid var(--border);
  }

  .pane-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.4rem 0.85rem;
    background: var(--surface-subtle);
    border-bottom: 1px solid var(--border);
    font-size: 0.78rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .header-left {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }

  .meta {
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
  }

  .error-label {
    color: var(--error-text);
  }

  .segmented {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    background: var(--surface);
  }

  .segmented button {
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 0.18rem 0.55rem;
    font-size: 0.74rem;
    color: var(--text-muted);
  }

  .segmented button + button {
    border-left: 1px solid var(--border);
  }

  .segmented button.active,
  .toggle-btn.active {
    background: var(--accent);
    color: #ffffff;
    font-weight: 600;
  }

  .toggle-btn {
    padding: 0.18rem 0.55rem;
    font-size: 0.74rem;
    color: var(--text-muted);
    background: var(--surface);
  }

  .output,
  .error-box {
    flex: 1;
    margin: 0;
    padding: 1rem;
    border: 0;
    min-height: 0;
    overflow: auto;
    font-family: var(--mono);
    font-size: 0.86rem;
    line-height: 1.55;
    tab-size: 4;
    background: var(--surface);
    color: var(--text);
  }

  .output {
    white-space: pre-wrap;
    word-break: break-word;
  }

  .error-box {
    background: var(--error-bg);
    color: var(--error-text);
    border-top: 1px solid var(--error-border);
    white-space: pre-wrap;
  }

  .preview {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 1rem 1.15rem;
    font-size: 0.94rem;
  }

  .render-errors {
    flex-shrink: 0;
    max-height: 28%;
    overflow: auto;
    padding: 0.55rem 0.85rem;
    background: var(--error-bg);
    color: var(--error-text);
    border-top: 1px solid var(--error-border);
    font-size: 0.78rem;
  }

  .render-errors-title {
    font-weight: 650;
    margin-bottom: 0.3rem;
  }

  .render-errors ul {
    margin: 0;
    padding-left: 1.15rem;
  }

  .render-errors li + li {
    margin-top: 0.2rem;
  }

  .render-errors code {
    font-family: var(--mono);
    font-size: 0.76rem;
  }

  @media (max-width: 1024px) {
    .panes {
      grid-template-columns: 1fr;
      grid-template-rows: 1fr 1fr 1fr;
    }

    .pane + .pane {
      border-left: 0;
      border-top: 1px solid var(--border);
    }
  }
</style>
