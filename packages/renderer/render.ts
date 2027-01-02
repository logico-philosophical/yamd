import type { AstNode, Attr, BlockNode, Slot, SlotBody, TagNode } from "@yamd/parser/ast";
import { assertNever, matchObject, matchString } from "@yamd/utils";
import {
  appendRenderNodes,
  escapeHtml,
  foldRenderNodes,
  renderNodesToHtml,
  type ComponentRenderNode,
  type ElementRenderResult,
  type RenderNode,
  type RenderNodesToHtmlOptions,
} from "./render-nodes.ts";

export {
  escapeHtml,
  foldRenderNodes,
  renderComponent,
  renderElement,
  renderError,
  renderNodes,
  renderNodesToHtml,
  renderOk,
  type ComponentRenderNode,
  type ElementRenderError,
  type ElementRenderNode,
  type ElementRenderNodes,
  type ElementRenderOk,
  type ElementRenderResult,
  type HtmlRenderNode,
  type RenderNode,
  type RenderNodesToHtmlOptions,
} from "./render-nodes.ts";

export type Emits = "plain" | "inline" | "block";
export type Accepts = "plain" | "inline" | "blocks";
export type SlotCount = "optional" | "required" | "many";
export type AttrCount = "optional" | "required" | "many";

export type FlagAttrSpec = {
  readonly type: "flag";
};

export type StringAttrSpec = {
  readonly type: "string";
  readonly count?: AttrCount;
  readonly default?: boolean;
};

export type EnumAttrSpec<
  TValues extends readonly [string, ...string[]] = readonly [string, ...string[]],
> = {
  readonly type: "enum";
  readonly values: TValues;
  readonly count?: AttrCount;
  readonly default?: boolean;
};

export type NumberAttrSpec = {
  readonly type: "number";
  readonly integer?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly count?: AttrCount;
  readonly default?: boolean;
};

export type AttrSpec =
  | FlagAttrSpec
  | StringAttrSpec
  | EnumAttrSpec
  | NumberAttrSpec;

export type AttrSpecMap = Readonly<Record<string, AttrSpec>>;

type AttrCountOf<TSpec extends AttrSpec> = [TSpec] extends [
  { readonly count: infer C extends AttrCount },
]
  ? C
  : TSpec extends { readonly count?: infer C extends AttrCount }
    ? C | "optional"
    : "optional";

type ApplyAttrCount<TValue, TCount extends AttrCount> =
  TCount extends "required"
    ? TValue
    : TCount extends "optional"
      ? TValue | null
      : TCount extends "many"
        ? readonly TValue[]
        : never;

type EvaluatedAttrValue<TSpec extends AttrSpec> = TSpec extends FlagAttrSpec
  ? boolean
  : TSpec extends { readonly type: "string" }
    ? ApplyAttrCount<string, AttrCountOf<TSpec>>
    : TSpec extends { readonly type: "number" }
      ? ApplyAttrCount<number, AttrCountOf<TSpec>>
      : TSpec extends {
            readonly type: "enum";
            readonly values: readonly (infer V extends string)[];
          }
        ? ApplyAttrCount<V, AttrCountOf<TSpec>>
        : never;

declare const NO_ATTRS: unique symbol;
type NoAttrs = { readonly [NO_ATTRS]?: never };

export type EvaluatedAttrs<TAttrs extends AttrSpecMap = AttrSpecMap> = [
  keyof TAttrs & string,
] extends [never]
  ? NoAttrs
  : {
      readonly [K in keyof TAttrs & string]: EvaluatedAttrValue<TAttrs[K]>;
    };

