# yamd User Guide

This guide walks through writing documents in **yamd** and extending the renderer with your own tags.

## 1. Paragraphs & Line Breaks

Write plain text normally. Separate paragraphs with one or more blank lines:

```text
First paragraph.

Second paragraph.
```

Single line breaks stay inside the same paragraph (just like Markdown and HTML). To insert an explicit `<br>`, use `[\]` or `[br]`:

```text
Line one[\]
Line two
```

## 2. Tags: Inline Formatting

Wrap text with `[name content]`:

```text
[*italic], [**bold], [***bold italic], [u underline], [s strike],
x[sup 2], H[sub 2]O, [;inline code], ["double quotes], ['single quotes],
[&nabla], [~example.com].
```

### Separators
- **Symbol tags** (`*`, `**`, `;`, `=`, `>`, `"`, `$`, …) don't need a space before text, though a single optional space or dot is consumed if you add one:
  - `[**hello]` and `[** hello]` and `[**.hello]` all produce bold `"hello"`.
- **Word tags** (`u`, `s`, `sup`, `code`, `h1`, …) take a space or dot before their content:
  - `[u hello]` or `[u.hello]`.
- Extra spaces or dots stay in the content (`[**  hello]` keeps one leading space).

### Symbol & Word Counterparts
Every symbol tag has an alphanumeric alias that does the exact same thing—use whichever reads better:

| Symbol | Word | Result |
|---|---|---|
| `[*]` | `[i]` | `<i>…</i>` |
| `[**]` | `[b]` | `<b>…</b>` |
| `[***]` | `[bi]` | `<b><i>…</i></b>` |
| `[\]` | `[br]` | `<br>` |
| `[;]` | `[code]` | `<code>…</code>` |
| `["]` | `[q]` | `“…”` |
| `[']` | `[sq]` | `‘…’` |
| `[&]` | `[entity]` | `&…;` (validated HTML entity) |
| `[~]` | `[link]` | `<a href="…">…</a>` (safe bare URL) |
| `[$]` *(adapter)* | `[math]` | Inline math (via injected `MathAdapter`) |
| `[=]` … `[======]` | `[h1]` … `[h6]` | `<h1>` … `<h6>` |
| `[>]` | `[quote]` | `<blockquote>…</blockquote>` |
| `[;;]` | `[pre]` | `<pre><code>…</code></pre>` |
| `[;;;]` *(adapter)* | `[hl]` | Highlighted code block (via injected `HighlightAdapter`) |
| `[$$]` *(adapter)* | `[dmath]` | Display math (via injected `MathAdapter`) |

Minor HTML tags without symbols: `[p]`, `[u]`, `[s]`, `[sup]`, `[sub]`, `[hr]`, `[img]`, `[ul]`, `[ol]`, `[table]`.

## 3. Lists, Tables & Slots (`[+]`, `[++]`, `[:name]`)

Multi-item elements use **positional slot prefixes** (`[+]`, `[++]`, …) or **positional slot blocks** (`[@+]`, `[@++]`, …), and **named slots** (`[:name]` / `[@:name]`):

### Lists (`[@ul]` / `[@ol]`)
```text
[@ul]
  [+] First item
  [+] Second item
    [@ol]
      [+] Nested item 1
      [+] Nested item 2
```

### Tables (`[@table]`)
Write tables compactly (LaTeX-style) or multi-line, with `[:caption]` at either the top or bottom:

```text
[@table]
  a [+] b [++]
  c [+] d
  [:caption] Simple [*table]
```

```text
[@table]
  [++]
    [+] aaaa
    [+] bbbb

    still bbbb
  [++]
    [+] cccc
    [+] dddd
```

## 4. Blocks (`[@...]`) vs. Inline (`[...]`)

Any tag can be written in **inline** form (`[...]`) or **block** form (`[@...]`). They evaluate identically—pick whichever is cleaner to read.

### Same-line block
```text
[@=] Document Title
[@>] A short one-line quote.
Hello [@**] bold until end of line
```

### Indented block
Put nothing after the closing `]` (except optional spaces/tabs), then indent the body on the next lines:

```text
[@>]
  First paragraph inside the quote.

  Second paragraph inside the quote.

Back outside the quote.
```

> **Tabs vs. spaces:** Pick either spaces or tabs for indentation within a block—mixing tabs and spaces at the same indentation prefix is strictly rejected so indentation never silently shifts.

