import { parse } from "@yamd/parser";
import { describe, expect, it } from "vitest";
import {
  createRenderer,
  defaultOnError,
  escapeHtml,
  renderComponent,
  renderElement,
  renderError,
  renderNodesToHtml,
  renderOk,
  type ElementDef,
  type EvaluatedListBody,
  type RenderError,
  type Renderer,
} from "./render.ts";

function createTestRenderer(onError?: (error: RenderError) => string): Renderer {
  return createRenderer(onError != null ? { onError } : {})
    .define("p", {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<p>${s}</p>`),
    })
    .define(">", {
      type: "leaf",
      accepts: "blocks",
      emits: "block",
      render: (s) => renderOk(`<blockquote>${s}</blockquote>`),
    })
    .define("**", {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<b>${s}</b>`),
    })
    .define("=", {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h1>${s}</h1>`),
    })
    .define(";;", {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<pre><code>${s}</code></pre>`),
    })
    .define(";;;", {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      render: (s) => renderOk(`<pre class="hl"><code>${escapeHtml(s)}</code></pre>`),
    })
    .define("$", {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: (s) => renderOk(`<span class="math">${escapeHtml(s)}</span>`),
    })
    .define("$$", {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      render: (s) => renderOk(`<div class="math">${escapeHtml(s)}</div>`),
    })
    .define('"', {
      type: "leaf",
      accepts: "plain",
      emits: "plain",
      render: (s) => renderOk(`“${s}”`),
    })
    .define(["\\", "br"], {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: () => renderOk("<br>"),
    });
}

function renderSource(input: string, renderer: Renderer = createTestRenderer()) {
  return renderer.render(parse(input));
}

function expectOk(
  input: string,
  expectedHtml: string,
  renderer: Renderer = createTestRenderer(),
): void {
  const result = renderSource(input, renderer);
  expect(result.errors).toEqual([]);
  expect(result.html).toBe(expectedHtml);
}

describe("renderer registration API", () => {
  it("starts with zero built-in tags and only registers tags via define()", () => {
    const empty = createRenderer();
    expect(empty.has("p")).toBe(false);
    expect(empty.has("**")).toBe(false);

    const res = renderSource("[**hi]", empty);
    expect(res.errors).toEqual([
      { type: "unknown_element", name: "**", nodeType: "tag", parentAccepts: "blocks" },
      { type: "missing_paragraph_def" },
    ]);

    empty
      .define("p", {
        type: "leaf",
        accepts: "inline",
        emits: "block",
        render: (s) => renderOk(`<p>${s}</p>`),
      })
      .define(["**", "b"], {
        type: "leaf",
        accepts: "inline",
        emits: "inline",
        render: (s) => renderOk(`<b>${s}</b>`),
      });

    expect(empty.has("p")).toBe(true);
    expect(empty.has("**")).toBe(true);
    expect(empty.has("b")).toBe(true);
    expectOk("[**hi] [b there]", "<p><b>hi</b> <b>there</b></p>", empty);
  });

  it("snapshots definitions passed to define() so later mutations cannot bypass the API", () => {
    const def: ElementDef = {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<em>${s}</em>`),
    };
    const r = createRenderer()
      .define("p", {
        type: "leaf",
        accepts: "inline",
        emits: "block",
        render: (s) => renderOk(`<p>${s}</p>`),
      })
      .define("em", def);
    def.render = () => renderOk("MUTATED");
    expectOk("[em safe]", "<p><em>safe</em></p>", r);
  });

  it("allows overriding a registered tag through define()", () => {
    const r = createTestRenderer().define("p", {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<div class="para">${s}</div>`),
    });
    expectOk("one\n\ntwo", '<div class="para">one</div><div class="para">two</div>', r);
  });
});

describe("auto-paragraphs & single newlines", () => {
  it("splits paragraphs on blank lines", () => {
    expectOk("a\n\nb", "<p>a</p><p>b</p>");
    expectOk("a\r\n\r\nb", "<p>a</p><p>b</p>");
    expectOk("a\n  \nb", "<p>a</p><p>b</p>");
    expectOk("a\n\n\n\nb", "<p>a</p><p>b</p>");
    expectOk("a\r\rb", "<p>a</p><p>b</p>");
  });

  it("keeps single newlines literal without <br>", () => {
    expectOk("a\nb", "<p>a\nb</p>");
  });

  it("renders explicit line breaks inline", () => {
    expectOk("hello [br]world", "<p>hello <br>world</p>");
    expectOk("hello [\\]world", "<p>hello <br>world</p>");
  });

  it("drops empty and whitespace-only documents", () => {
    expectOk("", "");
    expectOk("   \n\n\t  \n", "");
  });
});

