<script lang="ts">
  import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
  import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
  import { bracketMatching, indentUnit } from "@codemirror/language";
  import { Compartment, EditorState } from "@codemirror/state";
  import {
    drawSelection,
    EditorView,
    highlightActiveLine,
    highlightActiveLineGutter,
    highlightWhitespace,
    keymap,
    lineNumbers,
    placeholder,
  } from "@codemirror/view";
  import { onMount } from "svelte";
  import { yamdHighlighting } from "yamd/codemirror";

  let {
    value = $bindable(""),
    showWhitespace = false,
  }: { value: string; showWhitespace?: boolean } = $props();

  let host: HTMLDivElement | null = null;
  let view: EditorView | null = null;
  const whitespaceCompartment = new Compartment();

  const editorTheme = EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: "var(--surface)",
      color: "var(--text)",
      fontFamily: "var(--mono)",
      fontSize: "0.86rem",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "var(--mono)",
      lineHeight: "1.55",
    },
    ".cm-content": {
      padding: "0.85rem 0",
      caretColor: "var(--accent)",
      tabSize: "4",
    },
    ".cm-line": {
      padding: "0 0.9rem",
    },
    ".cm-gutters": {
      backgroundColor: "var(--surface-subtle)",
      color: "var(--text-muted)",
      borderRight: "1px solid var(--border)",
      userSelect: "none",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      padding: "0 0.65rem 0 0.5rem",
      minWidth: "2.4rem",
    },
    ".cm-activeLine": {
      backgroundColor: "var(--active-line)",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "var(--active-line)",
      color: "var(--text)",
    },
    ".cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, ::selection":
      {
        backgroundColor: "var(--selection)",
      },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "var(--accent)",
    },
    "&.cm-focused": {
      outline: "none",
    },
    ".cm-matchingBracket": {
      backgroundColor: "var(--match-bracket-bg)",
      outline: "1px solid var(--match-bracket-border)",
      borderRadius: "2px",
    },
    ".cm-nonmatchingBracket": {
      backgroundColor: "var(--error-bg)",
      outline: "1px solid var(--error-border)",
      borderRadius: "2px",
    },
    ".cm-placeholder": {
      color: "var(--text-muted)",
    },
    ".cm-highlightSpace": {
      backgroundImage: "radial-gradient(circle at 50% 55%, var(--text-muted) 18%, transparent 20%)",
      opacity: "0.55",
    },
    ".cm-highlightTab": {
      backgroundImage: "none",
      boxShadow: "inset 0 -1px 0 var(--accent)",
    },
  });

  onMount(() => {
    if (host == null) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        bracketMatching(),
        closeBrackets(),
        EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["[", "(", "{"] } }]),
        indentUnit.of("  "),
        yamdHighlighting,
        EditorView.lineWrapping,
        whitespaceCompartment.of(showWhitespace ? highlightWhitespace() : []),
        placeholder("Type yamd markup here..."),
        keymap.of([...closeBracketsKeymap, indentWithTab, ...defaultKeymap, ...historyKeymap]),
        editorTheme,
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          const next = update.state.doc.toString();
          if (next !== value) value = next;
        }),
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
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  });

  $effect(() => {
    if (view == null) return;
    view.dispatch({
      effects: whitespaceCompartment.reconfigure(showWhitespace ? highlightWhitespace() : []),
    });
  });
</script>

<div class="editor-host" bind:this={host}></div>

<style>
  .editor-host {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
</style>
