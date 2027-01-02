import type { AstNode, BlockNode, Slot, SlotBody, TagNode } from "@yamd/parser/ast";
import { assertNever, matchObject, matchString } from "@yamd/utils";

export type Emits = "plain" | "inline" | "block";
export type Accepts = "plain" | "inline" | "blocks";
export type SlotCount = "optional" | "required" | "many";

export type HtmlRenderNode = {
  readonly type: "html";
  readonly html: string;
};

export type ElementRenderNode = {
  readonly type: "element";
  readonly tag: string;
  readonly attrs?: Readonly<Record<string, string>>;
  readonly children: readonly RenderNode[];
};

export type ComponentRenderNode = {
  readonly type: "component";
  readonly name: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children?: readonly RenderNode[];
  readonly slots?: Readonly<Record<string, readonly RenderNode[]>>;
};

export type RenderNode = HtmlRenderNode | ElementRenderNode | ComponentRenderNode;

export type RenderNodesToHtmlOptions = {
  onComponent?: (node: ComponentRenderNode) => string;
};

export type SlotSpec = {
  readonly accepts: Accepts;
  readonly dimension?: number;
  readonly count?: SlotCount;
};

export type SlotSpecMap = Readonly<Record<string, SlotSpec>>;

export type EvaluatedLeafBody = {
  readonly type: "leaf";
  readonly value: string;
  readonly nodes: readonly RenderNode[];
};

type DecrementDim<TDim extends number> = TDim extends 1
  ? 0
  : TDim extends 2
    ? 1
    : TDim extends 3
      ? 2
      : TDim extends 4
        ? 3
        : number;

export type EvaluatedListBody<TDim extends number = number> = {
  readonly type: "list";
  readonly dimension: TDim;
  readonly items: readonly EvaluatedSlot<DecrementDim<TDim>>[];
};

export type EvaluatedSlotBody<TDim extends number = number> = number extends TDim
  ? EvaluatedLeafBody | EvaluatedListBody<number>
  : TDim extends 0
    ? EvaluatedLeafBody
    : EvaluatedListBody<TDim>;

export type EvaluatedSlot<TDim extends number = number> = {
  readonly named: Readonly<Record<string, readonly EvaluatedSlot[]>>;
  readonly body: EvaluatedSlotBody<TDim>;
};

type SlotDimOf<TSpec extends SlotSpec> = [TSpec] extends [
  { readonly dimension: infer D extends number },
]
  ? D
  : "dimension" extends keyof TSpec
    ? NonNullable<TSpec["dimension"]> | 0
    : 0;

type SlotCountOf<TSpec extends SlotSpec> = [TSpec] extends [
  { readonly count: infer C extends SlotCount },
]
  ? C
  : "count" extends keyof TSpec
    ? NonNullable<TSpec["count"]> | "optional"
    : "optional";

type EvaluatedSlotForCount<TCount extends SlotCount, TDim extends number> =
  TCount extends "required"
    ? EvaluatedSlot<TDim>
    : TCount extends "optional"
      ? EvaluatedSlot<TDim> | null
      : TCount extends "many"
        ? readonly EvaluatedSlot<TDim>[]
        : never;

declare const NO_SLOTS: unique symbol;
type NoSlots = { readonly [NO_SLOTS]?: never };

export type EvaluatedNamedSlots<TSlots extends SlotSpecMap = SlotSpecMap> = [
  keyof TSlots & string,
] extends [never]
  ? NoSlots
  : {
      readonly [K in keyof TSlots & string]: EvaluatedSlotForCount<
        SlotCountOf<TSlots[K]>,
        SlotDimOf<TSlots[K]>
      >;
    };

export type ElementRenderOk = {
  readonly type: "ok";
  readonly value: string;
};

export type ElementRenderNodes = {
  readonly type: "nodes";
  readonly nodes: readonly RenderNode[];
};

export type ElementRenderError = {
  readonly type: "error";
  readonly message: string;
};

export type ElementRenderResult = ElementRenderOk | ElementRenderNodes | ElementRenderError;

export function renderOk(value: string): ElementRenderOk {
  return { type: "ok", value };
}

export function renderNodes(nodes: readonly RenderNode[]): ElementRenderNodes {
  return { type: "nodes", nodes };
}

