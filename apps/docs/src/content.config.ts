import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import katex from "katex";
import {
  createRenderer,
  escapeHtml,
  registerDefaultTags,
  renderComponent,
  renderError,
  renderOk,
  type AstNode,
  type Renderer,
  type SlotBody,
} from "yamd";
import { yamdLoader } from "yamd/astro";

const tsParser = javascriptLanguage.parser.configure({ dialect: "ts" });

type ExampleTarget = {
  readonly number: number;
  readonly anchorId: string;
};

type ExampleIndex = {
  readonly byId: ReadonlyMap<string, ExampleTarget>;
  readonly duplicates: ReadonlySet<string>;
};

function assertNever(value: never): never {
  throw new Error(`Unexpected AST node: ${JSON.stringify(value)}`);
}

function extractPlainText(node: AstNode): string {
  switch (node.type) {
    case "text":
    case "inline_literal":
      return node.value;
    case "literal_block":
      return node.children.map(extractPlainText).join("");
    case "tag":
    case "block":
      return extractSlotBodyText(node.body);
    default:
      return assertNever(node);
  }
}

function extractSlotBodyText(body: SlotBody): string {
  switch (body.type) {
    case "leaf":
      return body.children.map(extractPlainText).join("");
    case "list":
      return body.items.map((item) => extractSlotBodyText(item.body)).join("");
    default:
      return assertNever(body);
  }
}

function indexExamples(nodes: readonly AstNode[]): ExampleIndex {
  const byId = new Map<string, ExampleTarget>();
  const duplicates = new Set<string>();
  let count = 0;

  function visitSlotBody(body: SlotBody): void {
    switch (body.type) {
      case "leaf":
        visitList(body.children);
        break;
      case "list":
        for (const item of body.items) {
          for (const entries of Object.values(item.named)) {
            for (const entry of entries) {
              visitSlotBody(entry.body);
            }
          }
          visitSlotBody(item.body);
        }
        break;
      default:
        assertNever(body);
    }
  }

  function visitList(list: readonly AstNode[]): void {
    for (const node of list) {
      switch (node.type) {
        case "text":
        case "inline_literal":
        case "literal_block":
          break;
        case "tag":
        case "block":
          if (node.name === "example") {
            count += 1;
            if (Object.hasOwn(node.named, "id") && node.named.id.length === 1) {
              const id = extractSlotBodyText(node.named.id[0].body).trim();
              if (id.length > 0) {
                if (byId.has(id)) {
                  duplicates.add(id);
                } else {
                  byId.set(id, { number: count, anchorId: `example-${id}` });
                }
              }
            }
          } else {
            for (const entries of Object.values(node.named)) {
              for (const entry of entries) {
                visitSlotBody(entry.body);
              }
            }
            visitSlotBody(node.body);
          }
          break;
        default:
          assertNever(node);
      }
    }
  }

  visitList(nodes);
  return { byId, duplicates };
}

function createDocsRenderer(): Renderer {
  let exampleIndex: ExampleIndex = { byId: new Map(), duplicates: new Set() };
  let exampleCount = 0;

  const base = registerDefaultTags(createRenderer(), {
    math: {
      render: (tex, { displayMode }) =>
        katex.renderToString(tex, { displayMode, throwOnError: false }),
    },
    highlight: {
      highlight: (code) => {
        const tree = tsParser.parse(code);
        let out = "";
        let pos = 0;
        highlightTree(tree, classHighlighter, (from, to, classes) => {
          if (from > pos) {
            out += escapeHtml(code.slice(pos, from));
          }
          out += `<span class="${classes}">${escapeHtml(code.slice(from, to))}</span>`;
          pos = to;
        });
        if (pos < code.length) {
          out += escapeHtml(code.slice(pos));
        }
        return out;
      },
    },
  })
    .define("example", {
      type: "leaf",
      accepts: "blocks",
      emits: "block",
      slots: {
        id: { accepts: "plain", count: "optional" },
        title: { accepts: "inline", count: "required" },
        in: { accepts: "plain", count: "required" },
        out: { accepts: "plain", count: "optional" },
      },
      render: (_noteHtml, slots, noteNodes) => {
        exampleCount += 1;
        let anchorId = `example-${String(exampleCount)}`;
        if (slots.id != null) {
          const customId = slots.id.body.value.trim();
          if (customId.length === 0) {
            return renderError('Example "id" slot must not be empty');
          }
          if (exampleIndex.duplicates.has(customId)) {
            return renderError(`Duplicate example id "${customId}"`);
          }
          anchorId = `example-${customId}`;
        }
        return renderComponent(
          "example",
          {
            anchorId,
            titleHtml: `Example ${String(exampleCount)} — ${slots.title.body.value}`,
            input: slots.in.body.value,
            output:
              slots.out != null
                ? { type: "html", value: slots.out.body.value }
                : { type: "none" },
          },
          noteNodes.length > 0 ? { children: noteNodes } : {}
        );
      },
    })
    .define("ref", {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: (rawId) => {
        const id = rawId.trim();
        if (id.length === 0) {
          return renderError("Reference id must not be empty");
        }
        const target = exampleIndex.byId.get(id);
        if (target == null) {
          return renderError(`Unknown reference "${id}"`);
        }
        return renderOk(
          `<a href="#${escapeHtml(target.anchorId)}">${String(target.number)}</a>`
        );
      },
    });

  function resetForDocument(nodes: readonly AstNode[]): void {
    exampleIndex = indexExamples(nodes);
    exampleCount = 0;
  }

  const wrapped: Renderer = {
    define: (name, def) => {
      base.define(name, def);
      return wrapped;
    },
    has: (name) => base.has(name),
    render: (nodes) => {
      resetForDocument(nodes);
      return base.render(nodes);
    },
    renderTree: (nodes) => {
      resetForDocument(nodes);
      return base.renderTree(nodes);
    },
  };

  return wrapped;
}

const renderer = createDocsRenderer();

const PAGE_DESCRIPTIONS: Record<string, string> = {
  index:
    "Documentation for yamd — a heavyweight markup language that can do lightweight stuff too.",
  setup:
    "All ways to set up your environment for writing yamd: browser playground, npm library, math/highlighting adapters, CodeMirror 6, and Astro Starlight.",
  basics:
    "Learn how to write yamd: formatting, headings, blocks, lists, tables, literals, level escalation, and math.",
  spec:
    "Complete, implementation-independent yamd Language Specification with exhaustive examples covering syntax, indentation, literals, slots, evaluation, auto-paragraphs, errors, and standard elements.",
  "library/api":
    "Complete public exports (yamd, yamd/codemirror, yamd/astro, yamd/styles.css) and SemVer stability guarantees.",
  "library/ast":
    "Concrete JavaScript/TypeScript 5-node AST types, recursive Slot model, and Zod v4 validation schemas.",
  "library/custom-elements":
    "Defining custom leaf, list, grid, and structured elements, validating named slots, injecting adapters, and customizing errors.",
  "library/integrations":
    "Using yamd/astro with Astro Starlight, yamd/codemirror in CodeMirror 6, and theming yamd/styles.css.",
};

export const collections = {
  docs: defineCollection({
    loader: yamdLoader({
      base: "../../docs",
      renderer,
      getEntryData: ({ id, relativePath }) => {
        const editUrl = `https://github.com/logico-philosophical/yamd/edit/main/docs/${relativePath}`;
        return Object.hasOwn(PAGE_DESCRIPTIONS, id)
          ? { description: PAGE_DESCRIPTIONS[id], editUrl }
          : { editUrl };
      },
    }),
    schema: docsSchema(),
  }),
};
