import {
  clickLedgerCell,
  copyWorkbookNoteForAgent,
  copyWorkbookSelection,
  dragLedgerCells,
  expect,
  ledgerSheetPresentation,
  ledgerSheets,
  observe,
  openWorkbookContextMenu,
  screenshot,
  test,
} from "../support/studio.mjs";

const title = "项目收支明细";
const request = "把验收尾款改成 2,500 元，并核对期末余额。";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function selectedAddress(page) {
  return page.getByRole("textbox", { name: "名称框", exact: true });
}

test("[WB-WORKBOOK-25] 选区备注帮助 Agent 修改验收尾款并核对期末余额", async ({
  page,
  studio,
}, info) => {
  const fixture = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const { workbookId, revision, sheets } = fixture;
  const [{ sheetId }] = sheets;
  await page.setViewportSize({ width: 1586, height: 992 });
  await page.goto(studio.url);
  await button(page, "打开表格工作簿：" + title).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();

  await test.step("从 D8 拖选到 E9，右键保存用户建议", async () => {
    await dragLedgerCells(page, { row: 8, column: 4 }, { row: 9, column: 5 });
    await expect(selectedAddress(page)).toHaveValue("D8:E9");
    const menu = await openWorkbookContextMenu(page, "cell");
    const addNote = menu.getByText("添加备注", { exact: true });
    await expect(addNote).toBeVisible();
    await addNote.click();
    const create = page.getByRole("dialog", { name: "添加备注" });
    await expect(create.getByText("D8:E9", { exact: false })).toBeVisible();
    await create.getByRole("textbox", { name: "备注内容" }).fill(request);
    await screenshot(page, info, "workbook-note-create");
    await button(create, "保存备注").click();
    await expect(page.getByRole("dialog", { name: "查看备注" })).toContainText(request);
  });

  const attachment = await test.step("刷新后从备注列表找到原选区并复制给 Agent", async () => {
    await page.reload();
    await button(page, "备注列表").click();
    const notes = page.getByRole("dialog", { name: "备注列表" });
    const savedNote = notes.getByRole("button", { name: request });
    await expect(savedNote).toContainText("D8:E9");
    await screenshot(page, info, "workbook-note-list");
    await savedNote.click();
    const detail = page.getByRole("dialog", { name: "查看备注" });
    await expect(detail).toContainText(request);
    await expect(detail).toContainText("D8:E9");
    await screenshot(page, info, "workbook-note-saved");
    const clipboard = await copyWorkbookNoteForAgent(page, studio, button(detail, "复制给 Agent"));
    const payload = JSON.parse(clipboard.split("\n").find((line) => line.startsWith("{")));
    expect(payload).toMatchObject({
      workbookId,
      sheetId,
      revision,
      addresses: ["D8:E9"],
      text: request,
      noteId: expect.any(String),
      read: { action: "note", workbookId, noteId: payload.noteId },
    });
    await button(detail, "定位到选区").click();
    await expect(selectedAddress(page)).toHaveValue("D8:E9");
    return { noteId: payload.noteId, clipboard };
  });

  await test.step("Agent 读取备注和原值，按用户要求在当前保存版修改尾款", async () => {
    const { note } = await studio.readWorkbookNote(workbookId, attachment.noteId);
    expect(note).toEqual({
      workbookId,
      sheetId,
      revision,
      noteId: attachment.noteId,
      ranges: ["D8:E9"],
      text: request,
    });
    const address = note.ranges[0];
    const old = await studio.readWorkbookContext(workbookId, note.sheetId, address, note.revision);
    expect(old.sheets[0]).toMatchObject({ sheetId, address });
    expect(old.sheets[0].csv.trim()).toBe("2000,10400\r\n13500,10400");
    const target = await studio.readWorkbookRange(workbookId, sheetId, { address: "D8" });
    expect(target.revision).toBe(note.revision);
    expect(target.rows[0].values).toEqual([2000]);
    const { workbook } = await studio.updateWorkbookCell(workbookId, sheetId, target.revision, {
      rowId: target.rows[0].rowId,
      columnId: target.columns[0].columnId,
      value: 2500,
    });
    const updated = await studio.readWorkbookContext(
      workbookId,
      sheetId,
      address,
      workbook.revision,
    );
    expect(updated.sheets[0].csv.trim()).toBe("2500,10900\r\n14000,10900");
    await observe(info, "workbook-note-agent-roundtrip", {
      attachment: attachment.clipboard,
      note,
      old,
      updated,
    });
  });

  await test.step("重开工作簿，在原位置核对尾款和期末余额", async () => {
    await page.reload();
    await clickLedgerCell(page, 8, 4);
    await expect(selectedAddress(page)).toHaveValue("D8");
    await expect(page.getByRole("textbox", { name: /^(公式栏|当前单元格输入)$/u })).toHaveText(
      "2500",
    );
    await clickLedgerCell(page, 9, 5);
    await expect(selectedAddress(page)).toHaveValue("E9");
    const displayed = await copyWorkbookSelection(page, studio);
    expect(displayed.replace(/[^\d.]/gu, "")).toMatch(/^10900(?:\.00)?$/u);
    await screenshot(page, info, "workbook-note-after-agent-edit");
  });

  await test.step("定位旧备注会打开原保存版，返回最新版保留 Agent 的修改", async () => {
    await button(page, "备注列表").click();
    const notes = page.getByRole("dialog", { name: "备注列表" });
    await notes.getByRole("button", { name: request }).click();
    const detail = page.getByRole("dialog", { name: "查看备注" });
    await button(detail, "定位到选区").click();
    await expect(page.getByText("正在预览历史版 r" + revision, { exact: true })).toBeVisible();
    await expect(selectedAddress(page)).toHaveValue("D8:E9");
    const old = await copyWorkbookSelection(page, studio);
    expect(old).toMatch(/^\S*2[,.]?000(?:\.00)?\s/u);
    await screenshot(page, info, "workbook-note-historical-location");

    await button(page, "返回最新版").click();
    await clickLedgerCell(page, 8, 4);
    await expect(selectedAddress(page)).toHaveValue("D8");
    await expect(page.getByRole("textbox", { name: /^(公式栏|当前单元格输入)$/u })).toHaveText(
      "2500",
    );
  });
});