## 4. Zero Escaping & Literal Text

In yamd, `\` is **never** an escape character. Writing `\[**hi]` renders a literal `\` followed by bold **hi**.

Instead, yamd gives you three clean ways to write literal text:

### A. Inline Literals (Backticks)
Wrap literal text in backticks. Backticks emit plain text (never `<code>`), so they work inside prose, code, math, or quotes:

```text
Use `[**bold]` for bold text.
```

Need a literal backtick inside? Use a longer backtick run—a single space on each side is trimmed automatically when closed:

```text
Wrap with `` ` `` to show a backtick.
```

### B. Raw Literal Blocks (`:::`)
Use `:::` followed by an indented body to disable all markup until dedent:

```text
[@;;;] :::
  function greet(name) {
    return `[**hello] ${name}`;
  }
```

Standalone `:::` is transparent (it doesn't wrap in `<pre>` on its own), so you only get `<pre><code>` when you pair it with `[@;;]` (styled) or `[@;;;]` (raw/highlighted).

### C. Guttered Literal Blocks (`:::|`)
Need leading spaces, ASCII art, or exact blank lines? Add `|` to anchor each line with a visible gutter (`| ` for content, bare `|` for empty lines):

```text
[@;;;] :::|
  |   *
  |  ***
  | *****
```

## 5. Level Escalation (`[<...>]`, `:::<`, `:::|<`)

Need literal `[` and `]` inside a tag—or want to mix markup back into a literal block? Add `<` to raise the delimiter level:

### Inside tags
```text
[<**This contains literal [brackets] safely>]
[<<**Even [<level 1>] stays literal here>>]
```

### Inside literal blocks (`:::<` and `:::|<`)
Adding `<` to `:::` disables level-0 markup (`[...]`, backticks, nested `:::`) while allowing `[<...>]` tags at or above that level:

```text
[@;;] :::<
  const x = arr[0]; // [0] is literal
  [<**const>] y = 1; // bolded inside the code block
```

With gutters (`:::|<`), you can even open nested indented blocks cleanly:

```text
:::|<
  | [<@>.>]
  |   Nested quote inside a guttered literal block
  | back to gutter text
```

## 6. Math (KaTeX)

Use `[$...]` for inline math and `[$$...]` for display math:

```text
Euler's identity is [$e^{i\pi} + 1 = 0].

[$$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}]
```

Because `\` is never an escape character in yamd, LaTeX commands like `\frac`, `\sqrt`, and `\pi` work verbatim with no double-backslashes.

## 7. Defining Your Own Tags

The renderer starts with zero built-in elements. Standard tags and custom tags use the exact same `renderer.define(...)` API:

```ts
import { createRenderer, escapeHtml, registerDefaultTags, renderOk } from "yamd";

const renderer = registerDefaultTags(createRenderer())
  .define(["!", "note"], {
    type: "leaf",
    accepts: "blocks",
    emits: "block",
    render: (html) => renderOk(`<aside class="note">${html}</aside>`),
  })
  .define("#", {
    type: "leaf",
    accepts: "plain",
    emits: "inline",
    render: (text) => renderOk(`<span class="tag">#${escapeHtml(text)}</span>`),
  });
```

Symbols like `#`, `!`, `?`, `%`, `^`, `-`, and `_` are intentionally unassigned by default so you can bind them to whatever fits your project.

### Element Kinds
Every tag declares what it **`accepts`** and what it **`emits`**:

- `accepts: "plain"` — receives raw, unescaped plain text (rejects inline/block HTML children).
- `accepts: "inline"` — receives inline HTML (rejects block children).
- `accepts: "blocks"` — receives block HTML, with blank-line auto-paragraphs via the registered `p` tag.
- `emits: "plain"` — outputs raw unescaped text (usable anywhere, even inside `"plain"` parents like `[;;;]`).
- `emits: "inline"` — outputs inline HTML (usable in `"inline"` and `"blocks"`).
- `emits: "block"` — outputs block HTML (usable only in `"blocks"`, automatically splits surrounding paragraphs).

### Error Handling
Unknown tags or invalid nesting (e.g. putting a block `[>...]` inside inline `[**...]`) never crash the render. `renderer.render(ast)` returns `{ html, errors }` and emits a visible placeholder (customizable via `createRenderer({ onError })`).
