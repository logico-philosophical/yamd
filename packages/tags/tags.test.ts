import { parse } from "@yamd/parser";
import { createRenderer, escapeHtml, type Renderer } from "@yamd/renderer";
import { describe, expect, it } from "vitest";
import {
  normalizeUrl,
  registerDefaultTags,
  registerHighlightTags,
  registerMathTags,
  type HighlightAdapter,
  type MathAdapter,
} from "./index.ts";

const mockMath: MathAdapter = {
  render: (tex, { displayMode }) =>
    displayMode
      ? `<div class="mock-math">${escapeHtml(tex)}</div>`
      : `<span class="mock-math">${escapeHtml(tex)}</span>`,
};

const mockHighlight: HighlightAdapter = {
  highlight: (code, opts) =>
    opts?.language != null
      ? `<span class="tok" data-lang="${escapeHtml(opts.language)}">${escapeHtml(code)}</span>`
      : `<span class="tok">${escapeHtml(code)}</span>`,
};

const coreRenderer = registerDefaultTags(createRenderer());
const fullRenderer = registerDefaultTags(createRenderer(), {
  math: mockMath,
  highlight: mockHighlight,
});

function renderSource(input: string, renderer: Renderer = coreRenderer) {
  return renderer.render(parse(input));
}

function expectOk(input: string, expectedHtml: string, renderer: Renderer = coreRenderer): void {
  const result = renderSource(input, renderer);
  expect(result.errors).toEqual([]);
  expect(result.html).toBe(expectedHtml);
}

describe("registerDefaultTags (core zero-dependency tags)", () => {
  it("renders emphasis, HTML inline tags, inline code, smart quotes, br, and hr", () => {
    expectOk("[*italic] [**bold] [***both]", "<p><i>italic</i> <b>bold</b> <b><i>both</i></b></p>");
    expectOk(
      "[u under] [s strike] x[sup 2] H[sub 2]O",
      "<p><u>under</u> <s>strike</s> x<sup>2</sup> H<sub>2</sub>O</p>",
    );
    expectOk("[;a < b] [;[**x] = 1]", "<p><code>a &lt; b</code> <code><b>x</b> = 1</code></p>");
    expectOk("[\"double] ['single]", "<p>“double” ‘single’</p>");
    expectOk("hello [\\]world [br]again", "<p>hello <br>world <br>again</p>");
    expectOk("above\n[hr]\nbelow", "<p>above</p><hr><p>below</p>");
  });

  it("renders headings [=] through [======] without inner <p>", () => {
    expectOk("[=Title]\nBody", "<h1>Title</h1><p>Body</p>");
    expectOk("[==Sub [**title]]\n\nBody", "<h2>Sub <b>title</b></h2><p>Body</p>");
    expectOk("[:===] Level 3", "<h3>Level 3</h3>");
    expectOk("[======Deep]", "<h6>Deep</h6>");
  });

  it("renders valid HTML entities and rejects invalid ones", () => {
    expectOk("[&nabla] [&#94] [&#x5E] [entity copy]", "<p>&nabla; &#94; &#x5E; &copy;</p>");

    for (const bad of [
      "[&]",
      "[&bad;]",
      "[&a b]",
      "[&#0]",
      "[&#xD800]",
      "[&#x110000]",
      "[&<script>]",
    ]) {
      const res = renderSource(bad);
      expect(res.errors, bad).toHaveLength(1);
      expect(res.errors[0]?.type, bad).toBe("element_error");
    }
  });

  it("matches every symbol tag with its alphanumeric counterpart", () => {
    const pairs: readonly (readonly [string, string])[] = [
      ["[*hi]", "[i hi]"],
      ["[**hi]", "[b hi]"],
      ["[***hi]", "[bi hi]"],
      ["a[\\]b", "a[br]b"],
      ["[>hi]", "[quote hi]"],
      ["[=h1]", "[h1 h1]"],
      ["[==h2]", "[h2 h2]"],
      ["[===h3]", "[h3 h3]"],
      ["[====h4]", "[h4 h4]"],
      ["[=====h5]", "[h5 h5]"],
      ["[======h6]", "[h6 h6]"],
      ["[;x]", "[code x]"],
      ["[;;x]", "[pre x]"],
      ['["hi]', "[q hi]"],
      ["['hi]", "[sq hi]"],
      ["[&nabla]", "[entity nabla]"],
      ["[~example.com]", "[link example.com]"],
      ["[;;;a < b]", "[hl a < b]"],
      ["[$x^2]", "[math x^2]"],
      ["[$$x^2]", "[dmath x^2]"],
    ];

    for (const [sym, word] of pairs) {
      const symRes = renderSource(sym, fullRenderer);
      const wordRes = renderSource(word, fullRenderer);
      expect(symRes.errors, sym).toEqual([]);
      expect(wordRes.errors, word).toEqual([]);
      expect(wordRes.html, `${sym} vs ${word}`).toBe(symRes.html);
    }
  });

  it("leaves user-reserved symbols (#, !, ?) and unconfigured math/highlight unassigned", () => {
    for (const input of ["[#tag]", "[!alert]", "[?note]", "[$x^2]", "[$$x^2]", "[;;;code]"]) {
      const res = renderSource(input, coreRenderer);
      expect(res.errors, input).toHaveLength(1);
      expect(res.errors[0]?.type, input).toBe("unknown_element");
    }
  });
});

