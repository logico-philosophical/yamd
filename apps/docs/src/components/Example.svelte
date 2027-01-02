<script lang="ts">
  import type { Snippet } from "svelte";

  type OutputMode = "html" | "preview";

  type OutputProp =
    | { readonly type: "none" }
    | { readonly type: "html"; readonly value: string };

  type Props = {
    titleHtml: string;
    input: string;
    output: OutputProp;
    hasNote: boolean;
    children?: Snippet;
  };

  let { titleHtml, input, output, hasNote, children }: Props = $props();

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

<figure class="spec-example">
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
        <div class="spec-example-label">Input</div>
        <pre><code>{input}</code></pre>
      </div>
      <div class="spec-example-pane">
        <div class="spec-example-label spec-example-label-row">
          <span>Output</span>
          <span class="spec-example-tabs" role="tablist" aria-label="Output format">
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === "html"}
              class="spec-example-tab"
              class:active={outputMode === "html"}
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
              class="spec-example-tab"
              class:active={outputMode === "preview"}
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
        <div class="spec-example-label">Input</div>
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
