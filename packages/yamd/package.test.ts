import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ensureSyntaxTree } from "@codemirror/language";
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
      "AttrSchema",
      "BlockNodeSchema",
      "FlagAttrSchema",
      "InlineLiteralNodeSchema",
      "KvAttrSchema",
      "LeafSlotBodySchema",
      "ListSlotBodySchema",
      "LiteralBlockNodeSchema",
      "SlotBodySchema",
      "SlotSchema",
      "TagNodeSchema",
      "TextNodeSchema",
      "ValueAttrSchema",
      "createRenderer",
      "defaultOnError",
      "escapeHtml",
      "foldRenderNodes",
      "normalizeUrl",
      "parse",
      "registerDefaultTags",
      "registerHighlightTags",
      "registerMathTags",
      "renderComponent",
      "renderElement",
      "renderError",
      "renderNodes",
      "renderNodesToHtml",
      "renderOk",
    ]);
  });

  it("parses and renders end-to-end via the built bundle with DI adapters and custom tags", () => {
    const renderer = yamd
      .registerDefaultTags(yamd.createRenderer(), {
        math: {
          render: (tex, { displayMode }) =>
            `<math data-d="${String(displayMode)}">${yamd.escapeHtml(tex)}</math>`,
        },
        highlight: { highlight: (code) => `<em>${yamd.escapeHtml(code)}</em>` },
      })
      .define("!", {
        type: "leaf",
        accepts: "blocks",
        emits: "block",
        render: (html) =>
          html ? yamd.renderOk(`<aside>${html}</aside>`) : yamd.renderError("Empty"),
      });

    const ast = yamd.parse(
      "[=Hi]\n\nWrite [**bold], [$x^2], and [~example.com].\n\n[:ul]\n  [+] One\n  [+] Two\n\n[:table]\n  a [+] b [++]\n  c [+] d\n  [@caption] Mini\n\n[:;;;] :::\n  a < b\n\n[:!] Note",
    );
    expect(yamd.AstSchema.safeParse(ast).success).toBe(true);

    const { html, errors } = renderer.render(ast);
    expect(errors).toEqual([]);
    expect(html).toBe(
      '<h1>Hi</h1><p>Write <b>bold</b>, <math data-d="false">x^2</math>, and <a href="https://example.com/" rel="noopener noreferrer">https://example.com/</a>.</p><ul><li><p>One</p></li><li><p>Two</p></li></ul><table><caption>Mini</caption><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table><pre class="hl"><code><em>a &lt; b</em></code></pre><aside><p>Note</p></aside>',
    );
  });

  it("highlights tags, blocks, slots, attributes, literals, gutters, and unclosed headers accurately in CodeMirror", () => {
    function collectTokens(doc: string): { readonly text: string; readonly type: string }[] {
      const state = EditorState.create({
        doc,
        extensions: [yamdHighlighting],
      });
      const tree = ensureSyntaxTree(state, doc.length, 1000);
      expect(tree).not.toBeNull();
      const tokens: { readonly text: string; readonly type: string }[] = [];
      tree?.iterate({
        enter: (node) => {
          if (node.type.name === "Document") return;
          tokens.push({ text: doc.slice(node.from, node.to), type: node.type.name });
        },
      });
      return tokens;
    }

    // Inline tag with @"..." shorthand and plain body
    expect(collectTokens('[~@"https://example.com" hi]')).toEqual([
      { text: "[", type: "angleBracket" },
      { text: "~", type: "tagName" },
      { text: '@"https://example.com"', type: "string" },
      { text: "]", type: "angleBracket" },
    ]);

    // Inline tag with @(...) KV + flag attributes
    expect(collectTokens('[~@(href="https://a.com" newtab) hi]')).toEqual([
      { text: "[", type: "angleBracket" },
      { text: "~", type: "tagName" },
      { text: "@(", type: "angleBracket" },
      { text: "href", type: "attributeName" },
      { text: "=", type: "operator" },
      { text: '"https://a.com"', type: "string" },
      { text: "newtab", type: "attributeName" },
      { text: ")", type: "angleBracket" },
      { text: "]", type: "angleBracket" },
    ]);

    // Block + table slot headers with compact attributes
    expect(collectTokens('[:table]\n  [++th] A [+align="right"] B')).toEqual([
      { text: "[:", type: "angleBracket" },
      { text: "table", type: "tagName" },
      { text: "]", type: "angleBracket" },
      { text: "[", type: "angleBracket" },
      { text: "++", type: "atom" },
      { text: "th", type: "attributeName" },
      { text: "]", type: "angleBracket" },
      { text: "[", type: "angleBracket" },
      { text: "+", type: "atom" },
      { text: "align", type: "attributeName" },
      { text: "=", type: "operator" },
      { text: '"right"', type: "string" },
      { text: "]", type: "angleBracket" },
    ]);

    // Level-1 block header with unquoted flag and level-1 inline attr containing level-0 [0]
    expect(collectTokens("[<:> th>]\n[<~@(data=arr[0]) x>]")).toEqual([
      { text: "[<:", type: "angleBracket" },
      { text: ">", type: "tagName" },
      { text: "th", type: "attributeName" },
      { text: ">]", type: "angleBracket" },
      { text: "[<", type: "angleBracket" },
      { text: "~", type: "tagName" },
      { text: "@(", type: "angleBracket" },
      { text: "data", type: "attributeName" },
      { text: "=", type: "operator" },
      { text: "arr[0]", type: "attributeName" },
      { text: ")", type: "angleBracket" },
      { text: ">]", type: "angleBracket" },
    ]);

    // Unclosed header attr list cleanly pops its level before ::: so raw literal block still highlights
    expect(collectTokens('[:;;; "ts" :::\n  const x = 1;\n[**after]')).toEqual([
      { text: "[:", type: "angleBracket" },
      { text: ";;;", type: "tagName" },
      { text: '"ts"', type: "string" },
      { text: ":::", type: "keyword" },
      { text: "const x = 1;", type: "string" },
      { text: "[", type: "angleBracket" },
      { text: "**", type: "tagName" },
      { text: "]", type: "angleBracket" },
    ]);

    // Guttered literal block highlights gutter prefix + pipe as atom
    expect(collectTokens("[:;;;] :::|\n  | const x = 1;")).toEqual([
      { text: "[:", type: "angleBracket" },
      { text: ";;;", type: "tagName" },
      { text: "]", type: "angleBracket" },
      { text: ":::|", type: "keyword" },
      { text: "  |", type: "atom" },
      { text: " const x = 1;", type: "string" },
    ]);
  });

  it("loads .yamd docs via yamd/astro with title extraction, heading IDs, and Starlight IDs", async () => {
    expect(slugifyHeading("1. Hello, yamd!")).toBe("1-hello-yamd");
    expect(slugifyHeading("   ")).toBe("section");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yamd-astro-test-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "index.yamd"),
        "[=Home Page]\n\nIntro\n\n[==Section]\n\nBody\n\n[==Section]\n\nSecond",
        "utf8",
      );
      fs.writeFileSync(path.join(tmpDir, "_draft.yamd"), "[=Ignored]", "utf8");
      fs.mkdirSync(path.join(tmpDir, "guides"));
      fs.writeFileSync(
        path.join(tmpDir, "guides", "getting-started.yamd"),
        "No leading heading here.\n\n[==Details]",
        "utf8",
      );

      type StoredEntry = {
        id: string;
        data: Record<string, unknown>;
        rendered?: {
          html: string;
          metadata?: { headings?: unknown[]; nodes?: yamd.RenderNode[] };
        };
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
        '<p>Intro</p><h2 id="section">Section</h2><p>Body</p><h2 id="section-1">Section</h2><p>Second</p>',
      );
      expect(home?.rendered?.metadata?.headings).toEqual([
        { depth: 2, slug: "section", text: "Section" },
        { depth: 2, slug: "section-1", text: "Section" },
      ]);
      expect(home?.rendered?.metadata?.nodes).toEqual([
        {
          type: "html",
          html: '<p>Intro</p><h2 id="section">Section</h2><p>Body</p><h2 id="section-1">Section</h2><p>Second</p>',
        },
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

  it("verifies all executable [:example] Input -> Output pairs and [ref] links in docs/spec/index.yamd", () => {
    const specPath = path.resolve(import.meta.dirname, "../../docs/spec/index.yamd");
    const specAst = yamd.parse(fs.readFileSync(specPath, "utf8"));

    const exampleRenderer = yamd.registerDefaultTags(yamd.createRenderer(), {
      math: { render: (tex) => `<math>${yamd.escapeHtml(tex)}</math>` },
      highlight: { highlight: (code) => yamd.escapeHtml(code) },
    });

    function readExampleId(attrs: readonly yamd.Attr[]): string | null {
      for (const attr of attrs) {
        if (attr.type === "value") return attr.value.trim();
        if (attr.type === "kv" && attr.key === "id") return attr.value.trim();
      }
      return null;
    }

    const exampleIds = new Map<string, number>();
    const duplicateIds = new Set<string>();
    let indexedCount = 0;

    function scanNodes(list: readonly yamd.AstNode[]): void {
      for (const node of list) {
        if (node.type !== "tag" && node.type !== "block") continue;
        if (node.name === "example") {
          indexedCount += 1;
          const id = readExampleId(node.attrs);
          if (id != null && id.length > 0) {
            if (exampleIds.has(id)) {
              duplicateIds.add(id);
            } else {
              exampleIds.set(id, indexedCount);
            }
          }
        } else {
          if (node.body.type === "leaf") {
            scanNodes(node.body.children);
          } else {
            for (const item of node.body.items) {
              if (item.body.type === "leaf") scanNodes(item.body.children);
            }
          }
        }
      }
    }
    scanNodes(specAst);

    let totalExamples = 0;
    let verifiedCount = 0;
    let resolvedRefs = 0;

    const specRenderer = yamd
      .registerDefaultTags(yamd.createRenderer(), {
        math: { render: (tex) => `<math>${yamd.escapeHtml(tex)}</math>` },
        highlight: { highlight: (code) => yamd.escapeHtml(code) },
      })
      .define("example", {
        type: "leaf",
        accepts: "blocks",
        emits: "block",
        attrs: {
          id: { type: "string", default: true },
        },
        slots: {
          title: { accepts: "inline", count: "required" },
          in: { accepts: "plain", count: "required" },
          out: { accepts: "plain", count: "optional" },
        },
        render: (_note, slots, _nodes, attrs) => {
          totalExamples++;
          if (attrs.id != null) {
            const customId = attrs.id.trim();
            if (customId.length === 0) {
              return yamd.renderError('Example "id" attribute must not be empty');
            }
            if (duplicateIds.has(customId)) {
              return yamd.renderError(`Duplicate example id "${customId}"`);
            }
          }
          const title = `Example ${String(totalExamples)} — ${slots.title.body.value}`;
          const input = slots.in.body.value;
          if (slots.out != null) {
            verifiedCount++;
            const actual = exampleRenderer.render(yamd.parse(input)).html;
            expect(actual, title).toBe(slots.out.body.value);
          }
          return yamd.renderOk("");
        },
      })
      .define("ref", {
        type: "leaf",
        accepts: "plain",
        emits: "inline",
        render: (rawId) => {
          const id = rawId.trim();
          const num = exampleIds.get(id);
          if (num == null) {
            return yamd.renderError(`Unknown reference "${id}"`);
          }
          resolvedRefs++;
          return yamd.renderOk(String(num));
        },
      });

    expect(specRenderer.render(specAst).errors).toEqual([]);
    expect(totalExamples).toBe(66);
    expect(verifiedCount).toBeGreaterThanOrEqual(61);
    expect(resolvedRefs).toBe(3);
  });
});