describe("block vs inline output types & syntax decoupling", () => {
  it("flushes paragraph before block-emitting [:>] and keeps inline [:**]", () => {
    expectOk("hello [:>] hi", "<p>hello</p><blockquote><p>hi</p></blockquote>");
    expectOk("hello [:**] hi", "<p>hello <b>hi</b></p>");
    expectOk(
      "Before\n[:>] hi\nAfter",
      "<p>Before</p><blockquote><p>hi</p></blockquote><p>After</p>",
    );
  });

  it("evaluates [...] and [:...] identically", () => {
    expectOk("[>hey]", "<blockquote><p>hey</p></blockquote>");
    expectOk("[:>] hey", "<blockquote><p>hey</p></blockquote>");
    expectOk("[>one\n\ntwo]", "<blockquote><p>one</p><p>two</p></blockquote>");
    expectOk("[**bold]", "<p><b>bold</b></p>");
    expectOk("[:**] bold", "<p><b>bold</b></p>");
  });

  it("renders block headings without inner <p>", () => {
    expectOk("[= Title]\nBody", "<h1>Title</h1><p>Body</p>");
  });

  it("supports manual [p] with zero double nesting", () => {
    expectOk("hello [p world] there", "<p>hello</p><p>world</p><p>there</p>");
    expectOk("[p a\n\nb]", "<p>a\n\nb</p>");
  });
});

describe("pure-syntax inline_literal and literal_block", () => {
  it("renders inline_literal as plain text (never <code>) and escapes HTML", () => {
    expectOk("`a < b`", "<p>a &lt; b</p>");
    expectOk("`a\n\nb`", "<p>a\n\nb</p>");
    expectOk("`   `", "<p>   </p>");
  });

  it("keeps standalone ::: inline in prose without splitting or wrapping in <pre>", () => {
    expectOk("Before\n:::\n  code\nAfter", "<p>Before\ncode\nAfter</p>");
  });

  it("splits prose after ::: when followed by a blank line outside :::", () => {
    expectOk(":::\n  hello\n\nhi", "<p>hello</p><p>hi</p>");
  });

  it("keeps blank lines inside :::|< in a single paragraph", () => {
    expectOk(":::|<\n  | one\n  |\n  | two", "<p>one\n\ntwo</p>");
  });

  it("forwards root blocks mode through :::|< when escaping out with a block element", () => {
    expectOk(
      ":::|<\n  | [<:> >]\n  |   nested\n  | back",
      "<blockquote><p>nested</p></blockquote><p>\nback</p>",
    );
  });

  it("supports styled and highlighted code blocks via ;; and ;;;", () => {
    expectOk("[:;;] :::\n  x = 1\n\n  y = 2", "<pre><code>x = 1\n\ny = 2</code></pre>");
    expectOk("[:;;] :::<\n  [<**x>] = 1", "<pre><code><b>x</b> = 1</code></pre>");
    expectOk("[:;;;] :::\n  a < b", '<pre class="hl"><code>a &lt; b</code></pre>');
    expectOk("[;;; :::\n  a < b\n]", '<pre class="hl"><code>a &lt; b</code></pre>');
  });

  it("supports inline tag wrapping ::: cleanly without stray closing-line newline", () => {
    expectOk("[** :::\n  foo[bar]\n]", "<p><b>foo[bar]</b></p>");
    expectOk("[** :::\n  foo[bar]\nafter]", "<p><b>foo[bar]\nafter</b></p>");
  });
});

