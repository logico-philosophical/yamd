import { matchObject } from "@yamd/utils";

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

export function appendRenderNodes(target: RenderNode[], incoming: readonly RenderNode[]): void {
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
        const elementNode: ElementRenderNode =
          n.attrs != null
            ? { type: "element", tag: n.tag, attrs: n.attrs, children: foldedChildren }
            : { type: "element", tag: n.tag, children: foldedChildren };
        if (!containsComponent(foldedChildren)) {
          appendRenderNodes(out, [{ type: "html", html: serializeElementNode(elementNode) }]);
        } else {
          out.push(elementNode);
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
