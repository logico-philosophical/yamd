<script lang="ts">
  import type { Snippet } from "svelte";

  type OutputMode = "html" | "preview";

  type OutputProp = { readonly type: "none" } | { readonly type: "html"; readonly value: string };

  type Props = {
    anchorId: string;
    titleHtml: string;
    input: string;
    output: OutputProp;
    hasNote: boolean;
    children?: Snippet;
  };

  let { anchorId, titleHtml, input, output, hasNote, children }: Props = $props();

  let outputMode: OutputMode = $state("html");
  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  async function copyInput(): Promise<void> {
    try {
      await navigator.clipboard.writeText(input);
      copied = true;
      if (copyTimer != null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied = false;
        copyTimer = null;
      }, 1500);
    } catch {
      copied = false;
    }
  }
</script>

<figure id={anchorId} class="spec-example not-content">
  <figcaption class="spec-example-header">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized yamd inline title HTML -->
    <span class="spec-example-title">{@html titleHtml}</span>
    <button
      type="button"
      class="spec-example-btn"
      onclick={() => {
        void copyInput();
      }}
      aria-label="Copy example input"
    >
      {copied ? "Copied ✓" : "Copy"}
    </button>
  </figcaption>

  {#if output.type === "html"}
    <div class="spec-example-grid">
      <div class="spec-example-pane">
        <div class="spec-example-label">
          <span>Input</span>
        </div>
        <pre><code>{input}</code></pre>
      </div>
      <div class="spec-example-pane">
        <div class="spec-example-label">
          <span>Output</span>
          <span class="spec-example-tabs" role="tablist" aria-label="Output format">
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === "html"}
              class={["spec-example-tab", { active: outputMode === "html" }]}
              onclick={() => {
                outputMode = "html";
              }}
            >
              HTML
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === "preview"}
              class={["spec-example-tab", { active: outputMode === "preview" }]}
              onclick={() => {
                outputMode = "preview";
              }}
            >
              Preview
            </button>
          </span>
        </div>
        {#if outputMode === "html"}
          <pre><code>{output.value}</code></pre>
        {:else}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- verified spec output HTML -->
          <div class="spec-example-preview">{@html output.value}</div>
        {/if}
      </div>
    </div>
  {:else}
    <div class="spec-example-single">
      <div class="spec-example-pane">
        <div class="spec-example-label">
          <span>Input</span>
        </div>
        <pre><code>{input}</code></pre>
      </div>
    </div>
  {/if}

  {#if hasNote && children != null}
    <div class="spec-example-note">
      {@render children()}
    </div>
  {/if}
</figure>

<style>
  figure.spec-example {
    margin: 1.25rem 0;
    scroll-margin-top: calc(var(--sl-nav-height, 3.5rem) + 1rem);
    border: 1px solid var(--sl-color-hairline-shade);
    border-radius: 0.5rem;
    overflow: hidden;
    background: var(--sl-color-bg-nav);
    color: var(--sl-color-text);
  }

  figure.spec-example:target {
    border-color: var(--sl-color-accent);
  }

  figcaption.spec-example-header {
    margin: 0;
    padding: 0.5rem 0.9rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.4;
    color: var(--sl-color-white);
    background: var(--sl-color-gray-6);
    border-bottom: 1px solid var(--sl-color-hairline-shade);
  }

  .spec-example-title {
    min-width: 0;
  }

  .spec-example-title :global(code) {
    font-family: var(--sl-font-mono);
    font-size: 0.85em;
    font-weight: 500;
    padding: 0.1em 0.35em;
    border-radius: 0.25rem;
    background: var(--sl-color-bg-inline-code);
  }

  .spec-example-btn {
    flex-shrink: 0;
    margin: 0;
    padding: 0.2rem 0.55rem;
    border: 1px solid var(--sl-color-hairline-shade);
    border-radius: 0.3rem;
    background: var(--sl-color-bg);
    color: var(--sl-color-gray-2);
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.3;
    cursor: pointer;
  }

  .spec-example-btn:hover {
    color: var(--sl-color-white);
    border-color: var(--sl-color-gray-3);
  }

  .spec-example-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }

  .spec-example-single {
    display: block;
  }

  .spec-example-pane {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .spec-example-grid .spec-example-pane + .spec-example-pane {
    border-left: 1px solid var(--sl-color-hairline-shade);
  }

  .spec-example-label {
    min-height: 2rem;
    padding: 0.25rem 0.9rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--sl-color-gray-3);
    border-bottom: 1px solid var(--sl-color-hairline-light);
  }

  .spec-example-tabs {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
  }

  .spec-example-tab {
    margin: 0;
    padding: 0.1rem 0.45rem;
    border: 1px solid transparent;
    border-radius: 0.25rem;
    background: transparent;
    color: var(--sl-color-gray-3);
    font-family: inherit;
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    line-height: 1.3;
    cursor: pointer;
  }

  .spec-example-tab:hover {
    color: var(--sl-color-white);
  }

  .spec-example-tab.active {
    background: var(--sl-color-bg);
    border-color: var(--sl-color-hairline-shade);
    color: var(--sl-color-accent-high);
  }

  .spec-example-pane pre {
    margin: 0;
    padding: 0.75rem 0.9rem;
    border: 0;
    border-radius: 0;
    background: transparent;
    overflow-x: auto;
    flex: 1;
    line-height: 1.5;
  }

  .spec-example-pane pre code {
    font-family: var(--sl-font-mono);
    font-size: 0.84rem;
    line-height: 1.5;
    white-space: pre;
    background: transparent;
    padding: 0;
    color: var(--sl-color-text);
  }

  .spec-example-preview {
    padding: 0.75rem 0.9rem;
    font-size: 0.9rem;
    line-height: 1.55;
    overflow-x: auto;
    flex: 1;
  }

  .spec-example-preview :global(p) {
    margin: 0.5rem 0;
  }

  .spec-example-preview > :global(:first-child) {
    margin-top: 0;
  }

  .spec-example-preview > :global(:last-child) {
    margin-bottom: 0;
  }

  .spec-example-preview :global(code) {
    font-family: var(--sl-font-mono);
    font-size: 0.85em;
    padding: 0.1em 0.35em;
    border-radius: 0.25rem;
    background: var(--sl-color-bg-inline-code);
  }

  .spec-example-preview :global(pre) {
    margin: 0.5rem 0;
    padding: 0.6rem 0.75rem;
    border-radius: 0.35rem;
    background: var(--sl-color-gray-6);
    border: 1px solid var(--sl-color-hairline-shade);
    overflow-x: auto;
  }

  .spec-example-preview :global(pre code) {
    background: transparent;
    padding: 0;
    white-space: pre;
  }

  .spec-example-preview :global(blockquote) {
    margin: 0.5rem 0;
    padding-inline-start: 0.85rem;
    border-inline-start: 2px solid var(--sl-color-gray-4);
    color: var(--sl-color-gray-2);
  }

  .spec-example-preview :global(blockquote.yamd-bq-info) {
    border-inline-start-color: var(--sl-color-blue);
    background: var(--sl-color-blue-low);
    color: var(--sl-color-text);
    padding: 0.35rem 0.75rem;
    border-radius: 0 0.3rem 0.3rem 0;
  }

  .spec-example-preview :global(blockquote.yamd-bq-warn) {
    border-inline-start-color: var(--sl-color-orange);
    background: var(--sl-color-orange-low);
    color: var(--sl-color-text);
    padding: 0.35rem 0.75rem;
    border-radius: 0 0.3rem 0.3rem 0;
  }

  .spec-example-preview :global(ul),
  .spec-example-preview :global(ol) {
    margin: 0.5rem 0;
    padding-inline-start: 1.35rem;
  }

  .spec-example-preview :global(li > p) {
    margin: 0.25rem 0;
  }

  .spec-example-preview :global(table) {
    margin: 0.5rem 0;
    border-collapse: collapse;
    font-size: 0.85rem;
  }

  .spec-example-preview :global(caption) {
    caption-side: top;
    text-align: left;
    font-size: 0.82rem;
    color: var(--sl-color-gray-2);
    margin-bottom: 0.3rem;
  }

  .spec-example-preview :global(td),
  .spec-example-preview :global(th) {
    border: 1px solid var(--sl-color-hairline-shade);
    padding: 0.3rem 0.55rem;
  }

  .spec-example-preview :global(td > p) {
    margin: 0;
  }

  .spec-example-preview :global(.yamd-error) {
    display: inline-block;
    padding: 0.1em 0.45em;
    border-radius: 4px;
    font-family: var(--sl-font-mono);
    font-size: 0.82em;
    background: var(--sl-color-red-low);
    color: var(--sl-color-red-high);
    border: 1px solid var(--sl-color-red);
  }

  .spec-example-note {
    padding: 0.6rem 0.9rem;
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--sl-color-gray-2);
    background: var(--sl-color-bg);
    border-top: 1px solid var(--sl-color-hairline-shade);
  }

  .spec-example-note :global(astro-slot) {
    display: contents;
  }

  .spec-example-note :global(p) {
    margin: 0.4rem 0;
  }

  .spec-example-note :global(p:first-child) {
    margin-top: 0;
  }

  .spec-example-note :global(p:last-child) {
    margin-bottom: 0;
  }

  .spec-example-note :global(code) {
    font-family: var(--sl-font-mono);
    font-size: 0.85em;
    padding: 0.1em 0.35em;
    border-radius: 0.25rem;
    background: var(--sl-color-bg-inline-code);
    color: var(--sl-color-text);
  }

  @media (max-width: 50rem) {
    .spec-example-grid {
      grid-template-columns: 1fr;
    }

    .spec-example-grid .spec-example-pane + .spec-example-pane {
      border-left: 0;
      border-top: 1px solid var(--sl-color-hairline-shade);
    }
  }
</style>
