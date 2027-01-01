import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import katex from "katex";
import { createRenderer, escapeHtml, parse, registerDefaultTags } from "yamd";

const docsDir = import.meta.dirname;
const distDir = path.join(docsDir, "dist");
const require = createRequire(import.meta.url);

const PAGES = [
  { slug: "index", title: "Overview", file: "index.yamd" },
  { slug: "guide", title: "User Guide", file: "guide.yamd" },
  { slug: "api", title: "API & SemVer", file: "api.yamd" },
  { slug: "syntax", title: "Syntax", file: "syntax.yamd" },
  { slug: "ast", title: "AST", file: "ast.yamd" },
  { slug: "evaluation", title: "Evaluation", file: "evaluation.yamd" },
];

const tsParser = javascriptLanguage.parser.configure({ dialect: "ts" });

const renderer = registerDefaultTags(createRenderer(), {
  math: {
    render: (tex, { displayMode }) =>
      katex.renderToString(tex, { displayMode, throwOnError: false }),
  },
  highlight: {
    highlight: (code) => {
      const tree = tsParser.parse(code);
      let out = "";
      let pos = 0;
      highlightTree(tree, classHighlighter, (from, to, classes) => {
        if (from > pos) {
          out += escapeHtml(code.slice(pos, from));
        }
        out += `<span class="${classes}">${escapeHtml(code.slice(from, to))}</span>`;
        pos = to;
      });
      if (pos < code.length) {
        out += escapeHtml(code.slice(pos));
      }
      return out;
    },
  },
});

const DOCS_CSS = `
:root {
  color-scheme: light dark;
  --bg: #f6f7f9;
  --surface: #ffffff;
  --surface-subtle: #f0f2f5;
  --border: #dcdfe4;
  --text: #16191f;
  --text-muted: #5c6573;
  --accent: #2563eb;
  --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f1115;
    --surface: #161920;
    --surface-subtle: #1d212b;
    --border: #2a2f3a;
    --text: #e6eaf0;
    --text-muted: #8b95a7;
    --accent: #60a5fa;
  }
}

* { box-sizing: border-box; }

body {
  margin: 0;
  font-family: var(--sans);
  background: var(--bg);
  color: var(--text);
  line-height: 1.6;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.5rem;
  padding: 0.75rem 1.5rem;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  text-decoration: none;
  color: var(--text);
  font-weight: 700;
  font-size: 1.05rem;
}

.brand span {
  font-weight: 400;
  color: var(--text-muted);
  font-size: 0.88rem;
}

.nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}

.nav a {
  padding: 0.3rem 0.65rem;
  border-radius: 6px;
  text-decoration: none;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.nav a:hover {
  background: var(--surface-subtle);
  color: var(--text);
}

.nav a.active {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-weight: 600;
}

.nav a.playground-link {
  margin-left: 0.35rem;
  border: 1px solid var(--border);
  color: var(--text);
}

.page {
  max-width: 860px;
  margin: 2rem auto 4rem;
  padding: 2rem 2.25rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
}

.footer {
  max-width: 860px;
  margin: 0 auto 3rem;
  padding: 0 0.5rem;
  font-size: 0.82rem;
  color: var(--text-muted);
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.footer a {
  color: var(--accent);
}

.yamd .tok-keyword { color: #7c3aed; font-weight: 600; }
.yamd .tok-string, .yamd .tok-string2 { color: #047857; }
.yamd .tok-number, .yamd .tok-bool, .yamd .tok-atom { color: #b45309; }
.yamd .tok-comment { color: var(--text-muted); font-style: italic; }
.yamd .tok-variableName { color: var(--text); }
.yamd .tok-propertyName, .yamd .tok-typeName { color: #1d4ed8; }
.yamd .tok-operator, .yamd .tok-punctuation { color: var(--text-muted); }

@media (prefers-color-scheme: dark) {
  .yamd .tok-keyword { color: #c4b5fd; }
  .yamd .tok-string, .yamd .tok-string2 { color: #6ee7b7; }
  .yamd .tok-number, .yamd .tok-bool, .yamd .tok-atom { color: #fbbf24; }
  .yamd .tok-propertyName, .yamd .tok-typeName { color: #93c5fd; }
}

@media (max-width: 640px) {
  .page {
    margin: 0;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
    padding: 1.25rem 1rem;
  }
}
`;

function renderPageHtml(page, contentHtml) {
  const navLinks = PAGES.map((p) => {
    const href = p.slug === "index" ? "./index.html" : `./${p.slug}.html`;
    const cls = p.slug === page.slug ? ' class="active"' : "";
    return `<a href="${href}"${cls}>${escapeHtml(p.title)}</a>`;
  }).join("\n        ");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)} — yamd docs</title>
    <link rel="stylesheet" href="./assets/yamd.css" />
    <link rel="stylesheet" href="./assets/katex/katex.min.css" />
    <link rel="stylesheet" href="./assets/docs.css" />
  </head>
  <body>
    <header class="topbar">
      <a class="brand" href="./index.html">yamd <span>docs</span></a>
      <nav class="nav" aria-label="Documentation">
        ${navLinks}
        <a class="playground-link" href="../">Playground ↗</a>
      </nav>
    </header>
    <main class="page yamd">
${contentHtml}
    </main>
    <footer class="footer">
      <span>Written in <a href="https://github.com/logico-philosophical/yamd/blob/main/docs/${encodeURIComponent(page.file)}">${escapeHtml(page.file)}</a> and rendered by yamd itself.</span>
      <a href="https://github.com/logico-philosophical/yamd">GitHub</a>
    </footer>
  </body>
</html>
`;
}

fs.rmSync(distDir, { recursive: true, force: true });
const assetsDir = path.join(distDir, "assets");
const katexDistDir = path.join(path.dirname(require.resolve("katex/package.json")), "dist");
const yamdCssPath = require.resolve("yamd/styles.css");

fs.mkdirSync(path.join(assetsDir, "katex"), { recursive: true });
fs.copyFileSync(yamdCssPath, path.join(assetsDir, "yamd.css"));
fs.writeFileSync(path.join(assetsDir, "docs.css"), DOCS_CSS.trimStart(), "utf8");
fs.copyFileSync(
  path.join(katexDistDir, "katex.min.css"),
  path.join(assetsDir, "katex", "katex.min.css")
);
fs.cpSync(path.join(katexDistDir, "fonts"), path.join(assetsDir, "katex", "fonts"), {
  recursive: true,
});

for (const page of PAGES) {
  const srcPath = path.join(docsDir, page.file);
  const source = fs.readFileSync(srcPath, "utf8");
  const ast = parse(source);
  const { html, errors } = renderer.render(ast);
  if (errors.length > 0) {
    throw new Error(
      `yamd render errors in ${page.file}:\n${errors.map((e) => JSON.stringify(e)).join("\n")}`
    );
  }
  fs.writeFileSync(path.join(distDir, `${page.slug}.html`), renderPageHtml(page, html), "utf8");
}

console.log(`Built ${String(PAGES.length)} yamd doc pages -> docs/dist/`);
