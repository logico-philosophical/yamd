<script lang="ts">
  import { html } from "@codemirror/lang-html";
  import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
  import { EditorState } from "@codemirror/state";
  import { EditorView } from "@codemirror/view";
  import { tags } from "@lezer/highlight";
  import { onMount } from "svelte";

  let { code }: { code: string } = $props();

  let host: HTMLDivElement | null = null;
  let view: EditorView | null = null;

  const htmlHighlight = HighlightStyle.define([
    { tag: tags.angleBracket, color: "var(--hl-bracket)" },
    { tag: tags.tagName, color: "var(--hl-tag)", fontWeight: "600" },
    { tag: tags.attributeName, color: "var(--hl-attr)" },
    { tag: tags.attributeValue, color: "var(--hl-string)" },
    { tag: tags.string, color: "var(--hl-string)" },
    { tag: tags.comment, color: "var(--hl-comment)", fontStyle: "italic" },
    { tag: [tags.character, tags.atom, tags.special(tags.string)], color: "var(--hl-atom)" },
  ]);

  const viewerTheme = EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: "var(--surface)",
      color: "var(--text)",
      fontFamily: "var(--mono)",
      fontSize: "0.85rem",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "var(--mono)",
      lineHeight: "1.55",
    },
    ".cm-content": {
      padding: "0.9rem 1rem",
    },
    ".cm-line": {
      padding: "0",
    },
    ".cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, ::selection":
      {
        backgroundColor: "var(--selection)",
      },
    "&.cm-focused": {
      outline: "none",
    },
  });

  onMount(() => {
    if (host == null) return;

    const state = EditorState.create({
      doc: code,
      extensions: [
        html(),
        syntaxHighlighting(htmlHighlight),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.lineWrapping,
        viewerTheme,
      ],
    });

    view = new EditorView({ state, parent: host });
    return () => {
      view?.destroy();
      view = null;
    };
  });

  $effect(() => {
    if (view == null) return;
    const current = view.state.doc.toString();
    if (code !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: code },
      });
    }
  });
</script>

<div class="viewer-host" bind:this={host}></div>

<style>
  .viewer-host {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
</style>
