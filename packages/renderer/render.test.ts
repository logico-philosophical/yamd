import { parse } from "@yamd/parser";
import { describe, expect, it } from "vitest";
import {
  createRenderer,
  defaultOnError,
  escapeHtml,
  renderError,
  renderOk,
  type ElementDef,
  type RenderError,
  type Renderer,
} from "./render.ts";

function createTestRenderer(onError?: (error: RenderError) => string): Renderer {
  return createRenderer(onError != null ? { onError } : {})
    .define("p", { accepts: "inline", emits: "block", render: (s) => renderOk(`<p>${s}</p>`) })
    .define(">", {
      accepts: "blocks",
      emits: "block",
      render: (s) => renderOk(`<blockquote>${s}</blockquote>`),
    })
    .define("**", { accepts: "inline", emits: "inline", render: (s) => renderOk(`<b>${s}</b>`) })
    .define("=", { accepts: "inline", emits: "block", render: (s) => renderOk(`<h1>${s}</h1>`) })
    .define(";;", {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<pre><code>${s}</code></pre>`),
    })
    .define(";;;", {
      accepts: "plain",
      emits: "block",
      render: (s) => renderOk(`<pre class="hl"><code>${escapeHtml(s)}</code></pre>`),
    })
    .define("$", {
      accepts: "plain",
      emits: "inline",
      render: (s) => renderOk(`<span class="math">${escapeHtml(s)}</span>`),
    })
    .define("$$", {
      accepts: "plain",
      emits: "block",
      render: (s) => renderOk(`<div class="math">${escapeHtml(s)}</div>`),
    })
    .define('"', { accepts: "plain", emits: "plain", render: (s) => renderOk(`“${s}”`) })
    .define(["\\", "br"], { accepts: "plain", emits: "inline", render: () => renderOk("<br>") });
}

function renderSource(input: string, renderer: Renderer = createTestRenderer()) {
  return renderer.render(parse(input));
}

function expectOk(input: string, expectedHtml: string, renderer: Renderer = createTestRenderer()): void {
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
      .define("p", { accepts: "inline", emits: "block", render: (s) => renderOk(`<p>${s}</p>`) })
      .define(["**", "b"], {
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
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<em>${s}</em>`),
    };
    const r = createRenderer()
      .define("p", { accepts: "inline", emits: "block", render: (s) => renderOk(`<p>${s}</p>`) })
      .define("em", def);
    def.render = () => renderOk("MUTATED");
    expectOk("[em safe]", "<p><em>safe</em></p>", r);
  });

  it("allows overriding a registered tag through define()", () => {
    const r = createTestRenderer().define("p", {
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
  it("flushes paragraph before block-emitting [@>] and keeps inline [@**]", () => {
    expectOk("hello [@>] hi", "<p>hello</p><blockquote><p>hi</p></blockquote>");
    expectOk("hello [@**] hi", "<p>hello <b>hi</b></p>");
    expectOk("Before\n[@>] hi\nAfter", "<p>Before</p><blockquote><p>hi</p></blockquote><p>After</p>");
  });

  it("evaluates [...] and [@...] identically", () => {
    expectOk("[>hey]", "<blockquote><p>hey</p></blockquote>");
    expectOk("[@>] hey", "<blockquote><p>hey</p></blockquote>");
    expectOk("[>one\n\ntwo]", "<blockquote><p>one</p><p>two</p></blockquote>");
    expectOk("[**bold]", "<p><b>bold</b></p>");
    expectOk("[@**] bold", "<p><b>bold</b></p>");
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
    expectOk(":::|<\n  | [<@>.>]\n  |   nested\n  | back", "<blockquote><p>nested</p></blockquote><p>\nback</p>");
  });

  it("supports styled and highlighted code blocks via ;; and ;;;", () => {
    expectOk("[@;;] :::\n  x = 1\n\n  y = 2", "<pre><code>x = 1\n\ny = 2</code></pre>");
    expectOk("[@;;] :::<\n  [<**x>] = 1", "<pre><code><b>x</b> = 1</code></pre>");
    expectOk("[@;;;] :::\n  a < b", '<pre class="hl"><code>a &lt; b</code></pre>');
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
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("non-fatal error reporting & placeholders", () => {
  it("reports block inside inline ([**[>hey]] and [p [p inner]])", () => {
    const r1 = renderSource("[**[>hey]]");
    expect(r1.errors).toEqual([
      { type: "incompatible_content", name: ">", nodeType: "tag", parentAccepts: "inline", emits: "block" },
    ]);
    expect(r1.html).toBe(`<p><b>${defaultOnError(r1.errors[0])}</b></p>`);

    const r2 = renderSource("[p [p inner]]");
    expect(r2.errors).toEqual([
      { type: "incompatible_content", name: "p", nodeType: "tag", parentAccepts: "inline", emits: "block" },
    ]);
    expect(r2.html).toBe(`<p>${defaultOnError(r2.errors[0])}</p>`);
  });

  it("reports inline or block inside plain ([;;; [**hi]], [$ [**x]], [$$ [>x]])", () => {
    const r1 = renderSource("[;;; [**hi]]");
    expect(r1.errors).toEqual([
      { type: "incompatible_content", name: "**", nodeType: "tag", parentAccepts: "plain", emits: "inline" },
    ]);
    expect(r1.html).toBe(`<pre class="hl"><code>${escapeHtml(defaultOnError(r1.errors[0]))}</code></pre>`);

    const r2 = renderSource("[$ [**x]]");
    expect(r2.errors).toEqual([
      { type: "incompatible_content", name: "**", nodeType: "tag", parentAccepts: "plain", emits: "inline" },
    ]);
    expect(r2.html).toBe(`<p><span class="math">${escapeHtml(defaultOnError(r2.errors[0]))}</span></p>`);

    const r3 = renderSource("[$$ [>x]]");
    expect(r3.errors).toEqual([
      { type: "incompatible_content", name: ">", nodeType: "tag", parentAccepts: "plain", emits: "block" },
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
    const result = renderSource("[@;;] :::|<\n  | [<@>.>]\n  |   nested");
    expect(result.errors).toEqual([
      { type: "incompatible_content", name: ">", nodeType: "block", parentAccepts: "inline", emits: "block" },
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
    expect(result.html).toBe("<p>Before [[ERR:unknown_element]] and <b>[[ERR:incompatible_content]]</b> After</p>");
  });

  it("reports missing_paragraph_def cleanly if p is not registered", () => {
    const r = createRenderer({ onError: (e) => `<err>${e.type}</err>` });
    const result = renderSource("hello", r);
    expect(result.errors).toEqual([{ type: "missing_paragraph_def" }]);
    expect(result.html).toBe("<err>missing_paragraph_def</err>");
  });

  it("reports tag-level validation errors via renderError() in both HTML and plain contexts", () => {
    const r = createTestRenderer().define("even", {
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
      `<pre class="hl"><code>${escapeHtml(defaultOnError(plainRes.errors[0]))}</code></pre>`
    );
  });
});