describe("OWASP-safe URL validation ([~]/[link] and [img])", () => {
  it("accepts safe URLs, relative paths, fragments, mailto, and bare domains", () => {
    expectOk(
      "[~https://example.com/a?x=1&y=2]",
      '<p><a href="https://example.com/a?x=1&amp;y=2" rel="noopener noreferrer">https://example.com/a?x=1&amp;y=2</a></p>',
    );
    expectOk(
      "[~example.com/docs]",
      '<p><a href="https://example.com/docs" rel="noopener noreferrer">https://example.com/docs</a></p>',
    );
    expectOk("[~/docs/guide]", '<p><a href="/docs/guide">/docs/guide</a></p>');
    expectOk("[~ ./local]", '<p><a href="./local">./local</a></p>');
    expectOk("[~ ../parent]", '<p><a href="../parent">../parent</a></p>');
    expectOk("[~#section-1]", '<p><a href="#section-1">#section-1</a></p>');
    expectOk(
      "[~mailto:hi@example.com]",
      '<p><a href="mailto:hi@example.com">mailto:hi@example.com</a></p>',
    );
    expectOk("[img https://example.com/pic.png]", '<img src="https://example.com/pic.png" alt="">');
    expectOk("[img /assets/logo.png]", '<img src="/assets/logo.png" alt="">');
  });

  it("rejects XSS schemes, protocol-relative, backslash bypasses, credentials, and control chars", () => {
    const maliciousLinks = [
      "[~javascript:alert(1)]",
      "[~JaVaScRiPt:alert(1)]",
      "[~data:text/html,<script>alert(1)</script>]",
      "[~vbscript:msgbox(1)]",
      "[~file:///etc/passwd]",
      "[~//evil.com/phish]",
      "[~/\\evil.com/phish]",
      "[~https://user:pass@example.com]",
      "[~not a url]",
      "[~mailto:]",
      "[~]",
    ];

    for (const input of maliciousLinks) {
      const res = renderSource(input);
      expect(res.errors, input).toHaveLength(1);
      expect(res.errors[0]?.type, input).toBe("element_error");
      expect(res.html, input).not.toContain("<a ");
    }

    const maliciousImages = [
      "[img javascript:alert(1)]",
      "[img data:image/svg+xml,<svg/onload=alert(1)>]",
      "[img mailto:a@b.com]",
      "[img #frag]",
      "[img //evil.com/x.png]",
    ];

    for (const input of maliciousImages) {
      const res = renderSource(input);
      expect(res.errors, input).toHaveLength(1);
      expect(res.errors[0]?.type, input).toBe("element_error");
      expect(res.html, input).not.toContain("<img ");
    }

    expect(normalizeUrl("java\tscript:alert(1)", "link").type).toBe("error");
    expect(normalizeUrl("https://example.com/\u0000", "link").type).toBe("error");
  });

  it("handles IPv6 literals, parentheses, custom ports, uppercase schemes, padding, and mailto edge cases", () => {
    expect(normalizeUrl("http://[::1]:8080/path", "link")).toEqual({
      type: "ok",
      url: "http://[::1]:8080/path",
      isExternal: true,
    });
    expect(
      normalizeUrl("https://en.wikipedia.org/wiki/Rust_(programming_language)", "link"),
    ).toEqual({
      type: "ok",
      url: "https://en.wikipedia.org/wiki/Rust_(programming_language)",
      isExternal: true,
    });
    expect(normalizeUrl("example.com:8443/api?x=1#top", "link")).toEqual({
      type: "ok",
      url: "https://example.com:8443/api?x=1#top",
      isExternal: true,
    });
    expect(normalizeUrl("HTTPS://EXAMPLE.COM/Path", "link")).toEqual({
      type: "ok",
      url: "https://example.com/Path",
      isExternal: true,
    });
    expect(normalizeUrl("  https://example.com/trimmed  ", "link")).toEqual({
      type: "ok",
      url: "https://example.com/trimmed",
      isExternal: true,
    });
    expect(normalizeUrl("mailto:notanemail", "link").type).toBe("error");
    expect(normalizeUrl("ftp://example.com/file", "link").type).toBe("error");
    expect(normalizeUrl("https://example.com/has space", "link").type).toBe("error");

    expectOk(
      '[~@"http://[::1]:8080/" local]',
      '<p><a href="http://[::1]:8080/" rel="noopener noreferrer">local</a></p>',
    );
    expectOk(
      '[~@"https://en.wikipedia.org/wiki/Rust_(programming_language)" Rust]',
      '<p><a href="https://en.wikipedia.org/wiki/Rust_(programming_language)" rel="noopener noreferrer">Rust</a></p>',
    );
  });
});

