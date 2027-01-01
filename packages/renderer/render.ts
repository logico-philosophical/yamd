import type { AstNode, BlockNode, Slot, SlotBody, TagNode } from "@yamd/parser/ast";
import { assertNever, matchObject, matchString } from "@yamd/utils";

export type Emits = "plain" | "inline" | "block";
export type Accepts = "plain" | "inline" | "blocks";
export type SlotCardinality = "optional" | "required" | "many";

export type SlotSpec = {
  accepts: Accepts;
  dimension?: number;
  cardinality?: SlotCardinality;
};

export type EvaluatedSlotBody =
  | { readonly type: "leaf"; readonly value: string }
  | {
      readonly type: "list";
      readonly dimension: number;
      readonly items: readonly EvaluatedSlot[];
    };

export type EvaluatedSlot = {
  readonly named: Readonly<Record<string, readonly EvaluatedSlot[]>>;
  readonly body: EvaluatedSlotBody;
};

export type EvaluatedNamedSlots = Partial<Readonly<Record<string, readonly EvaluatedSlot[]>>>;

export type ElementRenderOk = {
  readonly type: "ok";
  readonly value: string;
};

export type ElementRenderError = {
  readonly type: "error";
  readonly message: string;
};

export type ElementRenderResult = ElementRenderOk | ElementRenderError;

export function renderOk(value: string): ElementRenderOk {
  return { type: "ok", value };
}

export function renderError(message: string): ElementRenderError {
  return { type: "error", message };
}

export type LeafElementDef = {
  type: "leaf";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (content: string, slots: EvaluatedNamedSlots) => ElementRenderResult;
};

export type ListElementDef = {
  type: "list";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: {
    items: readonly string[];
    slots: EvaluatedNamedSlots;
  }) => ElementRenderResult;
};

export type GridElementDef = {
  type: "grid";
  accepts: Accepts;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: {
    rows: readonly (readonly string[])[];
    slots: EvaluatedNamedSlots;
  }) => ElementRenderResult;
};

export type StructuredElementDef = {
  type: "structured";
  accepts: Accepts;
  dimension: number;
  emits: Emits;
  slots?: Readonly<Record<string, SlotSpec>>;
  render: (input: {
    body: EvaluatedSlotBody;
    slots: EvaluatedNamedSlots;
  }) => ElementRenderResult;
};

export type ElementDef =
  | LeafElementDef
  | ListElementDef
  | GridElementDef
  | StructuredElementDef;

export type RenderError =
  | {
      type: "unknown_element";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "incompatible_content";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
      emits: Emits;
    }
  | {
      type: "unknown_slot";
      name: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "missing_slot";
      name: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "too_many_slots";
      name: string;
      slotName: string;
      count: number;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "invalid_dimension";
      name: string;
      slotName: string;
      expected: number;
      actual: number;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "element_error";
      name: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
      message: string;
    }
  | {
      type: "missing_paragraph_def";
    };

export type RendererOptions = {
  onError?: (error: RenderError) => string;
};

export type RenderResult = {
  html: string;
  errors: RenderError[];
};

export type Renderer = {
  define: (name: string | readonly string[], def: ElementDef) => Renderer;
  has: (name: string) => boolean;
  render: (nodes: readonly AstNode[]) => RenderResult;
};

type EvaluatedItem =
  | { type: "source_text"; value: string }
  | { type: "plain"; value: string }
  | { type: "inline"; html: string }
  | { type: "block"; html: string };

type InlineItem = Exclude<EvaluatedItem, { type: "block" }>;