export type SlotSpec<TAttrs extends AttrSpecMap = AttrSpecMap> = {
  readonly accepts: Accepts;
  readonly dimension?: number;
  readonly count?: SlotCount;
  readonly attrs?: TAttrs;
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

export type EvaluatedSlot<
  TDim extends number = number,
  TAttrs extends AttrSpecMap = NoAttrs,
> = {
  readonly attrs: EvaluatedAttrs<TAttrs>;
  readonly rawAttrs: readonly Attr[];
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

type SlotAttrsOf<TSpec extends SlotSpec> = [TSpec] extends [
  { readonly attrs: infer A extends AttrSpecMap },
]
  ? A
  : NoAttrs;

type EvaluatedSlotForCount<
  TCount extends SlotCount,
  TDim extends number,
  TAttrs extends AttrSpecMap,
> = TCount extends "required"
  ? EvaluatedSlot<TDim, TAttrs>
  : TCount extends "optional"
    ? EvaluatedSlot<TDim, TAttrs> | null
    : TCount extends "many"
      ? readonly EvaluatedSlot<TDim, TAttrs>[]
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
        SlotDimOf<TSlots[K]>,
        SlotAttrsOf<TSlots[K]>
      >;
    };

export type LeafElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TAttrs extends AttrSpecMap = AttrSpecMap,
> = {
  type: "leaf";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  attrs?: TAttrs;
  render: (
    content: string,
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>,
    contentNodes: readonly RenderNode[],
    attrs: EvaluatedAttrs<NoInfer<TAttrs>>
  ) => ElementRenderResult;
};

export type ListElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TAttrs extends AttrSpecMap = AttrSpecMap,
  TItemAttrs extends AttrSpecMap = AttrSpecMap,
> = {
  type: "list";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  attrs?: TAttrs;
  itemAttrs?: TItemAttrs;
  render: (input: {
    items: readonly string[];
    itemNodes: readonly (readonly RenderNode[])[];
    itemAttrs: readonly EvaluatedAttrs<NoInfer<TItemAttrs>>[];
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
    attrs: EvaluatedAttrs<NoInfer<TAttrs>>;
  }) => ElementRenderResult;
};

export type GridElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TAttrs extends AttrSpecMap = AttrSpecMap,
  TRowAttrs extends AttrSpecMap = AttrSpecMap,
  TCellAttrs extends AttrSpecMap = AttrSpecMap,
> = {
  type: "grid";
  accepts: Accepts;
  emits: Emits;
  slots?: TSlots;
  attrs?: TAttrs;
  rowAttrs?: TRowAttrs;
  cellAttrs?: TCellAttrs;
  render: (input: {
    rows: readonly (readonly string[])[];
    rowNodes: readonly (readonly (readonly RenderNode[])[])[];
    rowAttrs: readonly EvaluatedAttrs<NoInfer<TRowAttrs>>[];
    cellAttrs: readonly (readonly EvaluatedAttrs<NoInfer<TCellAttrs>>[])[];
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
    attrs: EvaluatedAttrs<NoInfer<TAttrs>>;
  }) => ElementRenderResult;
};

export type StructuredElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TAttrs extends AttrSpecMap = AttrSpecMap,
  TDim extends number = number,
> = {
  type: "structured";
  accepts: Accepts;
  dimension: TDim;
  emits: Emits;
  slots?: TSlots;
  attrs?: TAttrs;
  render: (input: {
    body: EvaluatedSlotBody<NoInfer<TDim>>;
    slots: EvaluatedNamedSlots<NoInfer<TSlots>>;
    attrs: EvaluatedAttrs<NoInfer<TAttrs>>;
  }) => ElementRenderResult;
};

export type ElementDef<
  TSlots extends SlotSpecMap = SlotSpecMap,
  TAttrs extends AttrSpecMap = AttrSpecMap,
  TItemAttrs extends AttrSpecMap = AttrSpecMap,
  TRowAttrs extends AttrSpecMap = AttrSpecMap,
  TCellAttrs extends AttrSpecMap = AttrSpecMap,
  TDim extends number = number,
> =
  | LeafElementDef<TSlots, TAttrs>
  | ListElementDef<TSlots, TAttrs, TItemAttrs>
  | GridElementDef<TSlots, TAttrs, TRowAttrs, TCellAttrs>
  | StructuredElementDef<TSlots, TAttrs, TDim>;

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
      type: "unknown_attr";
      name: string;
      attrName: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "missing_attr";
      name: string;
      attrName: string;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "too_many_attrs";
      name: string;
      attrName: string;
      count: number;
      slotName: string;
      nodeType: "tag" | "block";
      parentAccepts: Accepts;
    }
  | {
      type: "invalid_attr_value";
      name: string;
      attrName: string;
      value: string;
      reason: string;
      slotName: string;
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
    const TAttrs extends AttrSpecMap = NoAttrs,
    const TItemAttrs extends AttrSpecMap = NoAttrs,
    const TRowAttrs extends AttrSpecMap = NoAttrs,
    const TCellAttrs extends AttrSpecMap = NoAttrs,
    const TDim extends number = number,
  >(
    name: string | readonly string[],
    def: ElementDef<TSlots, TAttrs, TItemAttrs, TRowAttrs, TCellAttrs, TDim>
  ) => Renderer;
  has: (name: string) => boolean;
  render: (nodes: readonly AstNode[]) => RenderResult;
  renderTree: (nodes: readonly AstNode[]) => TreeRenderResult;
};

