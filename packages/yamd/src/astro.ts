import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, type Ast, type AstNode, type SlotBody } from "@yamd/parser";
import {
  createRenderer,
  escapeHtml,
  renderNodesToHtml,
  type ElementRenderNode,
  type RenderError,
  type RenderNode,
  type Renderer,
} from "@yamd/renderer";
import { registerDefaultTags } from "@yamd/tags";
import { matchObject } from "@yamd/utils";
import type { Loader, LoaderContext } from "astro/loaders";

/** Heading entry matching Astro's `MarkdownHeading` contract for Starlight TOCs. */
export type YamdHeading = {
  depth: number;
  slug: string;
  text: string;
};

/** Context passed to `getEntryData` for each discovered `.yamd` file. */
export type YamdLoaderFileContext = {
  /** Collection entry ID (e.g. `"index"` for `index.yamd`, `"guide"` for `guide.yamd`). */
  id: string;
  /** POSIX-normalized path relative to `options.base` (e.g. `"guide.yamd"`). */
  relativePath: string;
  /** Absolute path to the source file on disk. */
  filePath: string;
  /** Raw `.yamd` source text. */
  source: string;
  /** Parsed, Zod-validated AST. */
  ast: Ast;
  /** Title extracted from the leading `[=...]` / `[h1 ...]` heading, or derived from filename. */
  title: string;
  /** Headings extracted from the rendered HTML body (`{ depth, slug, text }[]`). */
  headings: readonly YamdHeading[];
};

/** Configuration for `yamdLoader(...)`. */
export type YamdLoaderOptions = {
  /** Directory containing `.yamd` files (relative to Astro's `config.root`, absolute path, or `URL`). */
  base: string | URL;
  /** File extension to load without leading dot. Defaults to `"yamd"`. */
  extension?: string;
  /** Custom yamd renderer. Defaults to `registerDefaultTags(createRenderer())`. */
  renderer?: Renderer;
  /**
   * Remove the leading level-1 heading (`[=...]` / `[h1 ...]`) from the rendered body
   * after extracting it as `data.title`. Defaults to `true` (matches Starlight, which
   * renders `<h1>{data.title}</h1>` itself).
   */
  stripLeadingH1?: boolean;
  /**
   * Inject `id="<slug>"` onto rendered `<h1>`–`<h6>` tags that lack an `id` so
   * Starlight's "On this page" TOC anchors scroll cleanly. Defaults to `true`.
   */
  injectHeadingIds?: boolean;
  /** Optional hook to supply or override collection `data` fields (e.g. `title`, `description`, `sidebar`). */
  getEntryData?: (context: YamdLoaderFileContext) => Record<string, unknown>;
  /** Optional custom ID generator from POSIX `relativePath`. */
  generateId?: (relativePath: string) => string;
  /**
   * Called when `renderer.render(...)` reports one or more `RenderError`s.
   * Defaults to throwing an `Error` so broken docs fail the build loudly.
   */
  onRenderErrors?: (errors: readonly RenderError[], filePath: string) => void;
};

type LeadingHeading =
  | { type: "none" }
  | { type: "h1"; title: string; nodeIndex: number };

const HTML_ENTITY_DECODE: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
};

/** Converts heading plain text into a URL-safe slug. */
export function slugifyHeading(text: string): string {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
    .trim()
    .replace(/[\s-]+/g, "-");
  return normalized.length > 0 ? normalized : "section";
}

