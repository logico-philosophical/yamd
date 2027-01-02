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
import { matchObject } from "@yamd/utils";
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
    render: (code) => {
      try {
        return renderOk(`<pre class="hl"><code>${adapter.highlight(code)}</code></pre>`);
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

function defineList(renderer: Renderer, tag: "ul" | "ol"): Renderer {
  return renderer.define(tag, {
    type: "list",
    accepts: "blocks",
    emits: "block",
    render: ({ itemNodes }) =>
      renderElement(
        tag,
        itemNodes.map((children): ElementRenderNode => ({ type: "element", tag: "li", children }))
      ),
  });
}

export function registerDefaultTags(
  renderer: Renderer,
  options: DefaultTagOptions = {}
): Renderer {
  defineWrapper(renderer, "p", "inline", "block", "p");
  defineWrapper(renderer, [">", "quote"], "blocks", "block", "blockquote");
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
  defineList(renderer, "ul");
  defineList(renderer, "ol");

  renderer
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
      render: (s) => renderOk(`“${s}”`),
    })
    .define(["'", "sq"], {
      type: "leaf",
      accepts: "plain",
      emits: "plain",
      render: (s) => renderOk(`‘${s}’`),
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
      accepts: "plain",
      emits: "inline",
      render: (s) =>
        matchObject(normalizeUrl(s, "link"), {
          error: (e) => renderError(e.error),
          ok: (res) => {
            const escaped = escapeHtml(res.url);
            const rel = res.isExternal ? ' rel="noopener noreferrer"' : "";
            return renderOk(`<a href="${escaped}"${rel}>${escaped}</a>`);
          },
        }),
    })
    .define("img", {
      type: "leaf",
      accepts: "plain",
      emits: "block",
      render: (s) =>
        matchObject(normalizeUrl(s, "image"), {
          error: (e) => renderError(e.error),
          ok: (res) => renderOk(`<img src="${escapeHtml(res.url)}" alt="">`),
        }),
    })
    .define("table", {
      type: "grid",
      accepts: "blocks",
      emits: "block",
      slots: {
        caption: { accepts: "inline", dimension: 0, count: "optional" },
      },
      render: ({ rowNodes, slots }) => {
        const tableChildren: ElementRenderNode[] = [];
        if (slots.caption != null) {
          tableChildren.push({
            type: "element",
            tag: "caption",
            children: slots.caption.body.nodes,
          });
        }

        let maxCols = 0;
        for (const row of rowNodes) {
          if (row.length > maxCols) maxCols = row.length;
        }
        const trs: ElementRenderNode[] = rowNodes.map((row) => ({
          type: "element",
          tag: "tr",
          children: Array.from({ length: maxCols }, (_, i): ElementRenderNode => ({
            type: "element",
            tag: "td",
            children: i < row.length ? row[i] : [],
          })),
        }));
        tableChildren.push({ type: "element", tag: "tbody", children: trs });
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
