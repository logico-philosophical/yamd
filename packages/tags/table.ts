import {
  renderElement,
  type ElementRenderNode,
  type ElementRenderResult,
  type EvaluatedSlot,
  type RenderNode,
} from "@yamd/renderer";

export type TableAlign = "left" | "center" | "right";

export type TableRowAttrs = {
  readonly th: boolean;
  readonly align: TableAlign | null;
};

export type TableCellAttrs = {
  readonly th: boolean;
  readonly align: TableAlign | null;
  readonly colspan: number | null;
  readonly rowspan: number | null;
};

export function renderHtmlTable(input: {
  readonly rowNodes: readonly (readonly (readonly RenderNode[])[])[];
  readonly rowAttrs: readonly TableRowAttrs[];
  readonly cellAttrs: readonly (readonly TableCellAttrs[])[];
  readonly caption: EvaluatedSlot<0> | null;
}): ElementRenderResult {
  const { rowNodes, rowAttrs, cellAttrs, caption } = input;
  const tableChildren: ElementRenderNode[] = [];

  if (caption != null) {
    tableChildren.push({
      type: "element",
      tag: "caption",
      children: caption.body.nodes,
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
          : { type: "element", tag: cellTag, children: row[c] },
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
          : { type: "element", tag: padTag, children: [] },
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
}