const BLANK_LINE_RE = /(?:\r\n|\n|\r)(?:[ \t]*(?:\r\n|\n|\r))+/;
const CLOSING_DEDENT_RE = /^(?:\r\n|\n|\r)[ \t]*$/;
const WHITESPACE_ONLY_RE = /^[ \t\r\n]*$/;

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatError(error: RenderError): string {
  return matchObject(error, {
    unknown_element: (e) => `Unknown element "${e.name}"`,
    incompatible_content: (e) =>
      `Element "${e.name}" emits "${e.emits}", not accepted by "${e.parentAccepts}"`,
    unknown_slot: (e) => `Unknown slot "${e.slotName}" on element "${e.name}"`,
    missing_slot: (e) => `Missing required slot "${e.slotName}" on element "${e.name}"`,
    too_many_slots: (e) =>
      `Slot "${e.slotName}" on element "${e.name}" expects at most 1 entry, got ${String(e.count)}`,
    invalid_dimension: (e) => {
      const target = e.slotName === "" ? `element "${e.name}"` : `slot "${e.slotName}" on "${e.name}"`;
      return `Invalid dimension on ${target}: expected at most ${String(e.expected)}D, got ${String(e.actual)}D`;
    },
    element_error: (e) => `[${e.name}]: ${e.message}`,
    missing_paragraph_def: () => 'Missing required "p" element definition for auto-paragraph',
  });
}

export function defaultOnError(error: RenderError): string {
  const message = formatError(error);
  const isPlainContext = matchObject(error, {
    unknown_element: (e) => e.parentAccepts === "plain",
    incompatible_content: (e) => e.parentAccepts === "plain",
    unknown_slot: (e) => e.parentAccepts === "plain",
    missing_slot: (e) => e.parentAccepts === "plain",
    too_many_slots: (e) => e.parentAccepts === "plain",
    invalid_dimension: (e) => e.parentAccepts === "plain",
    element_error: (e) => e.parentAccepts === "plain",
    missing_paragraph_def: () => false,
  });
  if (isPlainContext) {
    return `[error: ${message}]`;
  }
  return `<span class="yamd-error">${escapeHtml(message)}</span>`;
}

function isCompatible(accepts: Accepts, emits: Emits): boolean {
  return matchString(accepts, {
    plain: () => emits === "plain",
    inline: () => emits !== "block",
    blocks: () => true,
  });
}

function trimSourceTextEdges(items: readonly InlineItem[]): InlineItem[] {
  const trimmed = [...items];
  while (trimmed.length > 0) {
    const first = trimmed[0];
    if (first.type !== "source_text") break;
    const next = first.value.replace(/^[ \t\r\n]+/, "");
    if (!next) {
      trimmed.shift();
    } else {
      trimmed[0] = { type: "source_text", value: next };
      break;
    }
  }
  while (trimmed.length > 0) {
    const last = trimmed[trimmed.length - 1];
    if (last.type !== "source_text") break;
    const next = last.value.replace(/[ \t\r\n]+$/, "");
    if (!next) {
      trimmed.pop();
    } else {
      trimmed[trimmed.length - 1] = { type: "source_text", value: next };
      break;
    }
  }
  return trimmed;
}

function renderInlineItems(items: readonly InlineItem[]): string {
  let out = "";
  for (const item of items) {
    out += matchObject(item, {
      source_text: (t) => escapeHtml(t.value),
      plain: (p) => escapeHtml(p.value),
      inline: (i) => i.html,
    });
  }
  return out;
}

function isEmptyNodes(nodes: readonly AstNode[]): boolean {
  for (const node of nodes) {
    if (node.type !== "text" || !WHITESPACE_ONLY_RE.test(node.value)) return false;
  }
  return true;
}

function slotBodyDimension(body: SlotBody): number {
  return matchObject(body, {
    leaf: () => 0,
    list: (l) => l.dimension,
  });
}

function snapshotSlots(
  slots: Readonly<Record<string, SlotSpec>> | undefined
): Readonly<Record<string, SlotSpec>> | undefined {
  if (slots == null) return undefined;
  const copy: Record<string, SlotSpec> = {};
  for (const [key, spec] of Object.entries(slots)) {
    copy[key] = { ...spec };
  }
  return copy;
}

function snapshotDef(def: ElementDef): ElementDef {
  const slots = snapshotSlots(def.slots);
  return matchObject(def, {
    leaf: (d): LeafElementDef => ({
      type: "leaf",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render,
    }),
    list: (d): ListElementDef => ({
      type: "list",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render,
    }),
    grid: (d): GridElementDef => ({
      type: "grid",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render,
    }),
    structured: (d): StructuredElementDef => ({
      type: "structured",
      accepts: d.accepts,
      dimension: d.dimension,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render,
    }),
  });
}