describe("dependency-injected math and syntax highlighting adapters", () => {
  it("delegates math and highlight rendering to caller-supplied adapters", () => {
    expectOk("[$a < b]", '<p><span class="mock-math">a &lt; b</span></p>', fullRenderer);
    expectOk("[$$a < b]", '<div class="mock-math">a &lt; b</div>', fullRenderer);
    expectOk(
      "[:;;;] :::\n  const x = a < b;",
      '<pre class="hl"><code><span class="tok">const x = a &lt; b;</span></code></pre>',
      fullRenderer,
    );
  });

  it("converts thrown adapter errors into non-fatal element_error entries", () => {
    const throwingRenderer = registerDefaultTags(createRenderer());
    registerMathTags(throwingRenderer, {
      render: () => {
        throw new Error("Bad TeX");
      },
    });
    registerHighlightTags(throwingRenderer, {
      highlight: () => {
        throw new Error("Highlighter failed");
      },
    });

    const m = renderSource("[$bad]", throwingRenderer);
    expect(m.errors).toEqual([
      {
        type: "element_error",
        name: "$",
        nodeType: "tag",
        parentAccepts: "blocks",
        message: "Bad TeX",
      },
    ]);

    const h = renderSource("[;;;code]", throwingRenderer);
    expect(h.errors).toEqual([
      {
        type: "element_error",
        name: ";;;",
        nodeType: "tag",
        parentAccepts: "blocks",
        message: "Highlighter failed",
      },
    ]);
  });
});

