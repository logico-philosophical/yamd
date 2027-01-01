import type { AstNode, BlockNode, TagNode } from "@yamd/parser/ast";
import { assertNever, matchObject, matchString } from "@yamd/utils";

export type Emits = "plain" | "inline" | "block";
export type Accepts = "plain" | "inline" | "blocks";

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

export type ElementDef = {
  accepts: Accepts;
  emits: Emits;
  render: (content: string) => ElementRenderResult;
};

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
    element_error: (e) => `[${e.name}]: ${e.message}`,
    missing_paragraph_def: () => 'Missing required "p" element definition for auto-paragraph',
  });
}

export function defaultOnError(error: RenderError): string {
  const message = formatError(error);
  const isPlainContext = matchObject(error, {
    unknown_element: (e) => e.parentAccepts === "plain",
    incompatible_content: (e) => e.parentAccepts === "plain",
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

export function createRenderer(options: RendererOptions = {}): Renderer {
  const defs = new Map<string, ElementDef>();
  const onError = options.onError ?? defaultOnError;

  const renderer: Renderer = {
    define: (name, def) => {
      const entry: ElementDef = {
        accepts: def.accepts,
        emits: def.emits,
        render: def.render,
      };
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

        // A `literal_block` inside an inline `tag` must close `]` on a dedented line,
        // leaving a single trailing EOL (+ optional indent) text node after it.
        let children = node.children;
        if (node.type === "tag" && children.length >= 2) {
          const last = children[children.length - 1];
          const prev = children[children.length - 2];
          if (
            prev.type === "literal_block" &&
            last.type === "text" &&
            CLOSING_DEDENT_RE.test(last.value)
          ) {
            children = children.slice(0, -1);
          }
        }

        const evaluated = evaluateList(children, def.accepts, false);
        const rendered = def.render(assemble(evaluated, def.accepts));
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

      function assemble(items: readonly EvaluatedItem[], accepts: Accepts): string {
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
          inline: () => renderInlineItems(items as readonly InlineItem[]),
          blocks: () => {
            const blocks: string[] = [];
            let run: InlineItem[] = [];

            function flush(): void {
              while (run.length > 0) {
                const first = run[0];
                if (first.type !== "source_text") break;
                const trimmed = first.value.replace(/^[ \t\r\n]+/, "");
                if (!trimmed) {
                  run.shift();
                } else {
                  run[0] = { type: "source_text", value: trimmed };
                  break;
                }
              }
              while (run.length > 0) {
                const last = run[run.length - 1];
                if (last.type !== "source_text") break;
                const trimmed = last.value.replace(/[ \t\r\n]+$/, "");
                if (!trimmed) {
                  run.pop();
                } else {
                  run[run.length - 1] = { type: "source_text", value: trimmed };
                  break;
                }
              }
              if (run.length === 0) return;

              const inlineHtml = renderInlineItems(run);
              run = [];

              const pDef = defs.get("p") ?? null;
              if (pDef == null) {
                const error: RenderError = { type: "missing_paragraph_def" };
                errors.push(error);
                const placeholder = onError(error);
                if (placeholder) blocks.push(placeholder);
                return;
              }

              matchObject(pDef.render(inlineHtml), {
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
      return { html: assemble(rootItems, "blocks"), errors };
    },
  };

  return renderer;
}
