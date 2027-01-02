import { z } from "zod";

export const FlagAttrSchema = z.strictObject({
  type: z.literal("flag"),
  name: z.string().min(1),
});

export const ValueAttrSchema = z.strictObject({
  type: z.literal("value"),
  value: z.string(),
});

export const KvAttrSchema = z.strictObject({
  type: z.literal("kv"),
  key: z.string().min(1),
  value: z.string(),
});

export const AttrSchema = z.discriminatedUnion("type", [
  FlagAttrSchema,
  ValueAttrSchema,
  KvAttrSchema,
]);

export const TextNodeSchema = z.strictObject({
  type: z.literal("text"),
  value: z.string(),
});

export const InlineLiteralNodeSchema = z.strictObject({
  type: z.literal("inline_literal"),
  value: z.string(),
});

export const LeafSlotBodySchema = z.strictObject({
  type: z.literal("leaf"),
  get children(): z.ZodArray<typeof AstNodeSchema> {
    return z.array(AstNodeSchema);
  },
});

export const ListSlotBodySchema = z.strictObject({
  type: z.literal("list"),
  dimension: z.number().int().min(1),
  get items(): z.ZodArray<typeof SlotSchema> {
    return z.array(SlotSchema);
  },
});

export const SlotBodySchema = z.discriminatedUnion("type", [
  LeafSlotBodySchema,
  ListSlotBodySchema,
]);

export const SlotSchema = z.strictObject({
  attrs: z.array(AttrSchema),
  get named(): z.ZodRecord<z.ZodString, z.ZodArray<typeof SlotSchema>> {
    return z.record(z.string(), z.array(SlotSchema));
  },
  body: SlotBodySchema,
});

export const TagNodeSchema = z.strictObject({
  type: z.literal("tag"),
  name: z.string(),
  attrs: z.array(AttrSchema),
  get named(): z.ZodRecord<z.ZodString, z.ZodArray<typeof SlotSchema>> {
    return z.record(z.string(), z.array(SlotSchema));
  },
  body: SlotBodySchema,
});

export const BlockNodeSchema = z.strictObject({
  type: z.literal("block"),
  name: z.string(),
  attrs: z.array(AttrSchema),
  get named(): z.ZodRecord<z.ZodString, z.ZodArray<typeof SlotSchema>> {
    return z.record(z.string(), z.array(SlotSchema));
  },
  body: SlotBodySchema,
});

export const LiteralBlockNodeSchema = z.strictObject({
  type: z.literal("literal_block"),
  get children(): z.ZodArray<typeof AstNodeSchema> {
    return z.array(AstNodeSchema);
  },
});

export const AstNodeSchema = z.discriminatedUnion("type", [
  TextNodeSchema,
  InlineLiteralNodeSchema,
  TagNodeSchema,
  BlockNodeSchema,
  LiteralBlockNodeSchema,
]);

export const AstSchema = z.array(AstNodeSchema);

export type FlagAttr = z.infer<typeof FlagAttrSchema>;
export type ValueAttr = z.infer<typeof ValueAttrSchema>;
export type KvAttr = z.infer<typeof KvAttrSchema>;
export type Attr = z.infer<typeof AttrSchema>;
export type TextNode = z.infer<typeof TextNodeSchema>;
export type InlineLiteralNode = z.infer<typeof InlineLiteralNodeSchema>;
export type LeafSlotBody = z.infer<typeof LeafSlotBodySchema>;
export type ListSlotBody = z.infer<typeof ListSlotBodySchema>;
export type SlotBody = z.infer<typeof SlotBodySchema>;
export type Slot = z.infer<typeof SlotSchema>;
export type TagNode = z.infer<typeof TagNodeSchema>;
export type BlockNode = z.infer<typeof BlockNodeSchema>;
export type LiteralBlockNode = z.infer<typeof LiteralBlockNodeSchema>;
export type AstNode = z.infer<typeof AstNodeSchema>;
export type Ast = z.infer<typeof AstSchema>;
