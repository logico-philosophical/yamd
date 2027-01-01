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
    .define("p", { accepts: "inline", emits: "block", render: (s) => renderOk(`<p>${s}</p>`) })
    .define([">", "quote"], {
      accepts: "blocks",
      emits: "block",
      render: (s) => renderOk(`<blockquote>${s}</blockquote>`),
    })
    .define(["*", "i"], { accepts: "inline", emits: "inline", render: (s) => renderOk(`<i>${s}</i>`) })
    .define(["**", "b"], {
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<b>${s}</b>`),
    })
    .define(["***", "bi"], {
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<b><i>${s}</i></b>`),
    })
    .define("u", { accepts: "inline", emits: "inline", render: (s) => renderOk(`<u>${s}</u>`) })
    .define("s", { accepts: "inline", emits: "inline", render: (s) => renderOk(`<s>${s}</s>`) })
    .define("sup", {
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<sup>${s}</sup>`),
    })
    .define("sub", {
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<sub>${s}</sub>`),
    })
    .define(["=", "h1"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h1>${s}</h1>`),
    })
    .define(["==", "h2"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h2>${s}</h2>`),
    })
    .define(["===", "h3"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h3>${s}</h3>`),
    })
    .define(["====", "h4"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h4>${s}</h4>`),
    })
    .define(["=====", "h5"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h5>${s}</h5>`),
    })
    .define(["======", "h6"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<h6>${s}</h6>`),
    })
    .define([";", "code"], {
      accepts: "inline",
      emits: "inline",
      render: (s) => renderOk(`<code>${s}</code>`),
    })
    .define([";;", "pre"], {
      accepts: "inline",
      emits: "block",
      render: (s) => renderOk(`<pre><code>${s}</code></pre>`),
    })
    .define(['"', "q"], { accepts: "plain", emits: "plain", render: (s) => renderOk(`“${s}”`) })
    .define(["'", "sq"], { accepts: "plain", emits: "plain", render: (s) => renderOk(`‘${s}’`) })
    .define(["\\", "br"], { accepts: "plain", emits: "inline", render: () => renderOk("<br>") })
    .define("hr", { accepts: "plain", emits: "block", render: () => renderOk("<hr>") })
    .define(["&", "entity"], {
      accepts: "plain",
      emits: "inline",
      render: (s) => (isValidEntity(s) ? renderOk(`&${s};`) : renderError("Invalid HTML entity")),
    })
    .define(["~", "link"], {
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
      accepts: "plain",
      emits: "block",
      render: (s) =>
        matchObject(normalizeUrl(s, "image"), {
          error: (e) => renderError(e.error),
          ok: (res) => renderOk(`<img src="${escapeHtml(res.url)}" alt="">`),
        }),
    });

  if (options.math != null) {
    registerMathTags(renderer, options.math);
  }
  if (options.highlight != null) {
    registerHighlightTags(renderer, options.highlight);
  }

  return renderer;
}
