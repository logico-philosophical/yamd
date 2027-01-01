declare module "*.peggy" {
  export function parse(input: string): unknown;
}

declare module "@yamd/parser/grammar.peggy" {
  export function parse(input: string): unknown;
}
