import fs from "node:fs";
import path from "node:path";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { yamdHighlighting } from "./dist/codemirror.js";
import * as yamd from "./dist/index.js";

const distDir = path.resolve(import.meta.dirname, "dist");

describe("yamd built package portability & bundle hygiene", () => {
  it("emits zero Node built-ins, zero DOM globals, zero peggy, and zero internal @yamd/* imports", () => {
    const indexJs = fs.readFileSync(path.join(distDir, "index.js"), "utf8");
    const indexDts = fs.readFileSync(path.join(distDir, "index.d.ts"), "utf8");
    const cmJs = fs.readFileSync(path.join(distDir, "codemirror.js"), "utf8");
    const cmDts = fs.readFileSync(path.join(distDir, "codemirror.d.ts"), "utf8");

    for (const [label, content] of [
      ["dist/index.js", indexJs],
      ["dist/index.d.ts", indexDts],
      ["dist/codemirror.js", cmJs],
      ["dist/codemirror.d.ts", cmDts],
    ] as const) {
      expect(content, `${label} should not reference node:*`).not.toMatch(/["']node:/);
      expect(content, `${label} should not reference internal @yamd/*`).not.toMatch(/["']@yamd\//);
      expect(content, `${label} should not import peggy`).not.toMatch(/["']peggy["']/);
    }

    expect(indexJs).not.toMatch(/\b(?:window|document|HTMLElement|process\.env)\b/);
    expect(indexJs).not.toMatch(/\brequire\s*\(/);
  });

  it("ships dist/styles.css with .yamd scope and all documented --yamd-* custom properties", () => {
    const css = fs.readFileSync(path.join(distDir, "styles.css"), "utf8");
    expect(css).toContain(".yamd");
    expect(css).toContain(".yamd-error");

    const requiredVars = [
      "--yamd-border",
      "--yamd-surface-subtle",
      "--yamd-accent",
      "--yamd-error-bg",
      "--yamd-error-text",
      "--yamd-error-border",
      "--yamd-mono",
    ];
    for (const cssVar of requiredVars) {
      expect(css, cssVar).toContain(cssVar);
    }
  });
});

describe("yamd built public API consumer smoke tests", () => {
  it("exports the complete documented runtime API surface", () => {
    expect(Object.keys(yamd).sort()).toEqual([
      "AstNodeSchema",
      "AstSchema",
      "BlockNodeSchema",
      "InlineLiteralNodeSchema",
      "LeafSlotBodySchema",
      "ListSlotBodySchema",
      "LiteralBlockNodeSchema",
      "SlotBodySchema",
      "SlotSchema",
      "TagNodeSchema",
      "TextNodeSchema",
      "createRenderer",
      "defaultOnError",
      "escapeHtml",
      "normalizeUrl",
      "parse",
      "registerDefaultTags",
      "registerHighlightTags",
      "registerMathTags",
      "renderError",
      "renderOk",
    ]);
  });

  it("parses and renders end-to-end via the built bundle with DI adapters and custom tags", () => {
    const renderer = yamd
      .registerDefaultTags(yamd.createRenderer(), {
        math: { render: (tex, { displayMode }) => `<math data-d="${String(displayMode)}">${yamd.escapeHtml(tex)}</math>` },
        highlight: { highlight: (code) => `<em>${yamd.escapeHtml(code)}</em>` },
      })
      .define("!", {
        type: "leaf",
        accepts: "blocks",
        emits: "block",
        render: (html) => (html ? yamd.renderOk(`<aside>${html}</aside>`) : yamd.renderError("Empty")),
      });

    const ast = yamd.parse(
      "[=Hi]\n\nWrite [**bold], [$x^2], and [~example.com].\n\n[@ul]\n  [+] One\n  [+] Two\n\n[@table]\n  a [+] b [++]\n  c [+] d\n  [:caption] Mini\n\n[@;;;] :::\n  a < b\n\n[@!] Note"
    );
    expect(yamd.AstSchema.safeParse(ast).success).toBe(true);

    const { html, errors } = renderer.render(ast);
    expect(errors).toEqual([]);
    expect(html).toBe(
      '<h1>Hi</h1><p>Write <b>bold</b>, <math data-d="false">x^2</math>, and <a href="https://example.com/" rel="noopener noreferrer">https://example.com/</a>.</p><ul><li><p>One</p></li><li><p>Two</p></li></ul><table><caption>Mini</caption><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table><pre class="hl"><code><em>a &lt; b</em></code></pre><aside><p>Note</p></aside>'
    );
  });

  it("loads yamd/codemirror cleanly in a CodeMirror EditorState", () => {
    const state = EditorState.create({
      doc: "[=Title]\n\n[@;;;] :::|\n  | const x = 1;",
      extensions: [yamdHighlighting],
    });
    expect(state.doc.lines).toBe(4);
  });
});
