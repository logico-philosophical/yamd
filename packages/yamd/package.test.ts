import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { EditorState } from "@codemirror/state";
import type { LoaderContext } from "astro/loaders";
import { describe, expect, it } from "vitest";
import { slugifyHeading, yamdLoader } from "./dist/astro.js";
import { yamdHighlighting } from "./dist/codemirror.js";
import * as yamd from "./dist/index.js";

const distDir = path.resolve(import.meta.dirname, "dist");

describe("yamd built package portability & bundle hygiene", () => {
  it("emits zero Node built-ins, zero DOM globals, zero peggy, and zero internal @yamd/* imports", () => {
    const indexJs = fs.readFileSync(path.join(distDir, "index.js"), "utf8");
    const indexDts = fs.readFileSync(path.join(distDir, "index.d.ts"), "utf8");
    const cmJs = fs.readFileSync(path.join(distDir, "codemirror.js"), "utf8");
    const cmDts = fs.readFileSync(path.join(distDir, "codemirror.d.ts"), "utf8");
    const astroJs = fs.readFileSync(path.join(distDir, "astro.js"), "utf8");
    const astroDts = fs.readFileSync(path.join(distDir, "astro.d.ts"), "utf8");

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

    for (const [label, content] of [
      ["dist/astro.js", astroJs],
      ["dist/astro.d.ts", astroDts],
    ] as const) {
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

  it("loads .yamd docs via yamd/astro with title extraction, heading IDs, and Starlight IDs", async () => {
    expect(slugifyHeading("1. Hello, yamd!")).toBe("1-hello-yamd");
    expect(slugifyHeading("   ")).toBe("section");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yamd-astro-test-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "index.yamd"),
        "[=Home Page]\n\nIntro\n\n[==Section]\n\nBody\n\n[==Section]\n\nSecond",
        "utf8"
      );
      fs.writeFileSync(path.join(tmpDir, "_draft.yamd"), "[=Ignored]", "utf8");
      fs.mkdirSync(path.join(tmpDir, "guides"));
      fs.writeFileSync(
        path.join(tmpDir, "guides", "getting-started.yamd"),
        "No leading heading here.\n\n[==Details]",
        "utf8"
      );

      type StoredEntry = {
        id: string;
        data: Record<string, unknown>;
        rendered?: { html: string; metadata?: { headings?: unknown[] } };
      };
      const entries = new Map<string, StoredEntry>();

      const context = {
        collection: "docs",
        config: { root: pathToFileURL(`${tmpDir}${path.sep}`) },
        store: {
          clear: () => {
            entries.clear();
          },
          set: (entry: StoredEntry) => {
            entries.set(entry.id, entry);
            return true;
          },
          delete: (id: string) => {
            entries.delete(id);
          },
        },
        parseData: ({ data }: { data: Record<string, unknown> }) => Promise.resolve(data),
        generateDigest: (value: string) => `digest:${String(value.length)}`,
      } as unknown as LoaderContext;

      const loader = yamdLoader({
        base: tmpDir,
        getEntryData: ({ id }) => ({ customId: id }),
      });
      await loader.load(context);

      expect([...entries.keys()].sort()).toEqual(["guides/getting-started", "index"]);

      const home = entries.get("index");
      expect(home?.data).toEqual({ title: "Home Page", customId: "index" });
      expect(home?.rendered?.html).toBe(
        '<p>Intro</p><h2 id="section">Section</h2><p>Body</p><h2 id="section-1">Section</h2><p>Second</p>'
      );
      expect(home?.rendered?.metadata?.headings).toEqual([
        { depth: 2, slug: "section", text: "Section" },
        { depth: 2, slug: "section-1", text: "Section" },
      ]);

      const guide = entries.get("guides/getting-started");
      expect(guide?.data).toEqual({ title: "Getting Started", customId: "guides/getting-started" });
      expect(guide?.rendered?.metadata?.headings).toEqual([
        { depth: 2, slug: "details", text: "Details" },
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("verifies all executable Input -> Output examples in docs/spec/index.yamd", () => {
    const specPath = path.resolve(import.meta.dirname, "../../docs/spec/index.yamd");
    const specAst = yamd.parse(fs.readFileSync(specPath, "utf8"));
    const renderer = yamd.registerDefaultTags(yamd.createRenderer(), {
      math: { render: (tex) => `<math>${yamd.escapeHtml(tex)}</math>` },
      highlight: { highlight: (code) => yamd.escapeHtml(code) },
    });

    expect(renderer.render(specAst).errors).toEqual([]);

    type PreBlockResult = { type: "none" } | { type: "text"; value: string };

    const getPreBlockText = (node: yamd.AstNode): PreBlockResult => {
      if (node.type !== "block" || node.name !== ";;" || node.body.type !== "leaf") {
        return { type: "none" };
      }
      let value = "";
      for (const child of node.body.children) {
        if (child.type === "literal_block") {
          for (const inner of child.children) {
            if (inner.type === "text") value += inner.value;
          }
        } else if (child.type === "text") {
          value += child.value;
        }
      }
      return { type: "text", value };
    };

    type ExampleState =
      | { type: "idle" }
      | { type: "expect_input" }
      | { type: "have_input"; input: string }
      | { type: "expect_output"; input: string };

    let state: ExampleState = { type: "idle" };
    let currentExample = "";
    let verifiedCount = 0;

    for (const node of specAst) {
      if (node.type === "tag" && node.name === "**" && node.body.type === "leaf") {
        const label = node.body.children
          .map((c) => (c.type === "text" ? c.value : ""))
          .join("");
        if (label.startsWith("Example ")) {
          currentExample = label;
          state = { type: "idle" };
        }
      } else if (node.type === "text") {
        if (/(?:^|\n)Input(?: \([^)]*\))?:\s*$/.test(node.value)) {
          state = { type: "expect_input" };
        } else if (
          state.type === "have_input" &&
          /(?:^|\n)Output(?: \([^)]*\))?:\s*$/.test(node.value)
        ) {
          state = { type: "expect_output", input: state.input };
        }
      } else if (node.type === "block" && node.name === ";;") {
        const blockText = getPreBlockText(node);
        if (blockText.type === "none") continue;
        if (state.type === "expect_input") {
          state = { type: "have_input", input: blockText.value };
        } else if (state.type === "expect_output") {
          verifiedCount++;
          const actual = renderer.render(yamd.parse(state.input)).html;
          expect(actual, currentExample).toBe(blockText.value);
          state = { type: "idle" };
        }
      }
    }

    expect(verifiedCount).toBeGreaterThanOrEqual(50);
  });
});