export function renderElement(
  tag: string,
  children: readonly RenderNode[],
  attrs?: Readonly<Record<string, string>>
): ElementRenderNodes {
  const node: ElementRenderNode =
    attrs != null ? { type: "element", tag, attrs, children } : { type: "element", tag, children };
  return { type: "nodes", nodes: [node] };
}

export function renderComponent(
  name: string,
  props: Readonly<Record<string, unknown>>,
  options?: {
    children?: readonly RenderNode[];
    slots?: Readonly<Record<string, readonly RenderNode[]>>;
  }
): ElementRenderNodes {
  const node: ComponentRenderNode = {
    type: "component",
    name,
    props,
    ...(options?.children != null ? { children: options.children } : {}),
    ...(options?.slots != null ? { slots: options.slots } : {}),
  };
  return { type: "nodes", nodes: [node] };
}

export function renderError(message: string): ElementRenderError {
  return { type: "error", message };
}

export type LeafElementDef<TSlots extends SlotSpecMap = SlotSpecMap> = {
  type: "leaf";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  render: (
    content: string,
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>,
    contentNodes: readonly RenderNode[]
  ) => ElementRenderResult;
};

export type ListElementDef<TSlots extends SlotSpecMap = SlotSpecMap> = {
  type: "list";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  render: (input: {
    items: readonly string[];
    itemNodes: readonly (readonly RenderNode[])[];
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
  }) => ElementRenderResult;
};

export type GridElementDef<TSlots extends SlotSpecMap = SlotSpecMap> = {
  type: "grid";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  render: (input: {
    rows: readonly (readonly string[])[];
    rowNodes: readonly (readonly (readonly RenderNode[])[])[];
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
  }) => ElementRenderResult;
};

export type StructuredElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TDim extends number = number,
> = {
  type: "structured";
  accepts: Accepts;
  dimension: TDim;
  emits: Emits;
  slots?: TSlots;
  render: (input: {
    body: EvaluatedSlotBody<NoInfer<TDim>>;
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
  }) => ElementRenderResult;
};

export type ElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TDim extends number = number,
> =
  | LeafElementDef<TSlots>
  | ListElementDef<TSlots>
  | GridElementDef<TSlots>
  | StructuredElementDef<TSlots, TDim>;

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
  onComponent?: (node: ComponentRenderNode) => string;
};

export type RenderResult = {
  html: string;
  errors: RenderError[];
};

export type TreeRenderResult = {
  nodes: RenderNode[];
  errors: RenderError[];
};

export type Renderer = {
  define: <
    const TSlots extends SlotSpecMap = NoSlots,
    const TDim extends number = number,
  >(
    name: string | readonly string[],
    def: ElementDef<TSlots, TDim>
  ) => Renderer;
  has: (name: string) => boolean;
  render: (nodes: readonly AstNode[]) => RenderResult;
  renderTree: (nodes: readonly AstNode[]) => TreeRenderResult;
};

type StoredNamedSlotValue = EvaluatedSlot | readonly EvaluatedSlot[] | null;
type StoredNamedSlots = Readonly<Record<string, StoredNamedSlotValue>>;
type StoredElementDef = ElementDef;

type EvaluatedItem =
  | { type: "source_text"; value: string }
  | { type: "plain"; value: string }
  | { type: "inline"; nodes: readonly RenderNode[] }
  | { type: "block"; nodes: readonly RenderNode[] };

type InlineItem = Exclude<EvaluatedItem, { type: "block" }>;

const BLANK_LINE_RE = /(?:\r\n|\n|\r)(?:[ \t]*(?:\r\n|\n|\r))+/;
const CLOSING_DEDENT_RE = /^(?:\r\n|\n|\r)[ \t]*$/;
const WHITESPACE_ONLY_RE = /^[ \t\r\n]*$/;

const VOID_HTML_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function serializeAttrs(attrs?: Readonly<Record<string, string>>): string {
  if (attrs == null) return "";
  let out = "";
  for (const [key, val] of Object.entries(attrs)) {
    out += ` ${key}="${escapeHtml(val)}"`;
  }
  return out;
}

