import type { Attr, BlockNode, TagNode } from "@yamd/parser/ast";
import { matchObject, matchString } from "@yamd/utils";
import type { Accepts, RenderError } from "./render.ts";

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
export type NoAttrs = { readonly [NO_ATTRS]?: never };

export type EvaluatedAttrs<TAttrs extends AttrSpecMap = AttrSpecMap> = [
  keyof TAttrs & string,
] extends [never]
  ? NoAttrs
  : {
      readonly [K in keyof TAttrs & string]: EvaluatedAttrValue<TAttrs[K]>;
    };

export type StoredAttrValue =
  | boolean
  | string
  | number
  | readonly (string | number)[]
  | null;

export type StoredEvaluatedAttrs = Readonly<Record<string, StoredAttrValue>>;

export function snapshotAttrs(attrs?: AttrSpecMap): AttrSpecMap | null {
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

export type AttrValidationResult =
  | { type: "ok"; attrs: StoredEvaluatedAttrs }
  | { type: "error"; error: RenderError };

export function validateAttrs(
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

  function recordValue(key: string, raw: string, spec: AttrSpec): RenderError | null {
    if (spec.type === "flag") {
      return {
        type: "invalid_attr_value",
        name: node.name,
        attrName: key,
        value: raw,
        reason: "flag does not take a value",
        slotName,
        nodeType: node.type,
        parentAccepts,
      };
    }
    const parsed = parseTypedAttrValue(raw, spec);
    if (parsed.type === "error") {
      return {
        type: "invalid_attr_value",
        name: node.name,
        attrName: key,
        value: raw,
        reason: parsed.reason,
        slotName,
        nodeType: node.type,
        parentAccepts,
      };
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const list = collectedValues.get(key) ?? [];
    list.push(parsed.value);
    collectedValues.set(key, list);
    return null;
  }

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
        return recordValue(defaultKey, a.value, specMap[defaultKey]);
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
        return recordValue(a.key, a.value, specMap[a.key]);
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