function extractLeafStrings(body: EvaluatedSlotBody): string[] {
  return matchObject(body, {
    leaf: (l) => [l.value],
    list: (l) =>
      l.items.map((item) =>
        matchObject(item.body, {
          leaf: (leaf) => leaf.value,
          list: () => "",
        })
      ),
  });
}

function extractGridStrings(body: EvaluatedSlotBody): string[][] {
  return matchObject(body, {
    leaf: (l) => [[l.value]],
    list: (l) => l.items.map((row) => extractLeafStrings(row.body)),
  });
}

export function createRenderer(options: RendererOptions = {}): Renderer {
  const defs = new Map<string, ElementDef>();
  const onError = options.onError ?? defaultOnError;

  const renderer: Renderer = {
    define: (name, def) => {
      const entry = snapshotDef(def);
      if (typeof name === "string") {
        defs.set(name, entry);
      } else {
        for (const alias of name) {
          defs.set(alias, entry);
        }
      }
      return renderer;
    },

    has: (name) => defs.has(name),

    render: (nodes) => {
      const errors: RenderError[] = [];

      function pushErrorItem(
        out: EvaluatedItem[],
        error: RenderError,
        parentAccepts: Accepts
      ): void {
        errors.push(error);
        const placeholder = onError(error);
        if (!placeholder) return;
        out.push(
          matchString(parentAccepts, {
            plain: (): EvaluatedItem => ({ type: "plain", value: placeholder }),
            inline: (): EvaluatedItem => ({ type: "inline", html: placeholder }),
            blocks: (): EvaluatedItem => ({ type: "inline", html: placeholder }),
          })
        );
      }

      function stripClosingDedent(children: readonly AstNode[]): readonly AstNode[] {
        if (children.length < 2) return children;
        const last = children[children.length - 1];
        const prev = children[children.length - 2];
        if (
          prev.type === "literal_block" &&
          last.type === "text" &&
          CLOSING_DEDENT_RE.test(last.value)
        ) {
          return children.slice(0, -1);
        }
        return children;
      }

      function evaluateSlotBody(
        body: SlotBody,
        accepts: Accepts,
        expectedDim: number,
        trimInline: boolean,
        stripTagDedent: boolean
      ): EvaluatedSlotBody {
        const actualDim = slotBodyDimension(body);

        if (expectedDim === 0) {
          return matchObject(body, {
            leaf: (leaf): EvaluatedSlotBody => {
              const children = stripTagDedent ? stripClosingDedent(leaf.children) : leaf.children;
              const evaluated = evaluateList(children, accepts, false);
              return { type: "leaf", value: assemble(evaluated, accepts, trimInline) };
            },
            list: () => ({ type: "leaf", value: "" }),
          });
        }

        // Empty 0D body inside a >=1D container yields an empty list (e.g. empty [@ul] or [@table]).
        if (body.type === "leaf" && isEmptyNodes(body.children)) {
          return { type: "list", dimension: expectedDim, items: [] };
        }

        // Promote lower-dimensional bodies (e.g. 0D single item or 1D single-row table) up to expectedDim.
        if (actualDim < expectedDim) {
          const inner = evaluateSlotBody(body, accepts, expectedDim - 1, true, false);
          return {
            type: "list",
            dimension: expectedDim,
            items: [{ named: {}, body: inner }],
          };
        }

        return matchObject(body, {
          leaf: () => ({ type: "list", dimension: expectedDim, items: [] }),
          list: (l): EvaluatedSlotBody => ({
            type: "list",
            dimension: expectedDim,
            items: l.items.map((item) => evaluateNestedSlot(item, accepts, expectedDim - 1)),
          }),
        });
      }

      function evaluateNestedSlot(
        slot: Slot,
        accepts: Accepts,
        expectedDim: number
      ): EvaluatedSlot {
        const evaluatedNamed: Record<string, readonly EvaluatedSlot[]> = {};
        for (const [key, list] of Object.entries(slot.named)) {
          evaluatedNamed[key] = list.map((entry) =>
            evaluateNestedSlot(entry, accepts, slotBodyDimension(entry.body))
          );
        }
        return {
          named: evaluatedNamed,
          body: evaluateSlotBody(slot.body, accepts, expectedDim, true, false),
        };
      }

      function evaluateElement(
        out: EvaluatedItem[],
        node: TagNode | BlockNode,
        parentAccepts: Accepts
      ): void {
        const def = defs.get(node.name) ?? null;
        if (def == null) {
          pushErrorItem(
            out,
            { type: "unknown_element", name: node.name, nodeType: node.type, parentAccepts },
            parentAccepts
          );
          return;
        }

        if (!isCompatible(parentAccepts, def.emits)) {
          pushErrorItem(
            out,
            {
              type: "incompatible_content",
              name: node.name,
              nodeType: node.type,
              parentAccepts,
              emits: def.emits,
            },
            parentAccepts
          );
          return;
        }

        const expectedDim = matchObject(def, {
          leaf: () => 0,
          list: () => 1,
          grid: () => 2,
          structured: (d) => d.dimension,
        });

        const actualDim = slotBodyDimension(node.body);
        if (actualDim > expectedDim) {
          pushErrorItem(
            out,
            {
              type: "invalid_dimension",
              name: node.name,
              slotName: "",
              expected: expectedDim,
              actual: actualDim,
              nodeType: node.type,
              parentAccepts,
            },
            parentAccepts
          );
          return;
        }

        const slotSpecs = def.slots ?? {};
        const evaluatedNamed: Record<string, readonly EvaluatedSlot[]> = {};

        for (const [slotName, slotEntries] of Object.entries(node.named)) {
          if (!Object.hasOwn(slotSpecs, slotName)) {
            pushErrorItem(
              out,
              {
                type: "unknown_slot",
                name: node.name,
                slotName,
                nodeType: node.type,
                parentAccepts,
              },
              parentAccepts
            );
            return;
          }

          const spec = slotSpecs[slotName];
          const cardinality = spec.cardinality ?? "optional";
          if (cardinality !== "many" && slotEntries.length > 1) {
            pushErrorItem(
              out,
              {
                type: "too_many_slots",
                name: node.name,
                slotName,
                count: slotEntries.length,
                nodeType: node.type,
                parentAccepts,
              },
              parentAccepts
            );
            return;
          }

          const specDim = spec.dimension ?? 0;
          const evaluatedEntries: EvaluatedSlot[] = [];
          for (const entry of slotEntries) {
            const entryDim = slotBodyDimension(entry.body);
            if (entryDim > specDim) {
              pushErrorItem(
                out,
                {
                  type: "invalid_dimension",
                  name: node.name,
                  slotName,
                  expected: specDim,
                  actual: entryDim,
                  nodeType: node.type,
                  parentAccepts,
                },
                parentAccepts
              );
              return;
            }
            evaluatedEntries.push(evaluateNestedSlot(entry, spec.accepts, specDim));
          }
          evaluatedNamed[slotName] = evaluatedEntries;
        }

        for (const [specName, spec] of Object.entries(slotSpecs)) {
          if (spec.cardinality === "required" && !Object.hasOwn(evaluatedNamed, specName)) {
            pushErrorItem(
              out,
              {
                type: "missing_slot",
                name: node.name,
                slotName: specName,
                nodeType: node.type,
                parentAccepts,
              },
              parentAccepts
            );
            return;
          }
        }

        const evaluatedBody = evaluateSlotBody(
          node.body,
          def.accepts,
          expectedDim,
          expectedDim > 0,
          node.type === "tag" && expectedDim === 0
        );

        const rendered = matchObject(def, {
          leaf: (d) =>
            d.render(
              matchObject(evaluatedBody, {
                leaf: (l) => l.value,
                list: () => "",
              }),
              evaluatedNamed
            ),
          list: (d) => d.render({ items: extractLeafStrings(evaluatedBody), slots: evaluatedNamed }),
          grid: (d) => d.render({ rows: extractGridStrings(evaluatedBody), slots: evaluatedNamed }),
          structured: (d) => d.render({ body: evaluatedBody, slots: evaluatedNamed }),
        });

        matchObject(rendered, {
          error: (err) => {
            pushErrorItem(
              out,
              {
                type: "element_error",
                name: node.name,
                nodeType: node.type,
                parentAccepts,
                message: err.message,
              },
              parentAccepts
            );
          },
          ok: (ok) => {
            out.push(
              matchString(def.emits, {
                plain: (): EvaluatedItem => ({ type: "plain", value: ok.value }),
                inline: (): EvaluatedItem => ({ type: "inline", html: ok.value }),
                block: (): EvaluatedItem => ({ type: "block", html: ok.value }),
              })
            );
          },
        });
      }

      function evaluateList(
        list: readonly AstNode[],
        parentAccepts: Accepts,
        inLiteralBlock: boolean
      ): EvaluatedItem[] {
        const out: EvaluatedItem[] = [];
        for (const node of list) {
          matchObject(node, {
            text: (n) => {
              out.push({ type: inLiteralBlock ? "plain" : "source_text", value: n.value });
            },
            inline_literal: (n) => {
              out.push({ type: "plain", value: n.value });
            },
            literal_block: (n) => {
              out.push(...evaluateList(n.children, parentAccepts, true));
            },
            tag: (n) => {
              evaluateElement(out, n, parentAccepts);
            },
            block: (n) => {
              evaluateElement(out, n, parentAccepts);
            },
          });
        }
        return out;
      }

      function assemble(
        items: readonly EvaluatedItem[],
        accepts: Accepts,
        trimInline: boolean
      ): string {
        return matchString(accepts, {
          plain: () => {
            let out = "";
            for (const item of items) {
              out += matchObject(item, {
                source_text: (t) => t.value,
                plain: (p) => p.value,
                inline: () => assertNever(item as never),
                block: () => assertNever(item as never),
              });
            }
            return out;
          },
          inline: () => {
            const inlineItems = items as readonly InlineItem[];
            return renderInlineItems(trimInline ? trimSourceTextEdges(inlineItems) : inlineItems);
          },
          blocks: () => {
            const blocks: string[] = [];
            let run: InlineItem[] = [];

            function flush(): void {
              const trimmedRun = trimSourceTextEdges(run);
              run = [];
              if (trimmedRun.length === 0) return;

              const inlineHtml = renderInlineItems(trimmedRun);
              const pDef = defs.get("p") ?? null;
              if (pDef == null || pDef.type !== "leaf") {
                const error: RenderError = { type: "missing_paragraph_def" };
                errors.push(error);
                const placeholder = onError(error);
                if (placeholder) blocks.push(placeholder);
                return;
              }

              matchObject(pDef.render(inlineHtml, {}), {
                error: (err) => {
                  const error: RenderError = {
                    type: "element_error",
                    name: "p",
                    nodeType: "block",
                    parentAccepts: "blocks",
                    message: err.message,
                  };
                  errors.push(error);
                  const placeholder = onError(error);
                  if (placeholder) blocks.push(placeholder);
                },
                ok: (ok) => {
                  blocks.push(ok.value);
                },
              });
            }

            for (const item of items) {
              matchObject(item, {
                block: (b) => {
                  flush();
                  blocks.push(b.html);
                },
                source_text: (t) => {
                  const parts = t.value.split(BLANK_LINE_RE);
                  for (let i = 0; i < parts.length; i++) {
                    if (i > 0) flush();
                    if (parts[i]) {
                      run.push({ type: "source_text", value: parts[i] });
                    }
                  }
                },
                plain: (p) => {
                  run.push(p);
                },
                inline: (i) => {
                  run.push(i);
                },
              });
            }
            flush();

            return blocks.join("");
          },
        });
      }

      const rootItems = evaluateList(nodes, "blocks", false);
      return { html: assemble(rootItems, "blocks", false), errors };
    },
  };

  return renderer;
}