type StoredAttrValue = boolean | string | number | readonly (string | number)[] | null;
type StoredEvaluatedAttrs = Readonly<Record<string, StoredAttrValue>>;
type StoredNamedSlotValue = EvaluatedSlot<number, AttrSpecMap> | readonly EvaluatedSlot<number, AttrSpecMap>[] | null;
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

function formatErrorTarget(name: string, slotName: string): string {
  return slotName === "" ? `element "${name}"` : `slot "${slotName}" on "${name}"`;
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
    invalid_dimension: (e) =>
      `Invalid dimension on ${formatErrorTarget(e.name, e.slotName)}: expected at most ${String(e.expected)}D, got ${String(e.actual)}D`,
    unknown_attr: (e) => {
      const target = formatErrorTarget(e.name, e.slotName);
      return e.attrName === ""
        ? `Unexpected unnamed attribute value on ${target}`
        : `Unknown attribute "${e.attrName}" on ${target}`;
    },
    missing_attr: (e) =>
      `Missing required attribute "${e.attrName}" on ${formatErrorTarget(e.name, e.slotName)}`,
    too_many_attrs: (e) =>
      `Attribute "${e.attrName}" on ${formatErrorTarget(e.name, e.slotName)} expects at most 1 value, got ${String(e.count)}`,
    invalid_attr_value: (e) =>
      `Invalid attribute "${e.attrName}" on ${formatErrorTarget(e.name, e.slotName)}: ${e.reason}`,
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
    unknown_attr: (e) => e.parentAccepts === "plain",
    missing_attr: (e) => e.parentAccepts === "plain",
    too_many_attrs: (e) => e.parentAccepts === "plain",
    invalid_attr_value: (e) => e.parentAccepts === "plain",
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

function snapshotAttrs(attrs?: AttrSpecMap): AttrSpecMap | null {
  if (attrs == null) return null;
  const copy: Record<string, AttrSpec> = {};
  let defaultKey: string | null = null;
  for (const [key, spec] of Object.entries(attrs)) {
    const cloned: AttrSpec = matchObject(spec, {
      flag: (): FlagAttrSpec => ({ type: "flag" }),
      string: (s): StringAttrSpec => ({ ...s }),
      enum: (s): EnumAttrSpec => ({ ...s, values: [...s.values] as [string, ...string[]] }),
      number: (s): NumberAttrSpec => ({ ...s }),
    });
    if (cloned.type !== "flag" && cloned.default === true) {
      if (defaultKey != null) {
        throw new Error(
          `Multiple default attributes declared ("${defaultKey}" and "${key}")`
        );
      }
      defaultKey = key;
    }
    copy[key] = cloned;
  }
  return copy;
}

function snapshotSlots(slots?: SlotSpecMap): SlotSpecMap | null {
  if (slots == null) return null;
  const copy: Record<string, SlotSpec> = {};
  for (const [key, spec] of Object.entries(slots)) {
    const slotAttrs = snapshotAttrs(spec.attrs);
    copy[key] = {
      accepts: spec.accepts,
      ...(spec.dimension != null ? { dimension: spec.dimension } : {}),
      ...(spec.count != null ? { count: spec.count } : {}),
      ...(slotAttrs != null ? { attrs: slotAttrs } : {}),
    };
  }
  return copy;
}

function snapshotDef<
  TSlots extends SlotSpecMap,
  TAttrs extends AttrSpecMap,
  TItemAttrs extends AttrSpecMap,
  TRowAttrs extends AttrSpecMap,
  TCellAttrs extends AttrSpecMap,
  TDim extends number,
>(
  def: ElementDef<TSlots, TAttrs, TItemAttrs, TRowAttrs, TCellAttrs, TDim>
): StoredElementDef {
  const slots = snapshotSlots(def.slots);
  const attrs = snapshotAttrs(def.attrs);
  return matchObject(def, {
    leaf: (d): LeafElementDef => ({
      type: "leaf",
      accepts: d.accepts,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      ...(attrs != null ? { attrs } : {}),
      // Runtime slot & attribute validation guarantees the narrowed generic shapes before invocation.
      render: d.render as unknown as LeafElementDef["render"],
    }),
    list: (d): ListElementDef => {
      const itemAttrs = snapshotAttrs(d.itemAttrs);
      return {
        type: "list",
        accepts: d.accepts,
        emits: d.emits,
        ...(slots != null ? { slots } : {}),
        ...(attrs != null ? { attrs } : {}),
        ...(itemAttrs != null ? { itemAttrs } : {}),
        render: d.render as unknown as ListElementDef["render"],
      };
    },
    grid: (d): GridElementDef => {
      const rowAttrs = snapshotAttrs(d.rowAttrs);
      const cellAttrs = snapshotAttrs(d.cellAttrs);
      return {
        type: "grid",
        accepts: d.accepts,
        emits: d.emits,
        ...(slots != null ? { slots } : {}),
        ...(attrs != null ? { attrs } : {}),
        ...(rowAttrs != null ? { rowAttrs } : {}),
        ...(cellAttrs != null ? { cellAttrs } : {}),
        render: d.render as unknown as GridElementDef["render"],
      };
    },
    structured: (d): StructuredElementDef => ({
      type: "structured",
      accepts: d.accepts,
      dimension: d.dimension,
      emits: d.emits,
      ...(slots != null ? { slots } : {}),
      ...(attrs != null ? { attrs } : {}),
      render: d.render as unknown as StructuredElementDef["render"],
    }),
  });
}

type ParsedAttrValueResult =
  | { type: "ok"; value: string | number }
  | { type: "error"; reason: string };

function parseTypedAttrValue(
  raw: string,
  spec: Exclude<AttrSpec, FlagAttrSpec>
): ParsedAttrValueResult {
  return matchObject(spec, {
    string: (): ParsedAttrValueResult => ({ type: "ok", value: raw }),
    enum: (s): ParsedAttrValueResult => {
      if (s.values.includes(raw)) {
        return { type: "ok", value: raw };
      }
      const allowed = s.values.map((v) => `"${v}"`).join(", ");
      return { type: "error", reason: `expected one of ${allowed}, got "${raw}"` };
    },
    number: (s): ParsedAttrValueResult => {
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        return { type: "error", reason: "expected a number, got empty value" };
      }
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        return { type: "error", reason: `expected a number, got "${raw}"` };
      }
      if (s.integer === true && !Number.isInteger(num)) {
        return { type: "error", reason: `expected an integer, got "${raw}"` };
      }
      if (s.min != null && num < s.min) {
        return { type: "error", reason: `must be at least ${String(s.min)}, got ${String(num)}` };
      }
      if (s.max != null && num > s.max) {
        return { type: "error", reason: `must be at most ${String(s.max)}, got ${String(num)}` };
      }
      return { type: "ok", value: num };
    },
  });
}

