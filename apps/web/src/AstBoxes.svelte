<script lang="ts">
  import type { AstNode, Attr, Slot, SlotBody } from "@yamd/parser/ast";
  import { assertNever } from "@yamd/utils";

  let { nodes }: { nodes: readonly AstNode[] } = $props();

  type TextPart =
    | { type: "text"; value: string }
    | { type: "space" }
    | { type: "tab" }
    | { type: "eol"; label: string; title: string };

  function tokenizeExact(value: string): TextPart[] {
    const parts: TextPart[] = [];
    let buffer = "";

    function flushBuffer(): void {
      if (buffer) {
        parts.push({ type: "text", value: buffer });
        buffer = "";
      }
    }

    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (ch === " ") {
        flushBuffer();
        parts.push({ type: "space" });
      } else if (ch === "\t") {
        flushBuffer();
        parts.push({ type: "tab" });
      } else if (ch === "\r" && value[i + 1] === "\n") {
        flushBuffer();
        parts.push({ type: "eol", label: "␍↵", title: "CRLF (\\r\\n)" });
        i++;
      } else if (ch === "\n") {
        flushBuffer();
        parts.push({ type: "eol", label: "↵", title: "LF (\\n)" });
      } else if (ch === "\r") {
        flushBuffer();
        parts.push({ type: "eol", label: "␍", title: "CR (\\r)" });
      } else {
        buffer += ch;
      }
    }

    flushBuffer();
    return parts;
  }
</script>

