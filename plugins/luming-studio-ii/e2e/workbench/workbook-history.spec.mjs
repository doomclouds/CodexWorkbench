import {
  expect,
  holdWorkbookWriteReply,
  ledgerSheets,
  openOfflineHtml,
  readWorkbookDownload,
  screenshot,
  test,
} from "../support/studio.mjs";

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

async function selectCell(page, address) {
  const input = page.getByRole("textbox", { name: "名称框", exact: true });
  await input.click();
  await input.fill(address);
  await input.press("Enter");
  await expect(input).toHaveValue(address);
}

async function download(page, name) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).click()]);
  return file;
}

test("[WB-WORKBOOK-24] 打开历史工作簿，以只读方式查看并导出当前版本", async ({
  page,
  studio,
}, testInfo) => {
  const title = "历史验收台账";
  const workbook = await studio.seedWorkbook({ title, sheets: ledgerSheets() });
  const sheetId = workbook.sheets[0].sheetId;
  const formula = page.getByRole("textbox", { name: "当前单元格输入", exact: true });
  await page.goto(studio.url);
  await button(page, "打开表格工作簿：" + title).click();
  await selectCell(page, "D8");
  await test.step("工作簿保存完成前不能切换历史版本", async () => {
    const pending = await holdWorkbookWriteReply(page, studio, "UpdateWorkbook");
    try {
      await formula.fill("2750");
      await formula.press("Enter");
      await pending.committed;
      await button(page, "版本历史").click();
      const panel = page.getByRole("dialog", { name: "版本历史面板", exact: true });
      await expect(panel.getByRole("button", { name: "查看最新版本", exact: true })).toBeDisabled();
      await expect(panel.getByText("请完成编辑并等待保存后，再预览历史版本。")).toBeVisible();
      await page.keyboard.press("Escape");
    } finally {
      await pending.release();
    }
  });
  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
  const persisted = () =>
    studio.readWorkbookRange(workbook.workbookId, sheetId, { rowOffset: 6, rowLimit: 1 });
  await expect.poll(async () => (await persisted()).rows[0]?.values[3]).toBe(2750);

  await test.step("打开历史清单并浏览文件初版", async () => {
    await button(page, "版本历史").click();
    const panel = page.getByRole("dialog", { name: "版本历史面板", exact: true });
    await expect(panel.getByText("当前版本", { exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "展开版本 1" })).toBeVisible();
    await panel.getByRole("button", { name: "展开版本 0" }).click();
    await screenshot(page, testInfo, "workbook-history-versions");
    await panel.getByRole("button", { name: "预览版本", exact: true }).click();
    await expect(page.getByText("正在预览历史版 r0")).toBeVisible();
    await selectCell(page, "D8");
    await expect(button(page, "新建工作表")).toBeDisabled();
    await expect(page.getByRole("textbox", { name: "作品名称", exact: true })).not.toBeEditable();
    await expect(formula).toHaveText("2000");
    await page.keyboard.press("Delete");
    await expect(formula).toHaveText("2000");
  });

  await test.step("当前预览版的 Excel 和离线 HTML 都保留初版金额", async () => {
    await button(page, "分享").click();
    const share = page.getByRole("dialog", { name: "分享与导出", exact: true });
    await expect(share.getByRole("heading", { name: title + " · r0" })).toBeVisible();
    await screenshot(page, testInfo, "workbook-history-share");
    const excel = await download(page, "下载工作簿");
    const sheets = await readWorkbookDownload(page, excel, testInfo, title + ".xlsx");
    expect(sheets.map(({ name }) => name)).toEqual(workbook.sheets.map(({ name }) => name));
    expect(sheets[0].cells).toMatchObject({ D8: 2000, E8: 10400 });

    const html = await download(page, "下载离线 HTML");
    const offline = await openOfflineHtml(page, html, testInfo, title + ".html");
    try {
      await expect(offline.offline.getByRole("cell", { name: /2,000\.00|^2000$/u })).toBeVisible();
      await expect(offline.offline.getByText(/2,750\.00|^2750$/u)).toHaveCount(0);
      await screenshot(offline.offline, testInfo, "workbook-history-offline");
    } finally {
      await offline.close();
    }
    await page.keyboard.press("Escape");
  });

  await test.step("返回最新版本并继续编辑", async () => {
    await button(page, "返回最新版").click();
    await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
    await expect(button(page, "新建工作表")).toBeEnabled();
    await selectCell(page, "D8");
    await expect(formula).toHaveText("2750");
    expect((await persisted()).rows[0]?.values[3]).toBe(2750);
  });

  await test.step("通过历史列表查看 Agent 刚保存的版本", async () => {
    const before = await persisted();
    await studio.updateWorkbookCell(workbook.workbookId, sheetId, before.revision, {
      rowId: before.rows[0].rowId,
      columnId: before.columns[3].columnId,
      value: 3250,
    });
    await expect(formula).toHaveText("2750");
    await page.emulateMedia({ colorScheme: "light" });
    await button(page, "版本历史").click();
    const panel = page.getByRole("dialog", { name: "版本历史面板", exact: true });
    await expect(panel.getByRole("button", { name: "展开版本 2" })).toBeVisible();
    await screenshot(page, testInfo, "workbook-history-newer");
    await panel.getByRole("button", { name: "查看最新版本", exact: true }).click();
    await selectCell(page, "D8");
    await expect(formula).toHaveText("3250");
    await expect(button(page, "新建工作表")).toBeEnabled();
  });
});