type AttrValidationResult =
  | { type: "ok"; attrs: StoredEvaluatedAttrs }
  | { type: "error"; error: RenderError };

function validateAttrs(
  rawAttrs: readonly Attr[],
  specMap: AttrSpecMap,
  node: TagNode | BlockNode,
  slotName: string,
  parentAccepts: Accepts
): AttrValidationResult {
  let defaultKey: string | null = null;
  for (const [key, spec] of Object.entries(specMap)) {
    if (spec.type !== "flag" && spec.default === true) {
      defaultKey = key;
      break;
    }
  }

  const counts = new Map<string, number>();
  const collectedValues = new Map<string, (string | number)[]>();

  for (const attr of rawAttrs) {
    const stepError = matchObject(attr, {
      flag: (a): RenderError | null => {
        if (!Object.hasOwn(specMap, a.name)) {
          return {
            type: "unknown_attr",
            name: node.name,
            attrName: a.name,
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        const spec = specMap[a.name];
        if (spec.type !== "flag") {
          return {
            type: "invalid_attr_value",
            name: node.name,
            attrName: a.name,
            value: "",
            reason: "requires a value",
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        counts.set(a.name, (counts.get(a.name) ?? 0) + 1);
        return null;
      },
      value: (a): RenderError | null => {
        if (defaultKey == null) {
          return {
            type: "unknown_attr",
            name: node.name,
            attrName: "",
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        const spec = specMap[defaultKey];
        if (spec.type === "flag") {
          return {
            type: "unknown_attr",
            name: node.name,
            attrName: "",
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        const parsed = parseTypedAttrValue(a.value, spec);
        if (parsed.type === "error") {
          return {
            type: "invalid_attr_value",
            name: node.name,
            attrName: defaultKey,
            value: a.value,
            reason: parsed.reason,
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        counts.set(defaultKey, (counts.get(defaultKey) ?? 0) + 1);
        const list = collectedValues.get(defaultKey) ?? [];
        list.push(parsed.value);
        collectedValues.set(defaultKey, list);
        return null;
      },
      kv: (a): RenderError | null => {
        if (!Object.hasOwn(specMap, a.key)) {
          return {
            type: "unknown_attr",
            name: node.name,
            attrName: a.key,
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        const spec = specMap[a.key];
        if (spec.type === "flag") {
          return {
            type: "invalid_attr_value",
            name: node.name,
            attrName: a.key,
            value: a.value,
            reason: "flag does not take a value",
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        const parsed = parseTypedAttrValue(a.value, spec);
        if (parsed.type === "error") {
          return {
            type: "invalid_attr_value",
            name: node.name,
            attrName: a.key,
            value: a.value,
            reason: parsed.reason,
            slotName,
            nodeType: node.type,
            parentAccepts,
          };
        }
        counts.set(a.key, (counts.get(a.key) ?? 0) + 1);
        const list = collectedValues.get(a.key) ?? [];
        list.push(parsed.value);
        collectedValues.set(a.key, list);
        return null;
      },
    });

    if (stepError != null) {
      return { type: "error", error: stepError };
    }
  }

  const out: Record<string, StoredAttrValue> = {};
  for (const [key, spec] of Object.entries(specMap)) {
    const seen = counts.get(key) ?? 0;
    if (spec.type === "flag") {
      if (seen > 1) {
        return {
          type: "error",
          error: {
            type: "too_many_attrs",
            name: node.name,
            attrName: key,
            count: seen,
            slotName,
            nodeType: node.type,
            parentAccepts,
          },
        };
      }
      out[key] = seen === 1;
    } else {
      const count = spec.count ?? "optional";
      if (count !== "many" && seen > 1) {
        return {
          type: "error",
          error: {
            type: "too_many_attrs",
            name: node.name,
            attrName: key,
            count: seen,
            slotName,
            nodeType: node.type,
            parentAccepts,
          },
        };
      }
      if (count === "required" && seen === 0) {
        return {
          type: "error",
          error: {
            type: "missing_attr",
            name: node.name,
            attrName: key,
            slotName,
            nodeType: node.type,
            parentAccepts,
          },
        };
      }
      const vals = collectedValues.get(key) ?? [];
      out[key] = matchString(count, {
        required: (): StoredAttrValue => vals[0],
        optional: (): StoredAttrValue => (seen > 0 ? vals[0] : null),
        many: (): StoredAttrValue => vals,
      });
    }
  }

  return { type: "ok", attrs: out };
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

function extractLeafAttrs(body: EvaluatedSlotBody): readonly StoredEvaluatedAttrs[] {
  return matchObject(body, {
    leaf: () => [{}],
    list: (l) => l.items.map((item) => item.attrs as unknown as StoredEvaluatedAttrs),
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

function extractGridRowAttrs(body: EvaluatedSlotBody): readonly StoredEvaluatedAttrs[] {
  return matchObject(body, {
    leaf: () => [{}],
    list: (l) => l.items.map((row) => row.attrs as unknown as StoredEvaluatedAttrs),
  });
}

function extractGridCellAttrs(
  body: EvaluatedSlotBody
): readonly (readonly StoredEvaluatedAttrs[])[] {
  return matchObject(body, {
    leaf: () => [[{}]],
    list: (l) => l.items.map((row) => extractLeafAttrs(row.body)),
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

    type SlotBodyEvalResult =
      | { type: "ok"; body: EvaluatedSlotBody }
      | { type: "error"; error: RenderError };

    type SlotEvalResult =
      | { type: "ok"; slot: EvaluatedSlot<number, AttrSpecMap> }
      | { type: "error"; error: RenderError };

    function evaluateSlotBody(
      body: SlotBody,
      accepts: Accepts,
      expectedDim: number,
      trimInline: boolean,
      stripTagDedent: boolean,
      depthAttrSpecs: Readonly<Record<number, AttrSpecMap>> | null,
      ownerNode: TagNode | BlockNode,
      ownerParentAccepts: Accepts
    ): SlotBodyEvalResult {
      const actualDim = slotBodyDimension(body);

      if (expectedDim === 0) {
        return matchObject(body, {
          leaf: (leaf): SlotBodyEvalResult => {
            const children = stripTagDedent ? stripClosingDedent(leaf.children) : leaf.children;
            const evaluated = evaluateList(children, accepts, false);
            const assembled = assemble(evaluated, accepts, trimInline);
            return {
              type: "ok",
              body: { type: "leaf", value: assembled.value, nodes: assembled.nodes },
            };
          },
          list: (): SlotBodyEvalResult => ({
            type: "ok",
            body: { type: "leaf", value: "", nodes: [] },
          }),
        });
      }

      if (body.type === "leaf" && isEmptyNodes(body.children)) {
        return { type: "ok", body: { type: "list", dimension: expectedDim, items: [] } };
      }

      if (actualDim < expectedDim) {
        const specAtDim =
          depthAttrSpecs != null && Object.hasOwn(depthAttrSpecs, expectedDim)
            ? depthAttrSpecs[expectedDim]
            : null;
        let validatedAttrs: StoredEvaluatedAttrs = {};
        if (specAtDim != null) {
          const check = validateAttrs(
            [],
            specAtDim,
            ownerNode,
            "+".repeat(expectedDim),
            ownerParentAccepts
          );
          if (check.type === "error") return check;
          validatedAttrs = check.attrs;
        }
        const inner = evaluateSlotBody(
          body,
          accepts,
          expectedDim - 1,
          true,
          false,
          depthAttrSpecs,
          ownerNode,
          ownerParentAccepts
        );
        if (inner.type === "error") return inner;
        return {
          type: "ok",
          body: {
            type: "list",
            dimension: expectedDim,
            items: [
              {
                attrs: validatedAttrs,
                rawAttrs: [],
                named: {},
                body: inner.body,
              },
            ],
          },
        };
      }

      return matchObject(body, {
        leaf: (): SlotBodyEvalResult => ({
          type: "ok",
          body: { type: "list", dimension: expectedDim, items: [] },
        }),
        list: (l): SlotBodyEvalResult => {
          const specAtDim =
            depthAttrSpecs != null && Object.hasOwn(depthAttrSpecs, expectedDim)
              ? depthAttrSpecs[expectedDim]
              : null;
          const items: EvaluatedSlot[] = [];
          for (const item of l.items) {
            const evaluated = evaluateNestedSlot(
              item,
              accepts,
              expectedDim - 1,
              specAtDim,
              depthAttrSpecs,
              ownerNode,
              "+".repeat(expectedDim),
              ownerParentAccepts
            );
            if (evaluated.type === "error") return evaluated;
            items.push(evaluated.slot);
          }
          return {
            type: "ok",
            body: { type: "list", dimension: expectedDim, items },
          };
        },
      });
    }

    function evaluateNestedSlot(
      slot: Slot,
      accepts: Accepts,
      expectedDim: number,
      slotAttrSpec: AttrSpecMap | null,
      depthAttrSpecs: Readonly<Record<number, AttrSpecMap>> | null,
      ownerNode: TagNode | BlockNode,
      slotName: string,
      ownerParentAccepts: Accepts
    ): SlotEvalResult {
      let validatedAttrs: StoredEvaluatedAttrs = {};
      if (slotAttrSpec != null) {
        const check = validateAttrs(
          slot.attrs,
          slotAttrSpec,
          ownerNode,
          slotName,
          ownerParentAccepts
        );
        if (check.type === "error") return check;
        validatedAttrs = check.attrs;
      }

      const evaluatedNamed: Record<string, readonly EvaluatedSlot[]> = {};
      for (const [key, list] of Object.entries(slot.named)) {
        const entries: EvaluatedSlot[] = [];
        for (const entry of list) {
          const evaluated = evaluateNestedSlot(
            entry,
            accepts,
            slotBodyDimension(entry.body),
            null,
            null,
            ownerNode,
            key,
            ownerParentAccepts
          );
          if (evaluated.type === "error") return evaluated;
          entries.push(evaluated.slot);
        }
        evaluatedNamed[key] = entries;
      }

      const evaluatedBody = evaluateSlotBody(
        slot.body,
        accepts,
        expectedDim,
        true,
        false,
        depthAttrSpecs,
        ownerNode,
        ownerParentAccepts
      );
      if (evaluatedBody.type === "error") return evaluatedBody;

      return {
        type: "ok",
        slot: {
          attrs: validatedAttrs as unknown as EvaluatedAttrs,
          rawAttrs: slot.attrs,
          named: evaluatedNamed,
          body: evaluatedBody.body,
        },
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

      const attrValidation = validateAttrs(node.attrs, def.attrs ?? {}, node, "", parentAccepts);
      if (attrValidation.type === "error") {
        pushErrorItem(out, attrValidation.error, parentAccepts);
        return;
      }
      const typedAttrs = attrValidation.attrs as unknown as EvaluatedAttrs;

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
      const rawEvaluated: Record<string, readonly EvaluatedSlot<number, AttrSpecMap>[]> = {};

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
        const evaluatedEntries: EvaluatedSlot<number, AttrSpecMap>[] = [];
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
          const evaluatedEntry = evaluateNestedSlot(
            entry,
            spec.accepts,
            specDim,
            spec.attrs ?? {},
            null,
            node,
            slotName,
            parentAccepts
          );
          if (evaluatedEntry.type === "error") {
            pushErrorItem(out, evaluatedEntry.error, parentAccepts);
            return;
          }
          evaluatedEntries.push(evaluatedEntry.slot);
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

      const depthAttrSpecs: Readonly<Record<number, AttrSpecMap>> | null = matchObject(def, {
        leaf: () => null,
        list: (d) => ({ 1: d.itemAttrs ?? {} }),
        grid: (d) => ({ 2: d.rowAttrs ?? {}, 1: d.cellAttrs ?? {} }),
        structured: () => null,
      });

      const evaluatedBodyRes = evaluateSlotBody(
        node.body,
        def.accepts,
        expectedDim,
        expectedDim > 0,
        node.type === "tag" && expectedDim === 0,
        depthAttrSpecs,
        node,
        parentAccepts
      );
      if (evaluatedBodyRes.type === "error") {
        pushErrorItem(out, evaluatedBodyRes.error, parentAccepts);
        return;
      }
      const evaluatedBody = evaluatedBodyRes.body;

      const rendered = matchObject(def, {
        leaf: (d) =>
          matchObject(evaluatedBody, {
            leaf: (l) => d.render(l.value, typedNamed, l.nodes, typedAttrs),
            list: () => d.render("", typedNamed, [], typedAttrs),
          }),
        list: (d) =>
          d.render({
            items: extractLeafStrings(evaluatedBody),
            itemNodes: extractLeafNodeLists(evaluatedBody),
            itemAttrs: extractLeafAttrs(evaluatedBody) as unknown as readonly EvaluatedAttrs[],
            slots: typedNamed,
            attrs: typedAttrs,
          }),
        grid: (d) =>
          d.render({
            rows: extractGridStrings(evaluatedBody),
            rowNodes: extractGridNodeLists(evaluatedBody),
            rowAttrs: extractGridRowAttrs(evaluatedBody) as unknown as readonly EvaluatedAttrs[],
            cellAttrs: extractGridCellAttrs(
              evaluatedBody
            ) as unknown as readonly (readonly EvaluatedAttrs[])[],
            slots: typedNamed,
            attrs: typedAttrs,
          }),
        structured: (d) => d.render({ body: evaluatedBody, slots: typedNamed, attrs: typedAttrs }),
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

            matchObject(pDef.render(inlineHtml, {}, inlineNodes, {}), {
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