{#snippet exactText(value: string)}
  <!-- prettier-ignore -->
  <div class="exact-text">{#if value.length === 0}<span class="empty-token">∅ empty</span>{:else}{#each tokenizeExact(value) as part, index (index)}{#if part.type === "text"}<span>{part.value}</span>{:else if part.type === "space"}<span class="ws ws-space" title="Space">·</span>{:else if part.type === "tab"}<span class="ws ws-tab" title="Tab (\t)">⇥</span>{:else if part.type === "eol"}<span class="ws ws-eol" title={part.title}>{part.label}</span><br />{:else}{assertNever(part)}{/if}{/each}{/if}</div>
{/snippet}

{#snippet attrList(attrs: readonly Attr[])}
  {#if attrs.length > 0}
    <span class="attrs">
      {#each attrs as attr, idx (idx)}
        {#if attr.type === "flag"}
          <span class="attr attr-flag">{attr.name}</span>
        {:else if attr.type === "value"}
          <span class="attr attr-value">={JSON.stringify(attr.value)}</span>
        {:else if attr.type === "kv"}
          <span class="attr attr-kv">
            <span class="attr-key">{attr.key}</span>={JSON.stringify(attr.value)}
          </span>
        {:else}
          {assertNever(attr)}
        {/if}
      {/each}
    </span>
  {/if}
{/snippet}

{#snippet slotView(named: Record<string, Slot[]>, body: SlotBody)}
  {#if Object.keys(named).length > 0}
    <div class="named-slots">
      {#each Object.entries(named) as [slotName, entries] (slotName)}
        {#each entries as entry, idx (idx)}
          <div class="node node-named-slot">
            <div class="node-header">
              <span class="badge badge-slot">@{slotName}</span>
              {@render attrList(entry.attrs)}
              {#if entries.length > 1}
                <span class="len">#{idx}</span>
              {/if}
            </div>
            <div class="children">
              {@render slotView(entry.named, entry.body)}
            </div>
          </div>
        {/each}
      {/each}
    </div>
  {/if}
  {#if body.type === "leaf"}
    {@render nodeList(body.children)}
  {:else if body.type === "list"}
    <div class="slot-list">
      {#each body.items as item, idx (idx)}
        <div class="node node-slot-item">
          <div class="node-header">
            <span class="badge badge-slot-item">{"+".repeat(body.dimension)} [{idx}]</span>
            {@render attrList(item.attrs)}
          </div>
          <div class="children">
            {@render slotView(item.named, item.body)}
          </div>
        </div>
      {/each}
    </div>
  {:else}
    {assertNever(body)}
  {/if}
{/snippet}

{#snippet nodeList(list: readonly AstNode[])}
  {#if list.length === 0}
    <div class="empty-children">∅ no children</div>
  {:else}
    <div class="node-list">
      {#each list as node, index (index)}
        {#if node.type === "text"}
          <div class="node node-text">
            <div class="node-header">
              <span class="badge badge-text">text</span>
              <span class="len">{node.value.length}</span>
            </div>
            {@render exactText(node.value)}
          </div>
        {:else if node.type === "inline_literal"}
          <div class="node node-inline-literal">
            <div class="node-header">
              <span class="badge badge-inline-literal">inline_literal</span>
              <span class="len">{node.value.length}</span>
            </div>
            {@render exactText(node.value)}
          </div>
        {:else if node.type === "tag"}
          <div class="node node-tag">
            <div class="node-header">
              <span class="badge badge-tag">tag</span>
              {#if node.name === ""}
                <span class="name name-empty">∅</span>
              {:else}
                <span class="name">{node.name}</span>
              {/if}
              {@render attrList(node.attrs)}
            </div>
            <div class="children">
              {@render slotView(node.named, node.body)}
            </div>
          </div>
        {:else if node.type === "block"}
          <div class="node node-block">
            <div class="node-header">
              <span class="badge badge-block">block</span>
              {#if node.name === ""}
                <span class="name name-empty">∅</span>
              {:else}
                <span class="name">{node.name}</span>
              {/if}
              {@render attrList(node.attrs)}
            </div>
            <div class="children">
              {@render slotView(node.named, node.body)}
            </div>
          </div>
        {:else if node.type === "literal_block"}
          <div class="node node-literal-block">
            <div class="node-header">
              <span class="badge badge-literal-block">literal_block</span>
            </div>
            <div class="children">
              {@render nodeList(node.children)}
            </div>
          </div>
        {:else}
          {assertNever(node)}
        {/if}
      {/each}
    </div>
  {/if}
{/snippet}

<div class="ast-boxes">
  {#if nodes.length === 0}
    <div class="empty-root">∅ empty document</div>
  {:else}
    {@render nodeList(nodes)}
  {/if}
</div>

<style>
  .ast-boxes {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0.75rem;
    font-family: var(--mono);
    font-size: 0.82rem;
    background: var(--surface);
  }

  .node-list {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .node {
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 0.45rem 0.55rem;
    background: var(--surface);
  }

  .node-text {
    border-color: color-mix(in srgb, var(--border) 90%, var(--text) 10%);
    background: var(--surface-subtle);
  }

  .node-inline-literal {
    border-color: #d97706;
    background: color-mix(in srgb, #d97706 7%, var(--surface));
  }

  .node-tag {
    border-color: #2563eb;
    background: color-mix(in srgb, #2563eb 6%, var(--surface));
  }

  .node-block {
    border-color: #7c3aed;
    background: color-mix(in srgb, #7c3aed 6%, var(--surface));
  }

  .node-literal-block {
    border-color: #0d9488;
    background: color-mix(in srgb, #0d9488 6%, var(--surface));
  }

  .named-slots,
  .slot-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .named-slots {
    margin-bottom: 0.45rem;
  }

  .node-named-slot {
    border-color: #db2777;
    background: color-mix(in srgb, #db2777 6%, var(--surface));
  }

  .node-slot-item {
    border-color: #059669;
    background: color-mix(in srgb, #059669 6%, var(--surface));
  }

  .badge-slot {
    background: color-mix(in srgb, #db2777 18%, transparent);
    color: #be185d;
  }

  .badge-slot-item {
    background: color-mix(in srgb, #059669 18%, transparent);
    color: #047857;
  }

  .node-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.3rem;
  }

  .attrs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .attr {
    font-size: 0.72rem;
    padding: 0.04rem 0.32rem;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--surface-subtle);
    color: var(--text);
  }

  .attr-key {
    font-weight: 650;
  }

  .badge {
    font-size: 0.7rem;
    font-weight: 650;
    padding: 0.08rem 0.38rem;
    border-radius: 4px;
    line-height: 1.3;
  }

  .badge-text {
    background: color-mix(in srgb, var(--text-muted) 18%, transparent);
    color: var(--text-muted);
  }

  .badge-inline-literal {
    background: color-mix(in srgb, #d97706 20%, transparent);
    color: #b45309;
  }

  .badge-tag {
    background: color-mix(in srgb, #2563eb 18%, transparent);
    color: #1d4ed8;
  }

  .badge-block {
    background: color-mix(in srgb, #7c3aed 18%, transparent);
    color: #6d28d9;
  }

  .badge-literal-block {
    background: color-mix(in srgb, #0d9488 18%, transparent);
    color: #0f766e;
  }

  @media (prefers-color-scheme: dark) {
    .badge-inline-literal {
      color: #fbbf24;
    }

    .badge-tag {
      color: #60a5fa;
    }

    .badge-block {
      color: #c4b5fd;
    }

    .badge-literal-block {
      color: #5eead4;
    }

    .badge-slot {
      color: #f472b6;
    }

    .badge-slot-item {
      color: #34d399;
    }
  }

  .name {
    font-weight: 700;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 0.04rem 0.35rem;
    line-height: 1.3;
  }

  .name-empty {
    font-weight: 400;
    color: var(--text-muted);
  }

  .len {
    margin-left: auto;
    font-size: 0.7rem;
    color: var(--text-muted);
  }

  .children {
    padding-left: 0.35rem;
  }

  .exact-text {
    white-space: pre;
    overflow-x: auto;
    line-height: 1.55;
    padding: 0.25rem 0.4rem;
    border-radius: 4px;
    background: var(--surface);
    border: 1px dashed var(--border);
    color: var(--text);
  }

  .ws {
    user-select: text;
  }

  .ws-space {
    color: color-mix(in srgb, var(--accent) 65%, var(--text-muted));
  }

  .ws-tab {
    display: inline-block;
    min-width: 2ch;
    text-align: center;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
    font-size: 0.75rem;
  }

  .ws-eol {
    display: inline-block;
    margin-left: 1px;
    padding: 0 0.2rem;
    border-radius: 3px;
    background: color-mix(in srgb, var(--text-muted) 16%, transparent);
    color: var(--text-muted);
    font-size: 0.7rem;
  }

  .empty-token,
  .empty-children,
  .empty-root {
    font-style: italic;
    color: var(--text-muted);
    font-size: 0.78rem;
  }
</style>
