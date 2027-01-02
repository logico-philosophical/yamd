import {
  escapeHtml,
  renderElement,
  renderError,
  renderOk,
  type Accepts,
  type ElementRenderNode,
  type Emits,
  type Renderer,
} from "@yamd/renderer";
import { matchObject, matchString } from "@yamd/utils";
import { normalizeUrl } from "./url.ts";

export { normalizeUrl, type NormalizedUrlResult, type UrlTarget } from "./url.ts";

export type MathAdapter = {
  render: (tex: string, options: { displayMode: boolean }) => string;
};

export type HighlightAdapter = {
  highlight: (code: string, options?: { language?: string }) => string;
};

export type DefaultTagOptions = {
  math?: MathAdapter;
  highlight?: HighlightAdapter;
};

const NAMED_ENTITY_RE = /^[a-zA-Z][a-zA-Z0-9]{0,49}$/;
const DEC_ENTITY_RE = /^#([0-9]{1,7})$/;
const HEX_ENTITY_RE = /^#x([0-9a-fA-F]{1,6})$/;

const BASIC_ENTITY_DECODE: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

function decodeEscapedPlain(html: string): string {
  return html.replace(
    /&(?:amp|lt|gt|quot|#39);/g,
    (entity) => BASIC_ENTITY_DECODE[entity] ?? entity
  );
}

function isValidEntity(value: string): boolean {
  if (NAMED_ENTITY_RE.test(value)) return true;

  const dec = DEC_ENTITY_RE.exec(value);
  if (dec != null) {
    const codePoint = Number.parseInt(dec[1], 10);
    return codePoint >= 1 && codePoint <= 0x10ffff && (codePoint < 0xd800 || codePoint > 0xdfff);
  }

  const hex = HEX_ENTITY_RE.exec(value);
  if (hex != null) {
    const codePoint = Number.parseInt(hex[1], 16);
    return codePoint >= 1 && codePoint <= 0x10ffff && (codePoint < 0xd800 || codePoint > 0xdfff);
  }

  return false;
}

export function registerMathTags(renderer: Renderer, adapter: MathAdapter): Renderer {
  return renderer
    .define(["$", "math"], {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: (tex) => {
        try {
          return renderOk(adapter.render(tex, { displayMode: false }));
        } catch (err) {
          return renderError(err instanceof Error ? err.message : String(err));
        }
      },
    })
    .define(["$$", "dmath"], {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      render: (tex) => {
        try {
          return renderOk(adapter.render(tex, { displayMode: true }));
        } catch (err) {
          return renderError(err instanceof Error ? err.message : String(err));
        }
      },
    });
}

export function registerHighlightTags(renderer: Renderer, adapter: HighlightAdapter): Renderer {
  return renderer.define([";;;", "hl"], {
    type: "leaf",
    accepts: "plain",
    emits: "block",
    attrs: {
      lang: { type: "string", default: true },
    },
    render: (code, _slots, _nodes, attrs) => {
      try {
        const highlighted =
          attrs.lang != null
            ? adapter.highlight(code, { language: attrs.lang })
            : adapter.highlight(code);
        return renderOk(`<pre class="hl"><code>${highlighted}</code></pre>`);
      } catch (err) {
        return renderError(err instanceof Error ? err.message : String(err));
      }
    },
  });
}

function defineWrapper(
  renderer: Renderer,
  names: string | readonly string[],
  accepts: Accepts,
  emits: Emits,
  htmlTag: string
): Renderer {
  return renderer.define(names, {
    type: "leaf",
    accepts,
    emits,
    render: (_s, _slots, nodes) => renderElement(htmlTag, nodes),
  });
}

export function registerDefaultTags(
  renderer: Renderer,
  options: DefaultTagOptions = {}
): Renderer {
  defineWrapper(renderer, "p", "inline", "block", "p");
  defineWrapper(renderer, ["*", "i"], "inline", "inline", "i");
  defineWrapper(renderer, ["**", "b"], "inline", "inline", "b");
  defineWrapper(renderer, "u", "inline", "inline", "u");
  defineWrapper(renderer, "s", "inline", "inline", "s");
  defineWrapper(renderer, "sup", "inline", "inline", "sup");
  defineWrapper(renderer, "sub", "inline", "inline", "sub");
  defineWrapper(renderer, ["=", "h1"], "inline", "block", "h1");
  defineWrapper(renderer, ["==", "h2"], "inline", "block", "h2");
  defineWrapper(renderer, ["===", "h3"], "inline", "block", "h3");
  defineWrapper(renderer, ["====", "h4"], "inline", "block", "h4");
  defineWrapper(renderer, ["=====", "h5"], "inline", "block", "h5");
  defineWrapper(renderer, ["======", "h6"], "inline", "block", "h6");
  defineWrapper(renderer, [";", "code"], "inline", "inline", "code");

  renderer
    .define([">", "quote"], {
      type: "leaf",
      accepts: "blocks",
      emits: "block",
      attrs: {
        type: { type: "enum", values: ["info", "warn"], default: true },
      },
      render: (_s, _slots, nodes, attrs) =>
        attrs.type != null
          ? renderElement("blockquote", nodes, { class: `yamd-bq-${attrs.type}` })
          : renderElement("blockquote", nodes),
    })
    .define("ul", {
      type: "list",
      accepts: "blocks",
      emits: "block",
      render: ({ itemNodes }) =>
        renderElement(
          "ul",
          itemNodes.map((children): ElementRenderNode => ({ type: "element", tag: "li", children }))
        ),
    })
    .define("ol", {
      type: "list",
      accepts: "blocks",
      emits: "block",
      attrs: {
        start: { type: "number", integer: true },
      },
      itemAttrs: {
        value: { type: "number", integer: true },
      },
      render: ({ itemNodes, itemAttrs, attrs }) => {
        const listItems = itemNodes.map((children, i): ElementRenderNode => {
          const itemValue = itemAttrs[i].value;
          return itemValue != null
            ? { type: "element", tag: "li", attrs: { value: String(itemValue) }, children }
            : { type: "element", tag: "li", children };
        });
        return attrs.start != null
          ? renderElement("ol", listItems, { start: String(attrs.start) })
          : renderElement("ol", listItems);
      },
    })
    .define(["***", "bi"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (_s, _slots, nodes) =>
        renderElement("b", [{ type: "element", tag: "i", children: nodes }]),
    })
    .define([";;", "pre"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (_s, _slots, nodes) =>
        renderElement("pre", [{ type: "element", tag: "code", children: nodes }]),
    })
    .define(['"', "q"], {
      type: "leaf",
      accepts: "plain",
      emits: "plain",
      attrs: {
        type: { type: "enum", values: ["normal", "angle", "corner"], default: true },
      },
      render: (s, _slots, _nodes, attrs) =>
        matchString(attrs.type ?? "normal", {
          normal: () => renderOk(`“${s}”`),
          angle: () => renderOk(`《${s}》`),
          corner: () => renderOk(`『${s}』`),
        }),
    })
    .define(["'", "sq"], {
      type: "leaf",
      accepts: "plain",
      emits: "plain",
      attrs: {
        type: { type: "enum", values: ["normal", "angle", "corner"], default: true },
      },
      render: (s, _slots, _nodes, attrs) =>
        matchString(attrs.type ?? "normal", {
          normal: () => renderOk(`‘${s}’`),
          angle: () => renderOk(`〈${s}〉`),
          corner: () => renderOk(`「${s}」`),
        }),
    })
    .define(["\\", "br"], {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: () => renderOk("<br>"),
    })
    .define("hr", {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      render: () => renderOk("<hr>"),
    })
    .define(["&", "entity"], {
      type: "leaf",
      accepts: "plain",
      emits: "inline",
      render: (s) => (isValidEntity(s) ? renderOk(`&${s};`) : renderError("Invalid HTML entity")),
    })
    .define(["~", "link"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      attrs: {
        href: { type: "string", default: true },
      },
      render: (s, _slots, nodes, attrs) => {
        if (attrs.href != null) {
          return matchObject(normalizeUrl(attrs.href, "link"), {
            error: (e) => renderError(e.error),
            ok: (res) => {
              const linkAttrs: Record<string, string> = res.isExternal
                ? { href: res.url, rel: "noopener noreferrer" }
                : { href: res.url };
              const children =
                nodes.length > 0 ? nodes : [{ type: "html" as const, html: escapeHtml(res.url) }];
              return renderElement("a", children, linkAttrs);
            },
          });
        }

        if (nodes.some((n) => n.type !== "html") || s.includes("<")) {
          return renderError("Link without href attribute must contain plain URL text");
        }
        const rawUrl = decodeEscapedPlain(s);
        return matchObject(normalizeUrl(rawUrl, "link"), {
          error: (e) => renderError(e.error),
          ok: (res) => {
            const escaped = escapeHtml(res.url);
            const rel = res.isExternal ? ' rel="noopener noreferrer"' : "";
            return renderOk(`<a href="${escaped}"${rel}>${escaped}</a>`);
          },
        });
      },
    })
    .define("img", {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      attrs: {
        src: { type: "string", default: true },
        alt: { type: "string" },
      },
      render: (s, _slots, _nodes, attrs) => {
        const rawUrl = attrs.src ?? s;
        const alt = attrs.alt ?? (attrs.src != null ? s.trim() : "");
        return matchObject(normalizeUrl(rawUrl, "image"), {
          error: (e) => renderError(e.error),
          ok: (res) =>
            renderOk(`<img src="${escapeHtml(res.url)}" alt="${escapeHtml(alt)}">`),
        });
      },
    })
    .define("table", {
      type: "grid",
      accepts: "blocks",
      emits: "block",
      slots: {
        caption: { accepts: "inline", dimension: 0, count: "optional" },
      },
      rowAttrs: {
        th: { type: "flag" },
        align: { type: "enum", values: ["left", "center", "right"] },
      },
      cellAttrs: {
        th: { type: "flag" },
        align: { type: "enum", values: ["left", "center", "right"] },
        colspan: { type: "number", integer: true, min: 1 },
        rowspan: { type: "number", integer: true, min: 1 },
      },
      render: ({ rowNodes, rowAttrs, cellAttrs, slots }) => {
        const tableChildren: ElementRenderNode[] = [];
        if (slots.caption != null) {
          tableChildren.push({
            type: "element",
            tag: "caption",
            children: slots.caption.body.nodes,
          });
        }

        let maxCols = 0;
        const rowWidths: number[] = [];
        for (let r = 0; r < rowNodes.length; r++) {
          let width = 0;
          for (let c = 0; c < rowNodes[r].length; c++) {
            width += cellAttrs[r][c].colspan ?? 1;
          }
          rowWidths.push(width);
          if (width > maxCols) maxCols = width;
        }

        function buildRow(r: number): ElementRenderNode {
          const row = rowNodes[r];
          const rAttr = rowAttrs[r];
          const cells: ElementRenderNode[] = [];

          for (let c = 0; c < row.length; c++) {
            const cAttr = cellAttrs[r][c];
            const cellTag = rAttr.th || cAttr.th ? "th" : "td";
            const effectiveAlign = cAttr.align ?? rAttr.align;
            const htmlAttrs: Record<string, string> = {};
            if (effectiveAlign != null) {
              htmlAttrs.style = `text-align: ${effectiveAlign}`;
            }
            if (cAttr.colspan != null) {
              htmlAttrs.colspan = String(cAttr.colspan);
            }
            if (cAttr.rowspan != null) {
              htmlAttrs.rowspan = String(cAttr.rowspan);
            }
            cells.push(
              Object.keys(htmlAttrs).length > 0
                ? { type: "element", tag: cellTag, attrs: htmlAttrs, children: row[c] }
                : { type: "element", tag: cellTag, children: row[c] }
            );
          }

          const padCount = maxCols - rowWidths[r];
          const padTag = rAttr.th ? "th" : "td";
          for (let p = 0; p < padCount; p++) {
            cells.push(
              rAttr.align != null
                ? {
                    type: "element",
                    tag: padTag,
                    attrs: { style: `text-align: ${rAttr.align}` },
                    children: [],
                  }
                : { type: "element", tag: padTag, children: [] }
            );
          }

          return { type: "element", tag: "tr", children: cells };
        }

        let headCount = 0;
        while (headCount < rowNodes.length && rowAttrs[headCount].th) {
          headCount++;
        }

        if (headCount > 0) {
          const headTrs: ElementRenderNode[] = [];
          for (let r = 0; r < headCount; r++) {
            headTrs.push(buildRow(r));
          }
          tableChildren.push({ type: "element", tag: "thead", children: headTrs });
        }

        if (headCount < rowNodes.length || headCount === 0) {
          const bodyTrs: ElementRenderNode[] = [];
          for (let r = headCount; r < rowNodes.length; r++) {
            bodyTrs.push(buildRow(r));
          }
          tableChildren.push({ type: "element", tag: "tbody", children: bodyTrs });
        }

        return renderElement("table", tableChildren);
      },
    });

  if (options.math != null) {
    registerMathTags(renderer, options.math);
  }
  if (options.highlight != null) {
    registerHighlightTags(renderer, options.highlight);
  }

  return renderer;
}