describe("plain-emitting tags & no double-escaping", () => {
  it("renders plain-emitting tags in prose and inside plain-accepting parents without double-escaping", () => {
    expectOk('["hello]', "<p>“hello”</p>");
    expectOk('[;;; ["a < b]]', '<pre class="hl"><code>“a &lt; b”</code></pre>');
    expectOk('Hello ["line 1\n\nline 2] world', "<p>Hello “line 1\n\nline 2” world</p>");
  });

  it("escapes all HTML special characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("structured elements, named slots & multi-dimensional evaluation", () => {
  function createSlotRenderer(): Renderer {
    function gridToText(body: EvaluatedListBody<2>): string {
      return body.items
        .map((row) => row.body.items.map((cell) => cell.body.value).join("|"))
        .join(";");
    }

    return createTestRenderer()
      .define("ul", {
        type: "list",
        accepts: "blocks",
        emits: "block",
        render: ({ items }) => renderOk(`<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`),
      })
      .define("table", {
        type: "grid",
        accepts: "blocks",
        emits: "block",
        slots: {
          caption: { accepts: "inline", dimension: 0, count: "optional" },
        },
        render: ({ rows, slots }) => {
          const cap = slots.caption != null ? `<caption>${slots.caption.body.value}</caption>` : "";
          const trs = rows
            .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
            .join("");
          return renderOk(`<table>${cap}<tbody>${trs}</tbody></table>`);
        },
      })
      .define("diff", {
        type: "structured",
        accepts: "plain",
        dimension: 0,
        emits: "block",
        slots: {
          caption: { accepts: "inline", dimension: 0, count: "optional" },
          before: { accepts: "inline", dimension: 2, count: "required" },
          after: { accepts: "inline", dimension: 2, count: "required" },
        },
        render: ({ slots }) => {
          const cap = slots.caption != null ? slots.caption.body.value : "";
          const before = gridToText(slots.before.body);
          const after = gridToText(slots.after.body);
          return renderOk(`<div class="diff" data-cap="${cap}">${before} => ${after}</div>`);
        },
      })
      .define("notes", {
        type: "leaf",
        accepts: "inline",
        emits: "block",
        slots: {
          note: { accepts: "inline", dimension: 0, count: "many" },
        },
        render: (content, slots) => {
          const list = slots.note.map((s) => `<span>${s.body.value}</span>`).join("");
          return renderOk(`<section>${content}${list}</section>`);
        },
      });
  }

  it("renders 1D lists with prefixes, blocks, mixed forms, and implicit items", () => {
    const r = createSlotRenderer();
    expectOk("[:ul]\n  [+] One\n  [+] Two", "<ul><li><p>One</p></li><li><p>Two</p></li></ul>", r);
    expectOk(
      "[:ul]\n  [:+] One\n  Two\n  [:+] Three",
      "<ul><li><p>One</p></li><li><p>Two</p></li><li><p>Three</p></li></ul>",
      r,
    );
    expectOk("[:ul]", "<ul></ul>", r);
    expectOk("[:ul]\n  Only item", "<ul><li><p>Only item</p></li></ul>", r);
  });

  it("renders 2D tables with caption at top or bottom and multi-paragraph cells", () => {
    const r = createSlotRenderer();
    expectOk(
      "[:table]\n  [@caption] Quarterly [**Results]\n  [++] a [+] b\n  [++] c [+] d",
      "<table><caption>Quarterly <b>Results</b></caption><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>",
      r,
    );
    expectOk(
      "[:table]\n  a [+] b [++]\n  c [+] d\n  [@caption] Bottom",
      "<table><caption>Bottom</caption><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>",
      r,
    );
    expectOk(
      "[:table]\n  [++]\n    [+] aaaa\n    [+] bbbb\n\n    still bbbb",
      "<table><tbody><tr><td><p>aaaa</p></td><td><p>bbbb</p><p>still bbbb</p></td></tr></tbody></table>",
      r,
    );
  });

  it("renders custom component with two named 2D grids via [:@before] / [:@after] and rejects prefix form", () => {
    const r = createSlotRenderer();
    expectOk(
      "[:diff]\n  [@caption] Matrix\n  [:@before]\n    a [+] b [++]\n    c [+] d\n  [:@after]\n    a [+] b [++]\n    c [+] e",
      '<div class="diff" data-cap="Matrix">a|b;c|d => a|b;c|e</div>',
      r,
    );

    const bad = renderSource(
      "[:diff]\n  [@caption] Matrix\n  [@before]\n    a [+] b [++]\n    c [+] d\n  [@after]\n    a [+] b [++]\n    c [+] e",
      r,
    );
    expect(bad.errors).toEqual([
      {
        type: "invalid_dimension",
        name: "diff",
        slotName: "",
        expected: 0,
        actual: 2,
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);
  });

  it("supports repeatable named slots with count 'many' and validates slot errors loudly", () => {
    const r = createSlotRenderer();
    expectOk(
      "[notes Main [@note] First [@note] Second]",
      "<section>Main <span>First</span><span>Second</span></section>",
      r,
    );
    expectOk("[notes Main]", "<section>Main</section>", r);

    const dup = renderSource("[:table]\n  [@caption] One\n  [@caption] Two\n  a [+] b", r);
    expect(dup.errors).toEqual([
      {
        type: "too_many_slots",
        name: "table",
        slotName: "caption",
        count: 2,
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);

    const unknown = renderSource("[** [@foo] bar]", r);
    expect(unknown.errors).toEqual([
      {
        type: "unknown_slot",
        name: "**",
        slotName: "foo",
        nodeType: "tag",
        parentAccepts: "blocks",
      },
    ]);

    const missing = renderSource("[:diff]\n  [:@before]\n    a [+] b", r);
    expect(missing.errors).toEqual([
      {
        type: "missing_slot",
        name: "diff",
        slotName: "after",
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);

    const badDim = renderSource("[** a [+] b]", r);
    expect(badDim.errors).toEqual([
      {
        type: "invalid_dimension",
        name: "**",
        slotName: "",
        expected: 0,
        actual: 1,
        nodeType: "tag",
        parentAccepts: "blocks",
      },
    ]);

    const badCapContent = renderSource("[:table]\n  [@caption] [>nope]\n  a [+] b", r);
    expect(badCapContent.errors).toEqual([
      {
        type: "incompatible_content",
        name: ">",
        nodeType: "tag",
        parentAccepts: "inline",
        emits: "block",
      },
    ]);
  });

  it("matches render() slot parameter types to declared count and dimension", () => {
    const r = createTestRenderer()
      .define("box", {
        type: "leaf",
        accepts: "plain",
        emits: "block",
        slots: {
          title: { accepts: "inline", count: "required" },
          subtitle: { accepts: "inline" },
          tags: { accepts: "inline", count: "many" },
          matrix: { accepts: "inline", dimension: 2, count: "required" },
        },
        render: (_body, slots) => {
          const title = slots.title.body.value;
          const subtitle = slots.subtitle != null ? slots.subtitle.body.value : "";
          const tags = slots.tags.map((t) => t.body.value).join(",");
          const matrix = slots.matrix.body.items
            .map((row) => row.body.items.map((cell) => cell.body.value).join("/"))
            .join(";");

          function assertCompileTimeErrors(): unknown[] {
            return [
              // @ts-expect-error required slot is a single EvaluatedSlot, not an array
              slots.title.length,
              // @ts-expect-error optional slot can be null and must be narrowed first
              slots.subtitle.body,
              // @ts-expect-error many slot is an array, not a single EvaluatedSlot
              slots.tags.body,
              // @ts-expect-error 2D slot body is a list, not a leaf
              slots.matrix.body.value,
              // @ts-expect-error undeclared slot name does not exist
              slots.unknown,
            ];
          }
          expect(typeof assertCompileTimeErrors).toBe("function");

          return renderOk(`${title}|${subtitle}|${tags}|${matrix}`);
        },
      })
      .define("noslots", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        render: (content, slots) => {
          function assertNoSlots(): unknown {
            // @ts-expect-error element without declared slots exposes no slot keys
            return slots.anything;
          }
          expect(typeof assertNoSlots).toBe("function");
          return renderOk(content);
        },
      });

    expectOk("[:box]\n  [@title] T\n  [:@matrix]\n    a [+] b [++]\n    c [+] d", "T|||a/b;c/d", r);
    expectOk(
      "[:box]\n  [@title] T\n  [@subtitle] S\n  [@tags] x\n  [@tags] y\n  [:@matrix]\n    1 [+] 2",
      "T|S|x,y|1/2",
      r,
    );
    expectOk("[noslots ok]", "<p>ok</p>", r);
  });
});

describe("non-fatal error reporting & placeholders", () => {
  it("reports block inside inline ([**[>hey]] and [p [p inner]])", () => {
    const r1 = renderSource("[**[>hey]]");
    expect(r1.errors).toEqual([
      {
        type: "incompatible_content",
        name: ">",
        nodeType: "tag",
        parentAccepts: "inline",
        emits: "block",
      },
    ]);
    expect(r1.html).toBe(`<p><b>${defaultOnError(r1.errors[0])}</b></p>`);

    const r2 = renderSource("[p [p inner]]");
    expect(r2.errors).toEqual([
      {
        type: "incompatible_content",
        name: "p",
        nodeType: "tag",
        parentAccepts: "inline",
        emits: "block",
      },
    ]);
    expect(r2.html).toBe(`<p>${defaultOnError(r2.errors[0])}</p>`);
  });

  it("reports inline or block inside plain ([;;; [**hi]], [$ [**x]], [$$ [>x]])", () => {
    const r1 = renderSource("[;;; [**hi]]");
    expect(r1.errors).toEqual([
      {
        type: "incompatible_content",
        name: "**",
        nodeType: "tag",
        parentAccepts: "plain",
        emits: "inline",
      },
    ]);
    expect(r1.html).toBe(
      `<pre class="hl"><code>${escapeHtml(defaultOnError(r1.errors[0]))}</code></pre>`,
    );

    const r2 = renderSource("[$ [**x]]");
    expect(r2.errors).toEqual([
      {
        type: "incompatible_content",
        name: "**",
        nodeType: "tag",
        parentAccepts: "plain",
        emits: "inline",
      },
    ]);
    expect(r2.html).toBe(
      `<p><span class="math">${escapeHtml(defaultOnError(r2.errors[0]))}</span></p>`,
    );

    const r3 = renderSource("[$$ [>x]]");
    expect(r3.errors).toEqual([
      {
        type: "incompatible_content",
        name: ">",
        nodeType: "tag",
        parentAccepts: "plain",
        emits: "block",
      },
    ]);
    expect(r3.html).toBe(`<div class="math">${escapeHtml(defaultOnError(r3.errors[0]))}</div>`);
  });

  it("reports unknown elements including prototype keys without crashing", () => {
    const r1 = renderSource("[typo hello]");
    expect(r1.errors).toEqual([
      { type: "unknown_element", name: "typo", nodeType: "tag", parentAccepts: "blocks" },
    ]);
    expect(r1.html).toBe(`<p>${defaultOnError(r1.errors[0])}</p>`);

    const r2 = renderSource("[toString hello]");
    expect(r2.errors).toEqual([
      { type: "unknown_element", name: "toString", nodeType: "tag", parentAccepts: "blocks" },
    ]);
  });

  it("reports block escaping out of :::|< inside an inline parent", () => {
    const result = renderSource("[:;;] :::|<\n  | [<:> >]\n  |   nested");
    expect(result.errors).toEqual([
      {
        type: "incompatible_content",
        name: ">",
        nodeType: "block",
        parentAccepts: "inline",
        emits: "block",
      },
    ]);
    expect(result.html).toBe(`<pre><code>${defaultOnError(result.errors[0])}</code></pre>`);
  });

  it("supports custom onError callback and continues rendering surrounding content", () => {
    const seen: RenderError[] = [];
    const r = createTestRenderer((error) => {
      seen.push(error);
      return `[[ERR:${error.type}]]`;
    });
    const result = renderSource("Before [typo x] and [**[>bad]] After", r);
    expect(seen).toEqual(result.errors);
    expect(result.errors).toHaveLength(2);
    expect(result.html).toBe(
      "<p>Before [[ERR:unknown_element]] and <b>[[ERR:incompatible_content]]</b> After</p>",
    );
  });

  it("reports missing_paragraph_def cleanly if p is not registered", () => {
    const r = createRenderer({ onError: (e) => `<err>${e.type}</err>` });
    const result = renderSource("hello", r);
    expect(result.errors).toEqual([{ type: "missing_paragraph_def" }]);
    expect(result.html).toBe("<err>missing_paragraph_def</err>");
  });

  it("reports tag-level validation errors via renderError() in both HTML and plain contexts", () => {
    const r = createTestRenderer().define("even", {
      type: "leaf",
      accepts: "plain",
      emits: "plain",
      render: (s) => (s.length % 2 === 0 ? renderOk(s) : renderError("Must have even length")),
    });

    expectOk("[even abcd]", "<p>abcd</p>", r);

    const htmlRes = renderSource("[even abc]", r);
    expect(htmlRes.errors).toEqual([
      {
        type: "element_error",
        name: "even",
        nodeType: "tag",
        parentAccepts: "blocks",
        message: "Must have even length",
      },
    ]);
    expect(htmlRes.html).toBe(`<p>${defaultOnError(htmlRes.errors[0])}</p>`);

    const plainRes = renderSource("[;;; [even abc]]", r);
    expect(plainRes.errors).toEqual([
      {
        type: "element_error",
        name: "even",
        nodeType: "tag",
        parentAccepts: "plain",
        message: "Must have even length",
      },
    ]);
    expect(plainRes.html).toBe(
      `<pre class="hl"><code>${escapeHtml(defaultOnError(plainRes.errors[0]))}</code></pre>`,
    );
  });
});

describe("renderTree and framework-agnostic RenderNode IR", () => {
  function createTreeRenderer(): Renderer {
    return createRenderer()
      .define("p", {
        type: "leaf",
        accepts: "inline",
        emits: "block",
        render: (_s, _slots, nodes) => renderElement("p", nodes),
      })
      .define("**", {
        type: "leaf",
        accepts: "inline",
        emits: "inline",
        render: (_s, _slots, nodes) => renderElement("b", nodes),
      })
      .define(">", {
        type: "leaf",
        accepts: "blocks",
        emits: "block",
        render: (_s, _slots, nodes) => renderElement("blockquote", nodes),
      })
      .define("ul", {
        type: "list",
        accepts: "blocks",
        emits: "block",
        render: ({ itemNodes }) =>
          renderElement(
            "ul",
            itemNodes.map((children) => ({ type: "element" as const, tag: "li", children })),
          ),
      })
      .define("badge", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        render: (label) => renderComponent("badge", { label }),
      })
      .define("card", {
        type: "leaf",
        accepts: "blocks",
        emits: "block",
        slots: {
          title: { accepts: "inline", count: "required" },
        },
        render: (_html, slots, children) =>
          renderComponent("card", { title: slots.title.body.value }, { children }),
      });
  }

  it("folds component-free subtrees into a single html node", () => {
    const r = createTreeRenderer();
    const res = r.renderTree(parse("Hello [**world]\n\n[:>] Quote"));
    expect(res.errors).toEqual([]);
    expect(res.nodes).toEqual([
      { type: "html", html: "<p>Hello <b>world</b></p><blockquote><p>Quote</p></blockquote>" },
    ]);
  });

  it("preserves element wrappers around nested inline and block components", () => {
    const r = createTreeRenderer();
    const res = r.renderTree(
      parse("See [**[badge NEW]] here.\n\n[:>]\n  [:card]\n    [:@title] Hi\n    Body"),
    );
    expect(res.errors).toEqual([]);
    expect(res.nodes).toEqual([
      {
        type: "element",
        tag: "p",
        children: [
          { type: "html", html: "See " },
          {
            type: "element",
            tag: "b",
            children: [{ type: "component", name: "badge", props: { label: "NEW" } }],
          },
          { type: "html", html: " here." },
        ],
      },
      {
        type: "element",
        tag: "blockquote",
        children: [
          {
            type: "component",
            name: "card",
            props: { title: "Hi" },
            children: [{ type: "html", html: "<p>Body</p>" }],
          },
        ],
      },
    ]);
  });

  it("serializes RenderNode trees to HTML via renderNodesToHtml and onComponent", () => {
    const r = createTreeRenderer();
    const res = r.renderTree(parse("Hi [badge beta]!"));
    expect(res.errors).toEqual([]);
    expect(
      renderNodesToHtml(res.nodes, {
        onComponent: (node) => `<span data-c="${node.name}">${String(node.props.label)}</span>`,
      }),
    ).toBe('<p>Hi <span data-c="badge">beta</span>!</p>');
  });
});

describe("typed attribute validation and inference", () => {
  it("validates flags, strings, enums, numbers, default-key aliasing, and compile-time types", () => {
    const r = createTestRenderer()
      .define("code", {
        type: "leaf",
        accepts: "plain",
        emits: "block",
        attrs: {
          lang: { type: "string", default: true },
          linenos: { type: "flag" },
          start: { type: "number", integer: true, min: 1 },
          theme: { type: "enum", values: ["light", "dark"] },
          tag: { type: "string", count: "many" },
        },
        render: (content, _slots, _nodes, attrs) => {
          const lang: string | null = attrs.lang;
          const linenos = attrs.linenos;
          const start: number | null = attrs.start;
          const theme: "light" | "dark" | null = attrs.theme;
          const tags = attrs.tag;

          function assertCompileTimeErrors(): unknown[] {
            // @ts-expect-error flag attr is boolean, not string
            const badFlag: string = attrs.linenos;
            return [
              badFlag,
              // @ts-expect-error optional string attr can be null
              attrs.lang.toUpperCase(),
              // @ts-expect-error enum is narrowed to "light" | "dark" | null
              attrs.theme === "solarized",
              // @ts-expect-error undeclared attr does not exist
              attrs.unknown,
            ];
          }
          expect(typeof assertCompileTimeErrors).toBe("function");

          return renderOk(
            `<code data-lang="${lang ?? ""}" data-ln="${String(linenos)}" data-start="${String(start ?? 0)}" data-theme="${theme ?? ""}" data-tags="${tags.join(",")}">${escapeHtml(content)}</code>`,
          );
        },
      })
      .define("req", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        attrs: {
          id: { type: "string", count: "required", default: true },
        },
        render: (content, _slots, _nodes, attrs) => {
          const id = attrs.id;
          return renderOk(`<a id="${escapeHtml(id)}">${escapeHtml(content)}</a>`);
        },
      })
      .define("noattrs", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        render: (content, _slots, _nodes, attrs) => {
          function assertNoAttrs(): unknown {
            // @ts-expect-error element without attrs exposes no keys
            return attrs.anything;
          }
          expect(typeof assertNoAttrs).toBe("function");
          return renderOk(content);
        },
      });

    expectOk(
      '[:code "ts" linenos start=10 theme="dark" tag=a tag=b] x',
      '<code data-lang="ts" data-ln="true" data-start="10" data-theme="dark" data-tags="a,b">x</code>',
      r,
    );
    expectOk(
      "[:code =py] y",
      '<code data-lang="py" data-ln="false" data-start="0" data-theme="" data-tags="">y</code>',
      r,
    );
    expectOk('[req@"top" hi]', '<p><a id="top">hi</a></p>', r);
    expectOk("[noattrs ok]", "<p>ok</p>", r);

    // [:code "ts" lang=ts] is the same KV written twice!
    const dupDefault = renderSource('[:code "ts" lang=ts] x', r);
    expect(dupDefault.errors).toEqual([
      {
        type: "too_many_attrs",
        name: "code",
        attrName: "lang",
        count: 2,
        slotName: "",
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);

    // Duplicate flag
    const dupFlag = renderSource("[:code linenos linenos] x", r);
    expect(dupFlag.errors).toEqual([
      {
        type: "too_many_attrs",
        name: "code",
        attrName: "linenos",
        count: 2,
        slotName: "",
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);

    // Unknown attr and unexpected unnamed value
    expect(renderSource("[noattrs@(foo) x]", r).errors).toEqual([
      {
        type: "unknown_attr",
        name: "noattrs",
        attrName: "foo",
        slotName: "",
        nodeType: "tag",
        parentAccepts: "blocks",
      },
    ]);
    expect(renderSource('[noattrs@"x" y]', r).errors).toEqual([
      {
        type: "unknown_attr",
        name: "noattrs",
        attrName: "",
        slotName: "",
        nodeType: "tag",
        parentAccepts: "blocks",
      },
    ]);

    // Missing required attr
    expect(renderSource("[req hi]", r).errors).toEqual([
      {
        type: "missing_attr",
        name: "req",
        attrName: "id",
        slotName: "",
        nodeType: "tag",
        parentAccepts: "blocks",
      },
    ]);

    // Invalid attr values: flag with value, string as flag, enum mismatch, bad numbers
    expect(renderSource("[:code linenos=yes] x", r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource("[:code lang] x", r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource('[:code theme="neon"] x', r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource("[:code start=abc] x", r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource("[:code start=1.5] x", r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource("[:code start=0] x", r).errors[0]?.type).toBe("invalid_attr_value");
    expect(renderSource('[:code start=""] x', r).errors[0]?.type).toBe("invalid_attr_value");
  });

  it("validates named slot attrs, list itemAttrs, and grid rowAttrs / cellAttrs", () => {
    const r = createTestRenderer()
      .define("mlist", {
        type: "list",
        accepts: "inline",
        emits: "block",
        itemAttrs: {
          checked: { type: "flag" },
        },
        render: ({ items, itemAttrs }) =>
          renderOk(
            `<ul>${items.map((item, i) => `<li data-c="${String(itemAttrs[i].checked)}">${item}</li>`).join("")}</ul>`,
          ),
      })
      .define("mgrid", {
        type: "grid",
        accepts: "inline",
        emits: "block",
        slots: {
          caption: {
            accepts: "inline",
            attrs: {
              align: { type: "enum", values: ["left", "right"], default: true },
            },
          },
        },
        rowAttrs: {
          th: { type: "flag" },
        },
        cellAttrs: {
          th: { type: "flag" },
          align: { type: "enum", values: ["left", "center", "right"] },
          colspan: { type: "number", integer: true, min: 1 },
        },
        render: ({ rows, rowAttrs, cellAttrs, slots }) => {
          const capAlign: "left" | "right" | null =
            slots.caption != null ? slots.caption.attrs.align : null;
          const cap =
            slots.caption != null
              ? `<caption data-a="${capAlign ?? ""}">${slots.caption.body.value}</caption>`
              : "";
          const trs = rows
            .map((row, ri) => {
              const rowTh: boolean = rowAttrs[ri].th;
              const cells = row
                .map((cell, ci) => {
                  const ca = cellAttrs[ri][ci];
                  const tag = rowTh || ca.th ? "th" : "td";
                  const alignAttr = ca.align != null ? ` align="${ca.align}"` : "";
                  const spanAttr = ca.colspan != null ? ` colspan="${String(ca.colspan)}"` : "";
                  return `<${tag}${alignAttr}${spanAttr}>${cell}</${tag}>`;
                })
                .join("");
              return `<tr>${cells}</tr>`;
            })
            .join("");
          return renderOk(`<table>${cap}${trs}</table>`);
        },
      });

    expectOk(
      "[:mlist]\n  [+ checked] Done\n  [+] Todo",
      '<ul><li data-c="true">Done</li><li data-c="false">Todo</li></ul>',
      r,
    );

    expectOk(
      '[:mgrid]\n  [@caption "right"] Q1\n  [++th] H1 [+ align="center"] H2\n  [++] [+th] R1 [+ colspan=2] V',
      '<table><caption data-a="right">Q1</caption><tr><th>H1</th><th align="center">H2</th></tr><tr><th>R1</th><td colspan="2">V</td></tr></table>',
      r,
    );

    // Auto-promoted 1D row inside 2D grid still validates cell attrs & defaults rowAttrs
    expectOk(
      '[:mgrid]\n  A [+ align="right"] B',
      '<table><tr><td>A</td><td align="right">B</td></tr></table>',
      r,
    );

    // Invalid slot / cell attr errors report the slotName cleanly
    expect(renderSource('[:mgrid]\n  [@caption "bogus"] Q1', r).errors).toEqual([
      {
        type: "invalid_attr_value",
        name: "mgrid",
        attrName: "align",
        value: "bogus",
        reason: 'expected one of "left", "right", got "bogus"',
        slotName: "caption",
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);
    expect(renderSource("[:mgrid]\n  [++ bogus] A", r).errors).toEqual([
      {
        type: "unknown_attr",
        name: "mgrid",
        attrName: "bogus",
        slotName: "++",
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);
  });

  it("throws on define() if multiple default attributes are declared", () => {
    expect(() => {
      createRenderer().define("bad", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        attrs: {
          a: { type: "string", default: true },
          b: { type: "string", default: true },
        },
        render: () => renderOk(""),
      });
    }).toThrow(/Multiple default attributes/);
  });
});

describe("renderer totality fuzzing", () => {
  function createPrng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const TOKENS = [
    "[",
    "[<",
    "]",
    ">]",
    "[:>",
    "[:**",
    "[:ul",
    "[:table",
    "[:;;;",
    "[~@",
    "[**",
    "[*",
    "[;",
    "[+",
    "[++",
    "[:+",
    "[:++",
    "[@caption",
    "[:@caption",
    "[@]",
    "(",
    ")",
    "=",
    '"',
    "'",
    "`",
    ":::",
    ":::|",
    "| ",
    " ",
    "  ",
    "\n",
    "\n\n",
    "th",
    "lang",
    "align",
    "right",
    "hi",
  ] as const;

  it("renders 1,000 seeded random adversarial documents without ever throwing", () => {
    const r = createTestRenderer()
      .define("table", {
        type: "grid",
        accepts: "blocks",
        emits: "block",
        slots: { caption: { accepts: "inline", count: "optional" } },
        rowAttrs: { th: { type: "flag" } },
        cellAttrs: {
          th: { type: "flag" },
          align: { type: "enum", values: ["left", "center", "right"] },
        },
        render: ({ rows }) => renderOk(`<table>${String(rows.length)}</table>`),
      })
      .define("ul", {
        type: "list",
        accepts: "blocks",
        emits: "block",
        render: ({ items }) => renderOk(`<ul>${items.join("")}</ul>`),
      });

    const next = createPrng(0x2027beef);
    for (let i = 0; i < 1000; i++) {
      const length = 1 + Math.floor(next() * 40);
      let input = "";
      for (let j = 0; j < length; j++) {
        input += TOKENS[Math.floor(next() * TOKENS.length)];
      }
      const ast = parse(input);
      const res = r.render(ast);
      expect(typeof res.html, `case #${String(i)}`).toBe("string");
      expect(Array.isArray(res.errors), `case #${String(i)}`).toBe(true);
      const treeRes = r.renderTree(ast);
      expect(Array.isArray(treeRes.nodes), `case #${String(i)}`).toBe(true);
    }
  });
});