function serializeElementNode(
  node: ElementRenderNode,
  options?: RenderNodesToHtmlOptions
): string {
  const attrs = serializeAttrs(node.attrs);
  if (VOID_HTML_TAGS.has(node.tag.toLowerCase())) {
    return `<${node.tag}${attrs}>`;
  }
  return `<${node.tag}${attrs}>${renderNodesToHtml(node.children, options)}</${node.tag}>`;
}

export function renderNodesToHtml(
  nodes: readonly RenderNode[],
  options?: RenderNodesToHtmlOptions
): string {
  let out = "";
  for (const node of nodes) {
    out += matchObject(node, {
      html: (n) => n.html,
      element: (n) => serializeElementNode(n, options),
      component: (n) => {
        if (options?.onComponent != null) return options.onComponent(n);
        if (n.children != null) return renderNodesToHtml(n.children, options);
        return "";
      },
    });
  }
  return out;
}

function containsComponent(nodes: readonly RenderNode[]): boolean {
  for (const node of nodes) {
    const found = matchObject(node, {
      html: () => false,
      element: (n) => containsComponent(n.children),
      component: () => true,
    });
    if (found) return true;
  }
  return false;
}

function appendRenderNodes(target: RenderNode[], incoming: readonly RenderNode[]): void {
  for (const node of incoming) {
    if (node.type === "html") {
      if (!node.html) continue;
      const prev = target.length > 0 ? target[target.length - 1] : null;
      if (prev != null && prev.type === "html") {
        target[target.length - 1] = { type: "html", html: prev.html + node.html };
      } else {
        target.push(node);
      }
    } else {
      target.push(node);
    }
  }
}

