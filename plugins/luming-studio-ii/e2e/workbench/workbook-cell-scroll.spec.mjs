import {
  dragWorkbookCellScrollbar,
  expect,
  ledgerSheetPresentation,
  ledgerSheets,
  observe,
  openWorkbookFirstColumnEditor,
  readWorkbookCellScroll,
  screenshot,
  test,
  wheelWorkbookCell,
} from "../support/studio.mjs";

test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

async function openNotesWorkbook(page, studio, notes) {
  const title = "多行工作簿备注";
  const sheets = ledgerSheets();
  const nativeSheets = ledgerSheetPresentation();
  sheets[0].rows[0].values[0] = notes;
  nativeSheets[0].config.rowlen = { 1: 140 };
  const workbook = await studio.seedWorkbook({ title, sheets, nativeSheets });
  await page.goto(studio.url);
  await page.getByRole("button", { name: "打开表格工作簿：" + title, exact: true }).click();
  await page.getByRole("textbox", { name: "名称框", exact: true }).waitFor();
  return workbook;
}

test("[WB-WORKBOOK-22] 编辑长单元格时滚轮归格内，离开后工作表恢复滚动", async ({
  page,
  studio,
}, testInfo) => {
  const notes = Array.from(
    { length: 48 },
    (_, index) => "第 " + (index + 1) + " 行 · 多语言备注 English cell note",
  ).join("\n");
  const workbook = await openNotesWorkbook(page, studio, notes);
  const workbookId = workbook.workbookId;
  const sheetId = workbook.sheets[0].sheetId;
  const cell = { address: "A2" };
  const original = await studio.readWorkbookRange(workbookId, sheetId, cell);
  expect(original.rows[0]?.values[0]).toBe(notes);
  const editor = await openWorkbookFirstColumnEditor(page, 2);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText(notes, { useInnerText: true });
  const draft = "待提交 · Draft\n" + notes;
  const before = await readWorkbookCellScroll(editor);
  expect(before.inner).toBe(0);
  expect(before.max).toBeGreaterThan(700);
  expect(before.gutter).toBeGreaterThan(0);

  await test.step("在格内滚动和触底触顶都不带动工作表", async () => {
    await wheelWorkbookCell(page, editor, 110);
    const moved = await readWorkbookCellScroll(editor);
    await observe(testInfo, "inline-cell-wheel", { before, moved });
    await screenshot(page, testInfo, "inline-cell-wheel");
    expect(moved.inner).toBeGreaterThan(before.inner);
    expect(moved.worksheet).toBe(before.worksheet);
    await wheelWorkbookCell(page, editor, 6000);
    await expect.poll(async () => (await readWorkbookCellScroll(editor)).inner).toBe(before.max);
    const bottom = await readWorkbookCellScroll(editor);
    expect(bottom.inner).toBe(bottom.max);
    expect(bottom.worksheet).toBe(before.worksheet);
    await wheelWorkbookCell(page, editor, 120);
    const pastBottom = await readWorkbookCellScroll(editor);
    expect(pastBottom).toEqual(bottom);
    await wheelWorkbookCell(page, editor, -6000);
    await wheelWorkbookCell(page, editor, -120);
    await expect.poll(async () => (await readWorkbookCellScroll(editor)).inner).toBe(0);
    const top = await readWorkbookCellScroll(editor);
    expect(top.worksheet).toBe(before.worksheet);
    await wheelWorkbookCell(page, editor, -120);
    const pastTop = await readWorkbookCellScroll(editor);
    expect(pastTop).toEqual(top);
    await observe(testInfo, "inline-cell-wheel-boundaries", { bottom, pastBottom, top, pastTop });
  });

  await test.step("拖动真实滚动条，鼠标离开格子后滚动工作表", async () => {
    const middle = Math.floor(before.max / 2);
    await wheelWorkbookCell(page, editor, middle);
    await expect.poll(async () => (await readWorkbookCellScroll(editor)).inner).toBe(middle);
    await dragWorkbookCellScrollbar(page, editor);
    const dragged = await readWorkbookCellScroll(editor);
    expect(dragged.inner).toBeGreaterThan(dragged.max / 2);
    expect(dragged.worksheet).toBe(before.worksheet);
    expect(dragged.focused).toBe(true);
    await screenshot(page, testInfo, "inline-cell-thumb-drag");
    await editor.fill(draft);
    await expect(editor).toHaveText(draft, { useInnerText: true });
    const drafted = await readWorkbookCellScroll(editor);
    await wheelWorkbookCell(page, editor, 130, true);
    const sheetMoved = await readWorkbookCellScroll(editor);
    expect(sheetMoved.worksheet).toBeGreaterThan(drafted.worksheet);
    expect(sheetMoved.inner).toBe(drafted.inner);
    expect(sheetMoved.focused).toBe(true);
    await expect(editor).toHaveText(draft, { useInnerText: true });
    await observe(testInfo, "inline-cell-drag-and-sheet-wheel", { dragged, sheetMoved });
  });

  await test.step("保存多行草稿，读回并重新打开工作簿", async () => {
    await editor.press("Enter");
    await expect
      .poll(async () => {
        const result = await studio.readWorkbookRange(workbookId, sheetId, cell);
        return result.rows[0]?.values[0];
      })
      .toBe(draft);
    await expect(page.getByRole("status")).toContainText("已保存");
    await page.reload();
    const reopened = await openWorkbookFirstColumnEditor(page, 2);
    await expect(reopened).toHaveText(draft, { useInnerText: true });
    await screenshot(page, testInfo, "inline-cell-draft-reopened");
    await reopened.press("Escape");
  });

  await test.step("MCP 更新文字后打开同一单元格", async () => {
    const next = "外部写入 · MCP\n第二行 😊";
    const saved = await studio.readWorkbookRange(workbookId, sheetId, cell);
    await studio.updateWorkbookCell(workbookId, sheetId, saved.revision, {
      rowId: saved.rows[0].rowId,
      columnId: saved.columns[0].columnId,
      value: next,
    });
    await page.reload();
    const updated = await openWorkbookFirstColumnEditor(page, 2);
    await expect(updated).toHaveText(next, { useInnerText: true });
  });
});
