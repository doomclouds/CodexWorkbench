import assert from "node:assert/strict";

export function readWorkbookCellScroll(editor) {
  return editor.evaluate((field) => {
    const outer = field.closest(".fortune-sheet-container");
    const worksheet = outer.querySelector(".luckysheet-scrollbar-y");
    return {
      inner: field.scrollTop,
      max: field.scrollHeight - field.clientHeight,
      gutter: field.offsetWidth - field.clientWidth,
      worksheet: worksheet.scrollTop,
      focused: field.ownerDocument.activeElement === field,
    };
  });
}

async function cellBounds(editor) {
  const bounds = await editor.boundingBox();
  assert.ok(bounds, "The inline worksheet cell editor is visible.");
  return bounds;
}

export async function wheelWorkbookCell(page, editor, delta, outside = false) {
  const { x, y, width, height } = await cellBounds(editor);
  await page.mouse.move(outside ? x + width + 40 : x + width / 3, y + height / 2);
  await page.mouse.wheel(0, delta);
  await editor.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
}

export async function dragWorkbookCellScrollbar(page, editor) {
  const { gutter } = await readWorkbookCellScroll(editor);
  assert.ok(gutter > 0, "The browser displays a real scrollbar gutter for the cell.");
  const { x, y, width, height } = await cellBounds(editor);
  const track = x + width - gutter / 2;
  await page.mouse.move(track, y + height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(track, y + height - 4, { steps: 12 });
  } finally {
    await page.mouse.up();
  }
}