export function foldRenderNodes(nodes: readonly RenderNode[]): RenderNode[] {
  const out: RenderNode[] = [];
  for (const node of nodes) {
    matchObject(node, {
      html: (n) => {
        appendRenderNodes(out, [n]);
      },
      element: (n) => {
        const foldedChildren = foldRenderNodes(n.children);
        if (!containsComponent(foldedChildren)) {
          const folded: ElementRenderNode =
            n.attrs != null
              ? { type: "element", tag: n.tag, attrs: n.attrs, children: foldedChildren }
              : { type: "element", tag: n.tag, children: foldedChildren };
          appendRenderNodes(out, [{ type: "html", html: serializeElementNode(folded) }]);
        } else {
          const kept: ElementRenderNode =
            n.attrs != null
              ? { type: "element", tag: n.tag, attrs: n.attrs, children: foldedChildren }
              : { type: "element", tag: n.tag, children: foldedChildren };
          out.push(kept);
        }
      },
      component: (n) => {
        const foldedChildren = n.children != null ? foldRenderNodes(n.children) : null;
        let foldedSlots: Record<string, readonly RenderNode[]> | null = null;
        if (n.slots != null) {
          foldedSlots = {};
          for (const [k, v] of Object.entries(n.slots)) {
            foldedSlots[k] = foldRenderNodes(v);
          }
        }
        out.push({
          type: "component",
          name: n.name,
          props: n.props,
          ...(foldedChildren != null ? { children: foldedChildren } : {}),
          ...(foldedSlots != null ? { slots: foldedSlots } : {}),
        });
      },
    });
  }
  return out;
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
      const target =
        e.slotName === "" ? `element "${e.name}"` : `slot "${e.slotName}" on "${e.name}"`;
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

function renderInlineItemsToNodes(items: readonly InlineItem[]): RenderNode[] {
  const out: RenderNode[] = [];
  for (const item of items) {
    matchObject(item, {
      source_text: (t) => {
        appendRenderNodes(out, [{ type: "html", html: escapeHtml(t.value) }]);
      },
      plain: (p) => {
        appendRenderNodes(out, [{ type: "html", html: escapeHtml(p.value) }]);
      },
      inline: (i) => {
        appendRenderNodes(out, i.nodes);
      },
    });
  }
  return foldRenderNodes(out);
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

function snapshotSlots(slots?: SlotSpecMap): SlotSpecMap | null {
  if (slots == null) return null;
  const copy: Record<string, SlotSpec> = {};
  for (const [key, spec] of Object.entries(slots)) {
    copy[key] = { ...spec };
  }
  return copy;
}

function snapshotDef<TSlots extends SlotSpecMap, TDim extends number>(
  def: ElementDef<TSlots, TDim>
): StoredElementDef {
  const slots = snapshotSlots(def.slots);
  return matchObject(def, {
    leaf: (d): LeafElementDef => ({
      type: "leaf",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      // Runtime slot count & dimension checks guarantee the narrowed `TSlots` shape before invocation.
      render: d.render as unknown as LeafElementDef["render"],
    }),
    list: (d): ListElementDef => ({
      type: "list",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render as unknown as ListElementDef["render"],
    }),
    grid: (d): GridElementDef => ({
      type: "grid",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render as unknown as GridElementDef["render"],
    }),
    structured: (d): StructuredElementDef => ({
      type: "structured",
      accepts: d.accepts,
      dimension: d.dimension,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      render: d.render as unknown as StructuredElementDef["render"],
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

function extractLeafNodeLists(body: EvaluatedSlotBody): (readonly RenderNode[])[] {
  return matchObject(body, {
    leaf: (l) => [l.nodes],
    list: (l) =>
      l.items.map((item) =>
        matchObject(item.body, {
          leaf: (leaf) => leaf.nodes,
          list: () => [],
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

function extractGridNodeLists(body: EvaluatedSlotBody): (readonly RenderNode[])[][] {
  return matchObject(body, {
    leaf: (l) => [[l.nodes]],
    list: (l) => l.items.map((row) => extractLeafNodeLists(row.body)),
  });
}

export function createRenderer(options: RendererOptions = {}): Renderer {
  const defs = new Map<string, StoredElementDef>();
  const onError = options.onError ?? defaultOnError;
  const serializeOptions: RenderNodesToHtmlOptions =
    options.onComponent != null ? { onComponent: options.onComponent } : {};

  function evaluateToTree(nodes: readonly AstNode[]): TreeRenderResult {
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
          inline: (): EvaluatedItem => ({
            type: "inline",
            nodes: [{ type: "html", html: placeholder }],
          }),
          blocks: (): EvaluatedItem => ({
            type: "inline",
            nodes: [{ type: "html", html: placeholder }],
          }),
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
            const assembled = assemble(evaluated, accepts, trimInline);
            return { type: "leaf", value: assembled.value, nodes: assembled.nodes };
          },
          list: () => ({ type: "leaf", value: "", nodes: [] }),
        });
      }

      if (body.type === "leaf" && isEmptyNodes(body.children)) {
        return { type: "list", dimension: expectedDim, items: [] };
      }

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

    function emitRenderedResult(
      out: EvaluatedItem[],
      rendered: ElementRenderResult,
      node: TagNode | BlockNode,
      emits: Emits,
      parentAccepts: Accepts
    ): void {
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
            matchString(emits, {
              plain: (): EvaluatedItem => ({ type: "plain", value: ok.value }),
              inline: (): EvaluatedItem => ({
                type: "inline",
                nodes: ok.value ? [{ type: "html", html: ok.value }] : [],
              }),
              block: (): EvaluatedItem => ({
                type: "block",
                nodes: ok.value ? [{ type: "html", html: ok.value }] : [],
              }),
            })
          );
        },
        nodes: (res) => {
          const folded = foldRenderNodes(res.nodes);
          out.push(
            matchString(emits, {
              plain: (): EvaluatedItem => ({
                type: "plain",
                value: renderNodesToHtml(folded, serializeOptions),
              }),
              inline: (): EvaluatedItem => ({ type: "inline", nodes: folded }),
              block: (): EvaluatedItem => ({ type: "block", nodes: folded }),
            })
          );
        },
      });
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
      const rawEvaluated: Record<string, readonly EvaluatedSlot[]> = {};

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
        const count = spec.count ?? "optional";
        if (count !== "many" && slotEntries.length > 1) {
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
        rawEvaluated[slotName] = evaluatedEntries;
      }

      const evaluatedNamed: Record<string, StoredNamedSlotValue> = {};
      for (const [specName, spec] of Object.entries(slotSpecs)) {
        const count = spec.count ?? "optional";
        const hasEntries = Object.hasOwn(rawEvaluated, specName);
        if (count === "required" && !hasEntries) {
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

        evaluatedNamed[specName] = matchString(count, {
          required: () => rawEvaluated[specName][0],
          optional: () => (hasEntries ? rawEvaluated[specName][0] : null),
          many: () => (hasEntries ? rawEvaluated[specName] : []),
        });
      }

      const typedNamed: StoredNamedSlots = evaluatedNamed;

      const evaluatedBody = evaluateSlotBody(
        node.body,
        def.accepts,
        expectedDim,
        expectedDim > 0,
        node.type === "tag" && expectedDim === 0
      );

      const rendered = matchObject(def, {
        leaf: (d) =>
          matchObject(evaluatedBody, {
            leaf: (l) => d.render(l.value, typedNamed, l.nodes),
            list: () => d.render("", typedNamed, []),
          }),
        list: (d) =>
          d.render({
            items: extractLeafStrings(evaluatedBody),
            itemNodes: extractLeafNodeLists(evaluatedBody),
            slots: typedNamed,
          }),
        grid: (d) =>
          d.render({
            rows: extractGridStrings(evaluatedBody),
            rowNodes: extractGridNodeLists(evaluatedBody),
            slots: typedNamed,
          }),
        structured: (d) => d.render({ body: evaluatedBody, slots: typedNamed }),
      });

      emitRenderedResult(out, rendered, node, def.emits, parentAccepts);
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
    ): { value: string; nodes: RenderNode[] } {
      return matchString(accepts, {
        plain: () => {
          let value = "";
          for (const item of items) {
            value += matchObject(item, {
              source_text: (t) => t.value,
              plain: (p) => p.value,
              inline: () => assertNever(item as never),
              block: () => assertNever(item as never),
            });
          }
          const html = value ? escapeHtml(value) : "";
          return { value, nodes: html ? [{ type: "html", html }] : [] };
        },
        inline: () => {
          const inlineItems = items as readonly InlineItem[];
          const nodes = renderInlineItemsToNodes(
            trimInline ? trimSourceTextEdges(inlineItems) : inlineItems
          );
          return { value: renderNodesToHtml(nodes, serializeOptions), nodes };
        },
        blocks: () => {
          const blockNodes: RenderNode[] = [];
          let run: InlineItem[] = [];

          function flush(): void {
            const trimmedRun = trimSourceTextEdges(run);
            run = [];
            if (trimmedRun.length === 0) return;

            const inlineNodes = renderInlineItemsToNodes(trimmedRun);
            const inlineHtml = renderNodesToHtml(inlineNodes, serializeOptions);
            const pDef = defs.get("p") ?? null;
            if (pDef == null || pDef.type !== "leaf") {
              const error: RenderError = { type: "missing_paragraph_def" };
              errors.push(error);
              const placeholder = onError(error);
              if (placeholder) {
                appendRenderNodes(blockNodes, [{ type: "html", html: placeholder }]);
              }
              return;
            }

            matchObject(pDef.render(inlineHtml, {}, inlineNodes), {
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
                if (placeholder) {
                  appendRenderNodes(blockNodes, [{ type: "html", html: placeholder }]);
                }
              },
              ok: (ok) => {
                if (ok.value) {
                  appendRenderNodes(blockNodes, [{ type: "html", html: ok.value }]);
                }
              },
              nodes: (res) => {
                appendRenderNodes(blockNodes, foldRenderNodes(res.nodes));
              },
            });
          }

          for (const item of items) {
            matchObject(item, {
              block: (b) => {
                flush();
                appendRenderNodes(blockNodes, b.nodes);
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

          const folded = foldRenderNodes(blockNodes);
          return { value: renderNodesToHtml(folded, serializeOptions), nodes: folded };
        },
      });
    }

    const rootItems = evaluateList(nodes, "blocks", false);
    const assembled = assemble(rootItems, "blocks", false);
    return { nodes: assembled.nodes, errors };
  }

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

    renderTree: (nodes) => evaluateToTree(nodes),

    render: (nodes) => {
      const { nodes: tree, errors } = evaluateToTree(nodes);
      return { html: renderNodesToHtml(tree, serializeOptions), errors };
    },
  };

  return renderer;
}
