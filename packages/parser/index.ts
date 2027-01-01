import { AstSchema, type Ast } from "./ast.ts";
import { parse as parseRaw } from "./dist/parser.js";

export * from "./ast.ts";

export function parse(input: string): Ast {
  return AstSchema.parse(parseRaw(input));
}