describe("lists ([ul], [ol]) and HTML tables ([table])", () => {
  it("renders unordered and ordered lists with prefixes, blocks, and nested lists", () => {
    expectOk(
      "[:ul]\n  [+] One\n  [+] Two\n    [:ol]\n      [+] Nested A\n      [+] Nested B",
      "<ul><li><p>One</p></li><li><p>Two</p><ol><li><p>Nested A</p></li><li><p>Nested B</p></li></ol></li></ul>",
    );
    expectOk(
      "[:ol]\n  [:+] First\n  Second\n  [:+] Third",
      "<ol><li><p>First</p></li><li><p>Second</p></li><li><p>Third</p></li></ol>",
    );
    expectOk("[:ul]", "<ul></ul>");
  });

  it("renders compact and nested-list tables with top/bottom [@caption] and pads ragged rows", () => {
    expectOk(
      "[:table]\n  a [+] b [++]\n  c [+] d\n  [@caption] Simple [*table]",
      "<table><caption>Simple <i>table</i></caption><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>",
    );
    expectOk(
      "[:table]\n  [@caption] Top caption\n  [++] Metric [+] Q1 [+] Q2\n  [++] Revenue [+] $120k",
      "<table><caption>Top caption</caption><tbody><tr><td><p>Metric</p></td><td><p>Q1</p></td><td><p>Q2</p></td></tr><tr><td><p>Revenue</p></td><td><p>$120k</p></td><td></td></tr></tbody></table>",
    );
    expectOk(
      "[:table]\n  [++]\n    [+] aaaa\n    [+] bbbb\n\n    still bbbb\n  [++]\n    [+] cccc\n    [+] dddd",
      "<table><tbody><tr><td><p>aaaa</p></td><td><p>bbbb</p><p>still bbbb</p></td></tr><tr><td><p>cccc</p></td><td><p>dddd</p></td></tr></tbody></table>",
    );
  });

  it("rejects block content inside [@caption] and duplicate [@caption] slots", () => {
    const badCap = renderSource("[:table]\n  [@caption] [>nope]\n  a [+] b");
    expect(badCap.errors).toEqual([
      {
        type: "incompatible_content",
        name: ">",
        nodeType: "tag",
        parentAccepts: "inline",
        emits: "block",
      },
    ]);

    const dupCap = renderSource("[:table]\n  [@caption] First\n  [@caption] Second\n  a [+] b");
    expect(dupCap.errors).toEqual([
      {
        type: "too_many_slots",
        name: "table",
        slotName: "caption",
        count: 2,
        nodeType: "block",
        parentAccepts: "blocks",
      },
    ]);
  });

  it("renders table headers ([++th], [+th]), alignment, colspan/rowspan, and span-aware padding", () => {
    expectOk(
      '[:table]\n  [@caption] Quarterly [*Results]\n  [++th] Metric [+align="right"] Q1 [+align="right"] Q2\n  [++] [+th] Revenue [+align="right"] $120k [+align="right"] $145k',
      '<table><caption>Quarterly <i>Results</i></caption><thead><tr><th><p>Metric</p></th><th style="text-align: right"><p>Q1</p></th><th style="text-align: right"><p>Q2</p></th></tr></thead><tbody><tr><th><p>Revenue</p></th><td style="text-align: right"><p>$120k</p></td><td style="text-align: right"><p>$145k</p></td></tr></tbody></table>',
    );
    expectOk(
      '[:table]\n  [++th align="center"] [+colspan=2] Summary\n  [++] A [+] B',
      '<table><thead><tr><th style="text-align: center" colspan="2"><p>Summary</p></th></tr></thead><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>',
    );
    expectOk(
      "[:table]\n  [++] [+rowspan=2] Group [+] A\n  [++] B",
      '<table><tbody><tr><td rowspan="2"><p>Group</p></td><td><p>A</p></td></tr><tr><td><p>B</p></td><td></td></tr></tbody></table>',
    );
  });

  it("supports standard element attributes on [~], [img], [;;;], [\"], ['], [>], and [ol]", () => {
    expectOk(
      '[~@"https://example.com" Click [**here]]',
      '<p><a href="https://example.com/" rel="noopener noreferrer">Click <b>here</b></a></p>',
    );
    expectOk('[~@"./docs/"]', '<p><a href="./docs/">./docs/</a></p>');
    expect(renderSource("[~[**example.com]]").errors[0]?.type).toBe("element_error");
    expect(renderSource('[~@"javascript:alert(1)" x]').errors[0]?.type).toBe("element_error");

    expectOk(
      '[:img "./cat.png" alt="A sleeping cat"]',
      '<img src="./cat.png" alt="A sleeping cat">',
    );
    expectOk('[img@"./cat.png" A sleeping cat]', '<img src="./cat.png" alt="A sleeping cat">');

    expectOk(
      '[:;;; "ts"] :::\n  const x = 1;',
      '<pre class="hl"><code><span class="tok" data-lang="ts">const x = 1;</span></code></pre>',
      fullRenderer,
    );
    expect(renderSource('[:;;; "ts" lang=ts] x', fullRenderer).errors[0]?.type).toBe(
      "too_many_attrs",
    );

    expectOk('["@"angle" title] [\'@"corner" note]', "<p>《title》 「note」</p>");
    expectOk(
      '[:> "warn"] Watch out.',
      '<blockquote class="yamd-bq-warn"><p>Watch out.</p></blockquote>',
    );
    expectOk(
      "[:ol start=5]\n  [+] Five\n  [+ value=10] Ten",
      '<ol start="5"><li><p>Five</p></li><li value="10"><p>Ten</p></li></ol>',
    );
  });
});
