import {
  expect,
  holdWorkbookWriteReply,
  ledgerSheets,
  observe,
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
    await expect(page.getByText("r0", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("status").filter({ has: button(page, "返回最新版") }),
    ).toContainText("历史版 · 只读");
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
    await expect(share.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(share.getByText("正在导出历史版本", { exact: true })).toBeVisible();
    await expect(share).not.toContainText("r0");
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

async function openOriginalVersion(page) {
  await button(page, "版本历史").click();
  const panel = page.getByRole("dialog", { name: "版本历史面板", exact: true });
  await button(panel, "展开版本 0").click();
  await button(panel, "预览版本").click();
  await page.mouse.move(1, 1);
}

async function measureHistory(page, testInfo, scene) {
  const latest = button(page, "返回最新版");
  const status = page.getByRole("status").filter({ has: latest });
  await expect(status).toBeVisible();
  await expect(latest).toBeInViewport({ ratio: 1 });
  const [main, banner, action] = await Promise.all([
    page.getByRole("main").first().boundingBox(),
    status.boundingBox(),
    latest.boundingBox(),
  ]);
  await screenshot(page, testInfo, scene);
  const dimensions = {
    topbar: banner.y - main.y,
    banner: banner.height,
    button: action.height,
  };
  await observe(testInfo, scene, dimensions);
  return dimensions;
}

test("[WB-WORKBOOK-28] 表格历史预览与 HTML 页的提示条及按钮高度一致", async ({
  page,
  studio,
}, testInfo) => {
  const wbTitle = "历史预览对照台账";
  const htmlTitle = "历史预览对照页面";
  const workbook = await studio.seedWorkbook({ title: wbTitle, sheets: ledgerSheets() });
  const sheet = workbook.sheets[0];
  const initial = await studio.readWorkbookRange(workbook.workbookId, sheet.sheetId, {
    rowOffset: 0,
    rowLimit: 1,
  });
  await studio.updateWorkbookCell(workbook.workbookId, sheet.sheetId, initial.revision, {
    rowId: initial.rows[0].rowId,
    columnId: initial.columns[0].columnId,
    value: "最新台账",
  });
  const html = await studio.seedHtmlPage({ title: htmlTitle, source: "<h1>初版页面</h1>" });
  await studio.saveHtmlPage(html, "<h1>新版页面</h1>");

  const comparisons = [];
  for (const sample of [
    { name: "desktop", colorScheme: "dark", width: 1366, height: 820 },
    { name: "narrow", colorScheme: "light", width: 390, height: 650 },
  ]) {
    await test.step("核对 " + sample.name + " 历史预览", async () => {
      await page.setViewportSize({ width: sample.width, height: sample.height });
      await page.emulateMedia({ colorScheme: sample.colorScheme });
      await page.goto(studio.url);
      await button(page, "打开 HTML 页面：" + htmlTitle).click();
      await openOriginalVersion(page);
      await button(page, "关闭版本历史").click();
      const htmlSize = await measureHistory(page, testInfo, "html-" + sample.name);
      await button(page, "返回最新版").click();
      await expect(button(page, "版本历史")).toHaveAccessibleDescription("当前版本 r1");
      await button(page, "返回工作台").click();
      await button(page, "打开表格工作簿：" + wbTitle).click();
      await openOriginalVersion(page);
      const workbookSize = await measureHistory(page, testInfo, "workbook-" + sample.name);
      await button(page, "返回最新版").click();
      await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
      comparisons.push({ name: sample.name, htmlSize, workbookSize });
    });
  }
  for (const { name, htmlSize, workbookSize } of comparisons) {
    if (name === "desktop") {
      expect(htmlSize.topbar, name).toBe(48);
    } else {
      expect(htmlSize.topbar, name).toBeGreaterThanOrEqual(80);
      expect(htmlSize.topbar, name).toBeLessThanOrEqual(96);
    }
    expect(workbookSize, name).toEqual({ ...htmlSize, topbar: 48 });
  }
});
