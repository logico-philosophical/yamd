import fs from "node:fs";
import peggy from "peggy";
import { AstSchema, type Ast } from "./ast.ts";

export * from "./ast.ts";

const grammarSource = fs.readFileSync(new URL("./grammar.peggy", import.meta.url), "utf8");
const compiledParser = peggy.generate(grammarSource, { cache: false });

export function parse(input: string): Ast {
  const raw: unknown = compiledParser.parse(input);
  return AstSchema.parse(raw);
}
