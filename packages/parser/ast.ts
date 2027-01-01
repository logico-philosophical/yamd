import { z } from "zod";

export const TextNodeSchema = z.strictObject({
  type: z.literal("text"),
  value: z.string(),
});

export const InlineLiteralNodeSchema = z.strictObject({
  type: z.literal("inline_literal"),
  value: z.string(),
});

export const TagNodeSchema = z.strictObject({
  type: z.literal("tag"),
  name: z.string(),
  get children(): z.ZodArray<typeof AstNodeSchema> {
    return z.array(AstNodeSchema);
  },
});

export const BlockNodeSchema = z.strictObject({
  type: z.literal("block"),
  name: z.string(),
  get children(): z.ZodArray<typeof AstNodeSchema> {
    return z.array(AstNodeSchema);
  },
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

export type TextNode = z.infer<typeof TextNodeSchema>;
export type InlineLiteralNode = z.infer<typeof InlineLiteralNodeSchema>;
export type TagNode = z.infer<typeof TagNodeSchema>;
export type BlockNode = z.infer<typeof BlockNodeSchema>;
export type LiteralBlockNode = z.infer<typeof LiteralBlockNodeSchema>;
export type AstNode = z.infer<typeof AstNodeSchema>;
export type Ast = z.infer<typeof AstSchema>;
