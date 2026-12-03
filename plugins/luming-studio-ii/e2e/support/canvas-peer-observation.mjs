export function readPeerCursors(page) {
  const selector = ".room-presence-cursor";

  return page.locator(selector).evaluateAll((nodes) =>
    nodes.map((marker) => {
      const { x, y } = marker.getBoundingClientRect();
      return { x, y, name: marker.querySelector("span")?.textContent?.trim() ?? "" };
    }),
  );
}

const previewKinds = new Set(["shape", "sticker", "table", "document", "text", "todo"]);

export function readPlacementPreview(page, kind = "shape") {
  if (!previewKinds.has(kind)) {
    throw new Error("Unknown placement preview kind.");
  }

  const preview = "[data-canvas-draft].studio-ui-canvas-object--" + kind;

  return page.locator(preview).evaluateAll((nodes) => {
    const preview = nodes[0];
    if (!preview) {
      return null;
    }

    const { x, y, width, height } = preview.getBoundingClientRect();
    const icon = preview.querySelector("svg");
    const table = preview.querySelector("table");
    const iconWidth = icon?.getBoundingClientRect().width ?? 0;
    const rows = table ? Array.from(table.rows, (row) => row.cells.length) : [];
    const cell = table?.rows[0]?.cells[0];
    const cellStyle = cell && getComputedStyle(cell);
    const document = preview.querySelector(".studio-document-placement-preview");
    const textLine = preview.querySelector(".studio-ui-canvas-text-placement");
    const progress = preview.querySelector(".studio-object-todo__placement-count");

    return {
      x,
      y,
      width,
      height,
      sticker: icon?.getAttribute("data-sticker-icon-id"),
      iconWidth,
      rows,
      gridLines: cellStyle && [cellStyle.borderInlineEndStyle, cellStyle.borderBlockEndStyle],
      documentBorder: document && getComputedStyle(document).borderBlockStartStyle,
      textLineWidth: textLine?.getBoundingClientRect().width ?? 0,
      progress: progress?.textContent.trim(),
      progressWidth: progress?.getBoundingClientRect().width ?? 0,
      text: preview.textContent.trim(),
    };
  });
}