function decodeBasicEntities(text: string): string {
  return text.replace(
    /&(?:amp|lt|gt|quot|#39|#x27);/g,
    (entity) => HTML_ENTITY_DECODE[entity] ?? entity
  );
}

function extractNodeText(node: AstNode): string {
  return matchObject(node, {
    text: (n) => n.value,
    inline_literal: (n) => n.value,
    tag: (n) => extractSlotBodyText(n.body),
    block: (n) => extractSlotBodyText(n.body),
    literal_block: (n) => n.children.map(extractNodeText).join(""),
  });
}

function extractSlotBodyText(body: SlotBody): string {
  return matchObject(body, {
    leaf: (b) => b.children.map(extractNodeText).join(""),
    list: (b) => b.items.map((item) => extractSlotBodyText(item.body)).join(" "),
  });
}

function findLeadingH1(ast: Ast): LeadingHeading {
  for (let i = 0; i < ast.length; i++) {
    const node = ast[i];
    if (node.type === "text" && node.value.trim().length === 0) {
      continue;
    }
    if (
      (node.type === "tag" || node.type === "block") &&
      (node.name === "=" || node.name === "h1")
    ) {
      const title = extractSlotBodyText(node.body).trim();
      if (title.length > 0) {
        return { type: "h1", title, nodeIndex: i };
      }
    }
    return { type: "none" };
  }
  return { type: "none" };
}

function humanizeSlug(relativePath: string, extension: string): string {
  const withoutExt = relativePath.slice(0, -(extension.length + 1));
  const baseName = path.posix.basename(withoutExt);
  if (baseName === "index") return "Home";
  return baseName
    .split(/[-_]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function defaultGenerateId(relativePath: string, extension: string): string {
  const posixPath = relativePath.split(path.sep).join("/");
  const suffix = `.${extension}`;
  const withoutExt = posixPath.endsWith(suffix)
    ? posixPath.slice(0, -suffix.length)
    : posixPath;
  if (withoutExt.endsWith("/index")) return withoutExt.slice(0, -"/index".length);
  return withoutExt;
}

function annotateHtmlHeadings(
  html: string,
  injectIds: boolean,
  headings: YamdHeading[],
  slugCounts: Map<string, number>
): string {
  return html.replace(
    /<h([1-6])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/gi,
    (fullMatch, levelText: string, attrs: string, innerHtml: string) => {
      const depth = Number(levelText);
      const plainText = decodeBasicEntities(innerHtml.replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim();

      const existingIdMatch = /\bid=(?:"([^"]+)"|'([^']+)')/i.exec(attrs);
      let slug: string;
      if (existingIdMatch != null) {
        slug = existingIdMatch[1] || existingIdMatch[2] || slugifyHeading(plainText);
      } else {
        const baseSlug = slugifyHeading(plainText);
        const seen = slugCounts.get(baseSlug) ?? 0;
        slugCounts.set(baseSlug, seen + 1);
        slug = seen === 0 ? baseSlug : `${baseSlug}-${String(seen)}`;
      }

      headings.push({ depth, slug, text: plainText });

      if (!injectIds || existingIdMatch != null) {
        return fullMatch;
      }
      return `<h${levelText} id="${escapeHtml(slug)}"${attrs}>${innerHtml}</h${levelText}>`;
    }
  );
}

function annotateNodeHeadings(
  nodes: readonly RenderNode[],
  injectIds: boolean,
  headings: YamdHeading[],
  slugCounts: Map<string, number>
): RenderNode[] {
  return nodes.map((node): RenderNode =>
    matchObject(node, {
      html: (n): RenderNode => ({
        type: "html",
        html: annotateHtmlHeadings(n.html, injectIds, headings, slugCounts),
      }),
      element: (n): RenderNode => {
        const headingMatch = /^h([1-6])$/i.exec(n.tag);
        if (headingMatch != null) {
          const depth = Number(headingMatch[1]);
          const innerHtml = renderNodesToHtml(n.children);
          const plainText = decodeBasicEntities(innerHtml.replace(/<[^>]+>/g, ""))
            .replace(/\s+/g, " ")
            .trim();
          const existingId = n.attrs?.id ?? null;
          let slug: string;
          if (existingId != null && existingId.length > 0) {
            slug = existingId;
          } else {
            const baseSlug = slugifyHeading(plainText);
            const seen = slugCounts.get(baseSlug) ?? 0;
            slugCounts.set(baseSlug, seen + 1);
            slug = seen === 0 ? baseSlug : `${baseSlug}-${String(seen)}`;
          }
          headings.push({ depth, slug, text: plainText });
          const nextAttrs =
            injectIds && (existingId == null || existingId.length === 0)
              ? { ...n.attrs, id: slug }
              : n.attrs;
          const updated: ElementRenderNode =
            nextAttrs != null
              ? { type: "element", tag: n.tag, attrs: nextAttrs, children: n.children }
              : { type: "element", tag: n.tag, children: n.children };
          return updated;
        }
        const nextChildren = annotateNodeHeadings(n.children, injectIds, headings, slugCounts);
        return n.attrs != null
          ? { type: "element", tag: n.tag, attrs: n.attrs, children: nextChildren }
          : { type: "element", tag: n.tag, children: nextChildren };
      },
      component: (n): RenderNode => n,
    })
  );
}

function extractAndAnnotateTreeHeadings(
  nodes: readonly RenderNode[],
  injectIds: boolean
): { nodes: RenderNode[]; html: string; headings: YamdHeading[] } {
  const headings: YamdHeading[] = [];
  const slugCounts = new Map<string, number>();
  const annotatedNodes = annotateNodeHeadings(nodes, injectIds, headings, slugCounts);
  return {
    nodes: annotatedNodes,
    html: renderNodesToHtml(annotatedNodes),
    headings,
  };
}

function resolveBaseDir(base: string | URL, configRoot: URL): string {
  if (base instanceof URL) {
    return fileURLToPath(base);
  }
  if (path.isAbsolute(base)) {
    return base;
  }
  return path.resolve(fileURLToPath(configRoot), base);
}

async function collectFiles(
  rootDir: string,
  currentDir: string,
  suffix: string,
  out: string[]
): Promise<void> {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(rootDir, fullPath, suffix, out);
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join("/");
      out.push(rel);
    }
  }
}

function defaultOnRenderErrors(errors: readonly RenderError[], filePath: string): void {
  const details = errors.map((e) => JSON.stringify(e)).join("\n");
  throw new Error(`yamd render errors in ${filePath}:\n${details}`);
}

/**
 * Astro Content Loader for `.yamd` documents.
 *
 * Parses and renders `.yamd` files with yamd and populates Astro's content store
 * with pre-rendered HTML and extracted heading metadata — compatible with Astro
 * Starlight (`docsSchema()`) out of the box, with zero Markdown required.
 */
export function yamdLoader(options: YamdLoaderOptions): Loader {
  const extension = (options.extension ?? "yamd").replace(/^\./, "");
  const suffix = `.${extension}`;
  const stripLeadingH1 = options.stripLeadingH1 ?? true;
  const injectHeadingIds = options.injectHeadingIds ?? true;
  const renderer = options.renderer ?? registerDefaultTags(createRenderer());
  const onRenderErrors = options.onRenderErrors ?? defaultOnRenderErrors;

  return {
    name: "yamd-loader",
    load: async (context: LoaderContext): Promise<void> => {
      const baseDir = resolveBaseDir(options.base, context.config.root);
      const rootPath = fileURLToPath(context.config.root);
      const fileToId = new Map<string, string>();

      const syncFile = async (relativePath: string): Promise<void> => {
        const absolutePath = path.resolve(baseDir, relativePath);
        const source = await fs.readFile(absolutePath, "utf8");
        const ast = parse(source);
        const leading = findLeadingH1(ast);
        const defaultTitle = matchObject(leading, {
          h1: (h) => h.title,
          none: () => humanizeSlug(relativePath, extension),
        });

        const nodesToRender =
          stripLeadingH1 && leading.type === "h1"
            ? ast.slice(leading.nodeIndex + 1)
            : ast;

        const treeResult = renderer.renderTree(nodesToRender);
        if (treeResult.errors.length > 0) {
          onRenderErrors(treeResult.errors, absolutePath);
        }

        const {
          nodes: annotatedNodes,
          html,
          headings,
        } = extractAndAnnotateTreeHeadings(treeResult.nodes, injectHeadingIds);

        const id =
          options.generateId != null
            ? options.generateId(relativePath)
            : defaultGenerateId(relativePath, extension);

        const customData =
          options.getEntryData != null
            ? options.getEntryData({
                id,
                relativePath,
                filePath: absolutePath,
                source,
                ast,
                title: defaultTitle,
                headings,
              })
            : {};

        const rawData: Record<string, unknown> = {
          title: defaultTitle,
          ...customData,
        };

        const relativeToRoot = path
          .relative(rootPath, absolutePath)
          .split(path.sep)
          .join("/");

        const data = await context.parseData({
          id,
          data: rawData,
          filePath: relativeToRoot,
        });

        const digest = context.generateDigest(`${source}\0${JSON.stringify(rawData)}`);

        context.store.set({
          id,
          data,
          body: source,
          filePath: relativeToRoot,
          digest,
          rendered: {
            html,
            metadata: {
              headings,
              nodes: annotatedNodes,
            },
          },
        });
        fileToId.set(absolutePath, id);
      };

      const files: string[] = [];
      await collectFiles(baseDir, baseDir, suffix, files);

      context.store.clear();
      for (const relativePath of files) {
        await syncFile(relativePath);
      }

      if (context.watcher != null) {
        context.watcher.add(baseDir);

        const onFileChange = (changedPath: string): void => {
          const resolved = path.resolve(changedPath);
          const rel = path.relative(baseDir, resolved);
          if (rel.startsWith("..") || path.isAbsolute(rel)) return;
          if (!resolved.endsWith(suffix)) return;
          const baseName = path.basename(resolved);
          if (baseName.startsWith("_") || baseName.startsWith(".")) return;

          const posixRel = rel.split(path.sep).join("/");
          void syncFile(posixRel).catch((err: unknown) => {
            context.logger.error(
              `Failed to reload ${posixRel}: ${err instanceof Error ? err.message : String(err)}`
            );
          });
        };

        const onFileUnlink = (removedPath: string): void => {
          const resolved = path.resolve(removedPath);
          const existingId = fileToId.get(resolved);
          if (existingId != null) {
            context.store.delete(existingId);
            fileToId.delete(resolved);
          }
        };

        context.watcher.on("change", onFileChange);
        context.watcher.on("add", onFileChange);
        context.watcher.on("unlink", onFileUnlink);
      }
    },
  };
}
