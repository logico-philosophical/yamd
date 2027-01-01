import { escapeHtml, renderError, renderOk, type Renderer } from "@yamd/renderer";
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

export function registerDefaultTags(
  renderer: Renderer,
  options: DefaultTagOptions = {}
): Renderer {
  renderer
    .define("p", {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<p>${s}</p>`),
    })
    .define([">", "quote"], {
      type: "leaf",
      accepts: "blocks",
      emits: "block",
      render: (s) => renderOk(`<blockquote>${s}</blockquote>`),
    })
    .define(["*", "i"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<i>${s}</i>`),
    })
    .define(["**", "b"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<b>${s}</b>`),
    })
    .define(["***", "bi"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<b><i>${s}</i></b>`),
    })
    .define("u", {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<u>${s}</u>`),
    })
    .define("s", {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<s>${s}</s>`),
    })
    .define("sup", {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<sup>${s}</sup>`),
    })
    .define("sub", {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<sub>${s}</sub>`),
    })
    .define(["=", "h1"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h1>${s}</h1>`),
    })
    .define(["==", "h2"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h2>${s}</h2>`),
    })
    .define(["===", "h3"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h3>${s}</h3>`),
    })
    .define(["====", "h4"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h4>${s}</h4>`),
    })
    .define(["=====", "h5"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h5>${s}</h5>`),
    })
    .define(["======", "h6"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h6>${s}</h6>`),
    })
    .define([";", "code"], {
      type: "leaf",
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<code>${s}</code>`),
    })
    .define([";;", "pre"], {
      type: "leaf",
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<pre><code>${s}</code></pre>`),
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
    .define("ul", {
      type: "list",
      accepts: "blocks",
      emits: "block",
      render: ({ items }) =>
        renderOk(`<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`),
    })
    .define("ol", {
      type: "list",
      accepts: "blocks",
      emits: "block",
      render: ({ items }) =>
        renderOk(`<ol>${items.map((item) => `<li>${item}</li>`).join("")}</ol>`),
    })
    .define("table", {
      type: "grid",
      accepts: "blocks",
      emits: "block",
      slots: {
        caption: { accepts: "inline", dimension: 0, cardinality: "optional" },
      },
      render: ({ rows, slots }) => {
        const capList = slots.caption;
        const capEntry = capList != null && capList.length > 0 ? capList[0] : null;
        const caption =
          capEntry != null && capEntry.body.type === "leaf"
            ? `<caption>${capEntry.body.value}</caption>`
            : "";
        let maxCols = 0;
        for (const row of rows) {
          if (row.length > maxCols) maxCols = row.length;
        }
        const trs = rows
          .map((row) => {
            const cells = Array.from(
              { length: maxCols },
              (_, i) => `<td>${i < row.length ? row[i] : ""}</td>`
            );
            return `<tr>${cells.join("")}</tr>`;
          })
          .join("");
        return renderOk(`<table>${caption}<tbody>${trs}</tbody></table>`);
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
