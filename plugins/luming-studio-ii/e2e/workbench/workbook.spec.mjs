import {
  captureChartPickerInterior,
  chooseWorkbookDropdownValue,
  clickLedgerCell,
  clickWorkbookOptionTrailingEdge,
  copyWorkbookSelection,
  dragLedgerCells,
  dragWorkbookChart,
  expect,
  filterWorkbookColumn,
  findWorkbookCell,
  frozenWorkbookRule,
  ledgerSheet,
  ledgerSheetPresentation,
  ledgerSheets,
  observe,
  openWorkbookContextMenu,
  openWorkbookFirstColumnEditor,
  openWorkbookCellEditor,
  openWorkbookDropdown,
  openWorkbookDropdownByKey,
  pasteWorkbookMatrix,
  pressFormulaOnRefocus,
  protocolHandbook,
  readChartPickerOverlap,
  readWorkbookControlPaint,
  readWorkbookInlineEditor,
  readWorkbookChartLayout,
  readSelectedCellWidth,
  readWorkbookChartPaths,
  readWorkbookDownload,
  readWorkbookStatisticLayout,
  readWorkbookViewport,
  restWorkbookPointer,
  sampleWorkbookDropdownGlyph,
  sampleWorkbookToolbarGlyph,
  screenshot,
  test,
  wheelWorkbookGrid,
  workbookBorderControls,
  openWorkbookSizeMenu,
  workbookColorFilterControls,
  workbookCustomFormatControls,
  workbookFindControls,
  workbookValidationDialog,
  widenSelectedCellColumn,
} from "../support/studio.mjs";

const handbook = "通讯协议手册";
const revisedDescription = "返回设备当前运行状态";
const agentDescription = "指令已由联调确认";
const ledgerTitle = "项目收支明细";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function tab(page, name) {
  return page.getByRole("tab", { name, exact: true });
}

function workbookCard(page, title) {
  return button(page, "打开表格工作簿：" + title);
}

function formulaBar(page) {
  return page.getByRole("textbox", { name: /^(公式栏|当前单元格输入)$/u });
}

async function selectCells(page, address) {
  const nameBox = page.getByRole("textbox", { name: "名称框", exact: true });
  await nameBox.click();
  await nameBox.press("ControlOrMeta+a");
  await page.keyboard.insertText(address);
  await nameBox.press("Enter");
  await expect(nameBox).toHaveValue(address);
}

async function openWorkbook(page, studio, title) {
  await page.goto(studio.url);
  const card = workbookCard(page, title);
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

async function enterCell(page, address, value) {
  await selectCells(page, address);
  const formula = formulaBar(page);
  await formula.fill(value);
  await formula.press("Enter");
}

async function jumpToVisibleCell(page, address) {
  await selectCells(page, address);
  await expect(formulaBar(page)).toHaveText(address);
  await expect
    .poll(async () => {
      const { grid, selection, gridFocused } = await readWorkbookChartLayout(page);
      return (
        gridFocused &&
        selection?.width > 0 &&
        selection.height > 0 &&
        selection.x >= grid.left - 2 &&
        selection.y >= grid.top - 2 &&
        selection.x + selection.width <= grid.right + 2 &&
        selection.y + selection.height <= grid.bottom + 2
      );
    })
    .toBe(true);

  return readWorkbookChartLayout(page);
}

function addressSheet(name) {
  const columns = Array.from("ABCDEFGHIJKLMNOPQRST");
  return ledgerSheet(
    name,
    columns.map((column) => column + "1"),
    Array.from({ length: 80 }, (_, index) => columns.map((column) => column + (index + 2))),
  );
}

async function expectReplaceField(field) {
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(field).toHaveCSS("height", "36px");
  await expect(field).toHaveCSS("border-width", "1px");
  await expect(field).toHaveCSS("border-style", "solid");
  await expect(field).toHaveCSS("border-color", /^rgb\(\d+, \d+, \d+\)$/u);
  await expect(field).toHaveCSS("border-radius", "8px");
  await expect(field).toHaveCSS("background-image", "none");
  await expect(field).toHaveCSS("box-shadow", "none");
}

test("[WB-WORKBOOK-36] 查找选项接收键盘操作时保留单格与多格金额", async ({
  page,
  studio,
}, testInfo) => {
  const book = await studio.seedWorkbook({ title: ledgerTitle, sheets: ledgerSheets() });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const before = await read();
  await openWorkbook(page, studio, ledgerTitle);
  for (const address of ["D2", "C3:C7"]) {
    await selectCells(page, address);
    await button(page, "查找和替换").click();
    const search = page.getByText("查找内容：", { exact: true }).getByRole("textbox");
    await search.fill("8000");
    await search.press("Tab");
    const option = page.getByRole("checkbox").first();
    await expect(option).toBeFocused();
    await page.keyboard.press("Delete");
    await expect(option).toBeFocused();
    await page.keyboard.press("Space");
    await expect(option).toBeChecked();
    await page.keyboard.press("Enter");
    await screenshot(page, testInfo, address === "D2" ? "find-single" : "find-multiple");
    await page.getByText("关闭", { exact: true }).click();
    await expect(search).toBeHidden();
    await button(page, "返回工作台").click();
    await expect(workbookCard(page, ledgerTitle)).toBeVisible();
    expect(await read()).toEqual(before);
    await openWorkbook(page, studio, ledgerTitle);
  }
});

test("[WB-WORKBOOK-37] 打开工作簿后直接设置数据验证只影响 A1", async ({
  page,
  studio,
}, testInfo) => {
  const book = await studio.seedWorkbook({ title: ledgerTitle, sheets: ledgerSheets() });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const before = await read();
  await openWorkbook(page, studio, ledgerTitle);
  const dialog = workbookValidationDialog(page);
  const fields = dialog.getByRole("textbox");
  await button(page, "数据验证").click();
  await expect(fields.first()).toHaveValue("A1");
  await fields.nth(1).fill("摘要,项目");
  await screenshot(page, testInfo, "validation-initial-a1");
  await dialog.getByText(/确\s*定/u, { exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await read()).revision).not.toBe(before.revision);
  await page.reload();
  await button(page, "数据验证").click();
  await expect(fields.first()).toHaveValue("A1");
  await expect(fields.nth(1)).toHaveValue("摘要,项目");
  await dialog.getByText(/取\s*消/u, { exact: true }).click();
  await selectCells(page, "B1");
  await button(page, "数据验证").click();
  await expect(fields.first()).toHaveValue("B1");
  await expect(fields.nth(1)).toHaveValue("");
  expect((await read()).rows).toEqual(before.rows);
});

test("[WB-WORKBOOK-35] 明暗主题查找替换框边线完整，Tab 切换并替换后可保存重开", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["light", "dark"]) {
    const title = "复核记录 · " + theme;
    const book = await studio.seedWorkbook({
      title,
      sheets: [
        ledgerSheet(
          "验收",
          ["项目", "进度"],
          [
            ["外观", "初审"],
            ["交互", "待复核"],
          ],
        ),
      ],
    });
    await page.emulateMedia({ colorScheme: theme });
    await openWorkbook(page, studio, title);
    await selectCells(page, "A2");
    await button(page, "查找和替换").click();
    const search = page.getByText("查找内容：", { exact: true }).getByRole("textbox");
    const replacement = page.getByText("替换内容：", { exact: true }).getByRole("textbox");
    await expect(search).toBeFocused();
    await expect(replacement).toBeHidden();
    await page.getByText("替换", { exact: true }).click();
    await expectReplaceField(search);
    await expectReplaceField(replacement);
    await search.fill("待复核");
    await search.press("Tab");
    await expect(replacement).toBeFocused();
    await replacement.fill("已复核");
    await expectReplaceField(replacement);
    await screenshot(page, testInfo, "replace-input-" + theme);
    await replacement.press("Shift+Tab");
    await expect(search).toBeFocused();
    await expectReplaceField(search);
    await screenshot(page, testInfo, "find-input-" + theme);
    await page.getByText("查找下一个", { exact: true }).click();
    await expect(formulaBar(page)).toHaveText("待复核");
    await page.getByText("替换", { exact: true }).last().click();
    await page.getByText("关闭", { exact: true }).click();
    await expect(search).toBeHidden();
    await expect
      .poll(async () => {
        const range = await studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId, {
          rowLimit: 2,
        });

        return range.rows.map(({ values }) => values[1]);
      })
      .toEqual(["初审", "已复核"]);
    await page.reload();
    await selectCells(page, "B3");
    await expect(formulaBar(page)).toHaveText("已复核");
    await screenshot(page, testInfo, "replacement-reopened-" + theme);
  }
});

test("[WB-WORKBOOK-32] 短区间与长区间的合计分别更新，复制结果与保存后重开一致", async ({
  page,
  studio,
}, info) => {
  const title = "分段与全期合计";
  const rows = Array.from({ length: 234 }, (_, index) => [
    (index % 17) + 1,
    { formula: index === 0 ? "=SUM(A13:A35)" : "=SUM(A2:A235)" },
  ]);
  const book = await studio.seedWorkbook({
    title,
    sheets: [ledgerSheet("收入", ["金额", "合计"], rows)],
  });
  await openWorkbook(page, studio, title);
  await enterCell(page, "A2", "100");

  await expect
    .poll(async () => {
      const range = await studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId, {
        rowLimit: 3,
      });

      return range.rows.map(({ values }) => values[1]);
    })
    .toEqual([240, 2179, 2179]);

  async function verifyTotals(name) {
    await selectCells(page, "B2:B4");
    const copied = await copyWorkbookSelection(page, studio);
    expect(copied.trim().split(/\r?\n/u)).toEqual(["240", "2179", "2179"]);
    await expect(page.getByText("求和: 4598.00", { exact: true })).toBeVisible();
    await expect(page.getByText("平均值: 1532.67", { exact: true })).toBeVisible();
    await screenshot(page, info, name);
  }

  await verifyTotals("updated-totals");
  await page.reload();
  await verifyTotals("reopened-totals");
});

test("[WB-WORKBOOK-33] 选区按原始金额、比例和公式结果计算，跳过隐藏行列，数字文本只计数", async ({
  page,
  studio,
}, info) => {
  const title = "可见单元格统计";
  const amounts = ledgerSheet(
    "明细",
    ["金额", "比例", "隐藏", "编号", "结果"],
    [
      [1200, 0.25, 60000, "0012", { formula: "=A2*B2" }],
      [9999, 0.5, 60000, "隐藏行", 9000],
      [-10, 0.75, 60000, "520", 20],
    ],
  );
  const formats = [1, 3].flatMap((r) => [
    { r, c: 0, v: { ct: { t: "n", fa: "¥#,##0.00" } } },
    { r, c: 1, v: { ct: { t: "n", fa: "0%" } } },
  ]);
  const book = await studio.seedWorkbook({
    title,
    sheets: [amounts],
    nativeSheets: [
      {
        celldata: formats,
        config: { rowhidden: { 2: 0 }, colhidden: { 2: 0 } },
      },
    ],
  });
  await openWorkbook(page, studio, title);

  async function verifySelection(name, updated = false) {
    await selectCells(page, "A2:E4");
    for (const stat of [
      "计数: 8",
      updated ? "求和: 1516.00" : "求和: 1511.00",
      updated ? "平均值: 252.67" : "平均值: 251.83",
      "最小值: -10.00",
      updated ? "最大值: 1204.00" : "最大值: 1200.00",
    ]) {
      await expect(page.getByText(stat, { exact: true })).toBeVisible();
    }
    await screenshot(page, info, name);
  }

  await verifySelection("visible-values");
  await selectCells(page, "D2:D4");
  await expect(page.getByText("计数: 2", { exact: true })).toBeVisible();
  await expect(page.getByText(/^求和:/u)).toHaveCount(0);
  const firstAmount = async () => {
    const current = await studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId, {
      rowLimit: 1,
    });

    return current.rows[0].values[0];
  };
  await enterCell(page, "A2", "1204");
  await expect.poll(firstAmount).toBe(1204);
  await verifySelection("edited-visible-values", true);
  await button(page, "撤销").click();
  await expect.poll(firstAmount).toBe(1200);
  await verifySelection("undone-visible-values");
  await button(page, "重做").click();
  await expect.poll(firstAmount).toBe(1204);
  await page.reload();
  await verifySelection("reopened-visible-values", true);
  await page.setViewportSize({ width: 320, height: 760 });
  const summary = await readWorkbookStatisticLayout(page);
  expect(summary.count).toBe(5);
  expect(summary.left).toBeGreaterThanOrEqual(0);
  expect(summary.gap).toBeGreaterThanOrEqual(6);
  await page.mouse.move(summary.x, summary.y);
  await page.mouse.wheel(300, 0);
  await expect
    .poll(async () => (await readWorkbookStatisticLayout(page)).right)
    .toBeLessThanOrEqual(summary.viewport);
  await screenshot(page, info, "narrow-statistics");
});

test("[WB-WORKBOOK-34] 普通数字和多行正文刚输入就参与选区统计，清空、撤销和重开后保持一致", async ({
  page,
  studio,
}, info) => {
  const title = "即时选区合计";
  const book = await studio.seedWorkbook({
    title,
    sheets: [
      ledgerSheet(
        "明细",
        ["金额", "编号"],
        [
          [100, 1],
          [200, 2],
          [300, 3],
        ],
      ),
    ],
  });
  await openWorkbook(page, studio, title);

  async function expectSaved(values) {
    await expect
      .poll(async () => {
        const saved = await studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId, {
          rowLimit: 3,
        });

        return saved.rows.map((row) => row.values[0]);
      })
      .toEqual(values);
  }

  async function expectTotal(amount) {
    await selectCells(page, "A2:A4");
    await expect(page.getByText("计数: 3", { exact: true })).toBeVisible();
    await expect(page.getByText("求和: " + amount + ".00", { exact: true })).toBeVisible();
  }

  await enterCell(page, "A2", "1204");
  await expectSaved([1204, 200, 300]);
  await expectTotal(1704);
  const note = "12\n说明";
  await enterCell(page, "A4", note);
  await expectSaved([1204, 200, note]);
  await expectTotal(1404);
  await screenshot(page, info, "typed-and-multiline");
  await page.reload();
  await expectTotal(1404);
  await page.keyboard.press("Delete");
  await expectSaved([null, null, null]);
  await expect(page.getByText(/^求和:/u)).toHaveCount(0);
  await button(page, "撤销").click();
  await expectSaved([1204, 200, note]);
  await expect(page.getByText("求和: 1404.00", { exact: true })).toBeVisible();
  await screenshot(page, info, "restored-selection");
});

test("[WB-WORKBOOK-31] 冻结首行时名称框跳转只滚动越界的方向，选框始终可见", async ({
  page,
  studio,
}, info) => {
  const title = "冻行定位";
  await studio.seedWorkbook({ title, sheets: [addressSheet("定位")] });
  await openWorkbook(page, studio, title);
  await selectCells(page, "A2");
  await expect(formulaBar(page)).toHaveText("A2");
  await screenshot(page, info, "first-visible-row");
  const top = await readWorkbookChartLayout(page);
  expect(top.scrollY).toBe(0);
  await jumpToVisibleCell(page, "B2");
  const right = await jumpToVisibleCell(page, "P4");
  expect(right.scrollX).toBeGreaterThan(0);
  expect(right.scrollY).toBe(0);
  const lower = await jumpToVisibleCell(page, "P50");
  expect(lower.scrollX).toBe(right.scrollX);
  expect(lower.scrollY).toBeGreaterThan(0);
  await jumpToVisibleCell(page, "A2");
  await jumpToVisibleCell(page, "A50");
  await screenshot(page, info, "jump-below-frozen-row");
  await jumpToVisibleCell(page, "A81");
  await jumpToVisibleCell(page, "B2");
  await wheelWorkbookGrid(page, { x: 0, y: 200 });
  const restored = await jumpToVisibleCell(page, "A2");
  expect(restored.scrollY).toBe(0);
});

test("[WB-WORKBOOK-31] 缩放及隐藏行列下跨两轴定位，切换未冻结页后仍可见", async ({
  page,
  studio,
}, info) => {
  const title = "跨轴定位";
  await studio.seedWorkbook({
    title,
    sheets: [addressSheet("双向冻结"), addressSheet("自由滚动")],
    nativeSheets: [
      {
        frozen: { type: "rangeBoth", range: { row_focus: 0, column_focus: 0 } },
        config: {
          rowhidden: { 6: 0, 7: 0 },
          colhidden: { 4: 0 },
          rowlen: { 0: 42 },
          columnlen: { 0: 156 },
        },
      },
      {},
    ],
  });
  await openWorkbook(page, studio, title);
  await button(page, "放大").click();
  const target = await jumpToVisibleCell(page, "P50");
  expect(target.scrollY).toBeGreaterThan(0);
  expect(target.scrollX).toBeGreaterThan(0);
  await screenshot(page, info, "zoomed-frozen-jump");
  await jumpToVisibleCell(page, "B2");
  await tab(page, "自由滚动").click();
  await jumpToVisibleCell(page, "P50");
  await jumpToVisibleCell(page, "A2");
  await screenshot(page, info, "unfrozen-jump");
});

async function downloadFile(page, testInfo, title) {
  await button(page, "分享").click();
  const download = button(page, "下载工作簿");
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    download.click(),
  ]);

  return readWorkbookDownload(page, file, testInfo, title + ".xlsx");
}

async function expectLedgerValues(studio, workbook, expected) {
  const [detail, summary] = workbook.sheets;
  await expect
    .poll(async () => {
      const range = await studio.readWorkbookRange(workbook.workbookId, detail.sheetId, {
        rowOffset: 6,
        rowLimit: 2,
      });

      return range.rows.map(({ values }) => values.slice(2));
    })
    .toEqual([
      [null, expected.income, expected.balance],
      [3100, expected.total, expected.balance],
    ]);
  await expect
    .poll(async () => {
      const range = await studio.readWorkbookRange(workbook.workbookId, summary.sheetId, {
        rowLimit: 1,
      });

      return range.rows[0]?.values;
    })
    .toEqual(["本期", 3100, expected.total, expected.balance]);
}

async function newFolder(page, name) {
  await button(page, "管理文件夹：作品库").click();
  await page.getByRole("menuitem", { name: "新建子文件夹", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建文件夹", exact: true });
  await dialog.getByRole("textbox", { name: "文件夹名称", exact: true }).fill(name);
  await button(dialog, "创建").click();
  await expect(dialog).toBeHidden();
  await button(page, "打开文件夹：" + name).click();
}

test("[WB-WORKBOOK-01] 在文件夹中创建工作簿并从原处重新打开", async ({
  page,
  studio,
}, testInfo) => {
  const title = "设备联调数据";
  await page.goto(studio.url);
  await newFolder(page, "通讯协议");

  await test.step("在文件夹新建作品，输入标题", async () => {
    await button(page, "新建作品").click();
    await screenshot(page, testInfo, "new-workbook-menu");
    const item = page.getByRole("menuitem", { name: "表格工作簿", exact: true });
    await expect(item).toBeVisible();
    await item.click();
    const dialog = page.getByRole("dialog", { name: "新建表格工作簿", exact: true });
    await dialog.getByRole("textbox", { name: "作品名称", exact: true }).fill(title);
    await screenshot(page, testInfo, "new-workbook-in-folder");
    await button(dialog, "创建").click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  });

  await test.step("新增工作表，返回文件夹并刷新重开", async () => {
    await button(page, "新建工作表").click();
    const form = page.getByRole("dialog", { name: "新建工作表", exact: true });
    await form.getByRole("textbox", { name: "工作表名称", exact: true }).fill("联调事项");
    await button(form, "保存").click();
    await expect(tab(page, "联调事项")).toBeVisible();
    const back = button(page, "返回工作台");
    await expect(back).toHaveAttribute("data-icon-only", "true");
    await expect(page.getByText("Studio II", { exact: true })).toHaveCount(0);
    const actions = ["版本历史", "备注", "分享"];
    const bounds = await Promise.all(actions.map((label) => button(page, label).boundingBox()));
    for (const [index, box] of bounds.entries()) {
      expect(box).not.toBeNull();
      if (index > 0) {
        expect(box.x).toBeGreaterThanOrEqual(bounds[index - 1].x + bounds[index - 1].width);
      }
    }
    await screenshot(page, testInfo, "workbook-visible-back");
    await button(page, "分享").click();
    const share = page.getByRole("dialog", { name: "分享与导出", exact: true });
    await expect(button(share, "下载工作簿")).toBeVisible();
    await screenshot(page, testInfo, "workbook-header-share");
    await page.keyboard.press("Escape");
    await expect(share).toBeHidden();
    await back.press("Enter");
    const card = workbookCard(page, title);
    await expect(card).toHaveCount(1);
    await page.reload();
    await button(page, "展开文件夹：作品库").click();
    await button(page, "打开文件夹：通讯协议").click();
    await expect(card).toBeVisible();
    await card.click();
    await expect(tab(page, "联调事项")).toBeVisible();
    const url = page.url();
    await back.click();
    await button(page, "打开目录中的表格工作簿：" + title).click();
    await expect(page).toHaveURL(url);
    await expect(tab(page, "联调事项")).toBeVisible();
    await observe(testInfo, "workbook-stays-in-folder", { title, sheet: "联调事项" });
  });

  await test.step("窄窗仍显示返回入口，留在编辑器时保留未提交内容", async () => {
    await page.setViewportSize({ width: 400, height: 740 });
    const back = button(page, "返回工作台");
    await expect(back).toBeInViewport();
    await expect(button(page, "文本换行: 下拉菜单")).toBeInViewport({ ratio: 1 });
    await expect(button(page, "数据验证")).toBeInViewport({ ratio: 1 });
    await expect(button(page, "更多")).toHaveAttribute("aria-expanded", "false");
    expect((await readWorkbookViewport(page)).documentWidth).toBe(400);
    await selectCells(page, "A2");
    const editing = formulaBar(page);
    await editing.fill("未提交的草稿");
    await expect(page.getByRole("status").getByText("未保存", { exact: true })).toBeVisible();
    await back.click();
    const confirmation = page.getByRole("dialog", {
      name: "存在未保存的工作簿修改",
      exact: true,
    });
    await expect(confirmation).toBeVisible();
    await screenshot(page, testInfo, "workbook-leave-with-draft");
    await button(confirmation, "继续编辑").click();
    await expect(editing).toHaveText("未提交的草稿");
    await back.click();
    await button(confirmation, "离开并放弃未保存内容").click();
    await expect(workbookCard(page, title)).toBeVisible();
  });
});

async function checkFrozenHeader(page) {
  await page.setViewportSize({ width: 1366, height: 620 });
  await selectCells(page, "A1");
  const start = await frozenWorkbookRule(page);
  await selectCells(page, "A26");
  await expect(formulaBar(page)).toHaveText("25");
  const scrolled = await frozenWorkbookRule(page);
  expect(Math.abs(scrolled.y - start.y)).toBeLessThan(2);
  await selectCells(page, "A1");
  await expect(formulaBar(page)).toHaveText("字段号");
  await page.setViewportSize({ width: 1366, height: 820 });
}

async function editStatusDescription(page, testInfo) {
  await filterByOwner(page);
  await findWorkbookCell(page, "状态码");
  await expect(formulaBar(page)).toHaveText("状态码");
  await selectCells(page, "E8");
  const editing = formulaBar(page);
  await expect(editing).toHaveText("返回当前运行状态");
  await editing.fill(revisedDescription);
  await screenshot(page, testInfo, "editing-filtered-field");
  await editing.press("Enter");
  await selectCells(page, "E8");
  await expect(formulaBar(page)).toHaveText(revisedDescription);
}

async function filterByOwner(page) {
  await selectCells(page, "A1:E26");
  await filterWorkbookColumn(page, 3, ["主机端"]);
}

async function updateCommandExample(studio, workbook) {
  const { workbookId, sheets } = workbook;
  const [useCases, commands] = [sheets[1], sheets[3]];
  const range = await studio.readWorkbookRange(workbookId, useCases.sheetId, {
    rowOffset: 6,
    rowLimit: 1,
  });
  expect(range.rows).toHaveLength(1);
  expect(range.rows[0].values).toEqual(["07", "状态码", "uint8", "设备端", revisedDescription]);

  const before = await studio.readWorkbookRange(workbookId, commands.sheetId, { rowLimit: 5 });
  expect(before.rows).toHaveLength(5);
  const target = before.rows[4];
  const column = before.columns.find(({ name }) => name === "待确认项");
  await studio.updateWorkbookCell(workbookId, commands.sheetId, before.revision, {
    rowId: target.rowId,
    columnId: column.columnId,
    value: agentDescription,
  });
  const after = await studio.readWorkbookRange(workbookId, commands.sheetId, { rowLimit: 5 });
  expect(after.rows.slice(0, 4)).toEqual(before.rows.slice(0, 4));
  expect(after.rows[4].values).toEqual(["查询设备信息", "0005", "0x05", agentDescription]);
}

async function expectWorkbookExport(page, testInfo) {
  await button(page, "分享").click();
  const trigger = button(page, "下载工作簿");
  await expect(trigger).toBeEnabled();
  await screenshot(page, testInfo, "export-all-sheets");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    trigger.click(),
  ]);
  const file = await readWorkbookDownload(page, download, testInfo, handbook + ".xlsx");
  expect(file.map(({ name }) => name)).toEqual(protocolHandbook.map(({ name }) => name));
  expect(file.map(({ rowCount }) => rowCount)).toEqual([9, 26, 11, 6]);
  expect(file.map(({ formulas }) => formulas)).toEqual([0, 0, 0, 0]);
  expect(file.map(({ frozenRows }) => frozenRows)).toEqual([1, 1, 1, 1]);
  expect(file[1].cells).toMatchObject({
    A1: "字段号",
    A8: "07",
    E8: revisedDescription,
    A26: "25",
  });
  expect(file[2].cells.A11).toBe("10");
  expect(file[3].cells).toMatchObject({ B6: "0005", D6: agentDescription });
  await observe(testInfo, "exported-workbook", {
    sheets: file.map(({ name, rowCount }) => ({ name, rowsIncludingHeader: rowCount })),
    hasFilteredOutRows: true,
    revisedDescription,
    agentDescription,
  });
}

test("[WB-WORKBOOK-02] 协议手册可筛选定位，浏览器与 MCP 写入同一保存结果", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: handbook,
    sheets: protocolHandbook,
    projectName: "设备端",
  });
  const other = await studio.seedWorkbook({
    title: handbook,
    sheets: protocolHandbook,
    projectName: "另一项目",
  });
  await page.goto(studio.url);
  await button(page, "打开项目：设备端").click();
  const card = workbookCard(page, handbook);
  await expect(card).toBeVisible();
  await card.click();
  await expect(tab(page, "协议框架")).toBeVisible();

  await test.step("固定表头，筛选和搜索后仍按原协议字段号编辑", async () => {
    await tab(page, "用例字段").click();
    await checkFrozenHeader(page);
    await editStatusDescription(page, testInfo);
    await screenshot(page, testInfo, "filtered-workbook-saved");
  });

  await test.step("通过实际 MCP 读取并仅改第五种指令的指定单元格", async () => {
    await updateCommandExample(studio, workbook);
    const sameName = await studio.readWorkbookRange(other.workbookId, other.sheets[1].sheetId, {
      rowOffset: 6,
      rowLimit: 1,
    });
    expect(sameName.rows[0].values[4]).toBe("返回当前运行状态");
    const otherCommand = await studio.readWorkbookRange(other.workbookId, other.sheets[3].sheetId, {
      rowOffset: 4,
      rowLimit: 1,
    });
    expect(otherCommand.rows[0].values[3]).toBe("待联调");
    await button(page, "返回工作台").click();
    await workbookCard(page, handbook).click();
    await tab(page, "指令应用").click();
    await selectCells(page, "D6");
    await expect(formulaBar(page)).toHaveText(agentDescription);
    await tab(page, "用例字段").click();
    await selectCells(page, "E8");
    await expect(formulaBar(page)).toHaveText(revisedDescription);
  });

  await test.step("筛选仍在生效时导出整本文件并从下载的文件读回", async () => {
    await filterByOwner(page);
    await expectWorkbookExport(page, testInfo);
  });
});

test("[WB-WORKBOOK-03] 收支明细重算、撤销与重做保存到两张工作表", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1586, height: 992 });
  await openWorkbook(page, studio, ledgerTitle);
  const initial = { income: 2000, total: 13500, balance: 10400 };
  const amended = { income: 2500, total: 14000, balance: 10900 };

  await test.step("核对 E8 公式与实际七笔收支", async () => {
    await selectCells(page, "E8");
    await expect(formulaBar(page)).toHaveText("=E7+D8-C8");
    await expectLedgerValues(studio, workbook, initial);
    await screenshot(page, testInfo, "ledger-e8-formula");
  });

  await test.step("在 B8 的下拉中切换并恢复类别", async () => {
    await selectCells(page, "B8");
    await expect(formulaBar(page)).toHaveText("收入");
    await chooseWorkbookDropdownValue(page, "支出");
    const detail = workbook.sheets[0];
    async function readCategory() {
      const range = await studio.readWorkbookRange(workbook.workbookId, detail.sheetId, {
        rowOffset: 6,
        rowLimit: 1,
      });

      return range.rows[0]?.values[1];
    }

    await expect.poll(readCategory).toBe("支出");
    await expect(formulaBar(page)).toHaveText("支出");
    await chooseWorkbookDropdownValue(page, "收入");
    await expect.poll(readCategory).toBe("收入");
  });

  await test.step("修改 D8 后读回更新的余额、合计和跨表汇总", async () => {
    await enterCell(page, "D8", "2500");
    await expectLedgerValues(studio, workbook, amended);
    await screenshot(page, testInfo, "ledger-recalculated");
  });

  await test.step("撤销仍保存为原余额，重做后刷新保留公式", async () => {
    await button(page, "撤销").click();
    await expectLedgerValues(studio, workbook, initial);
    await button(page, "重做").click();
    await expectLedgerValues(studio, workbook, amended);
    await page.reload();
    await expect(tab(page, "收支明细")).toBeVisible();
    await selectCells(page, "E8");
    await expect(formulaBar(page)).toHaveText("=E7+D8-C8");
    await tab(page, "月度汇总").click();
    await selectCells(page, "D2");
    await expect(formulaBar(page)).toHaveText("='收支明细'!E9");
    await expectLedgerValues(studio, workbook, amended);
  });
});

test("[WB-WORKBOOK-04] 图表面板展示四种图表，保存重开和 Excel 下载保留可编辑图表", async ({
  page,
  studio,
}, testInfo) => {
  const chartName = "收支与余额走势";
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1586, height: 992 });
  await openWorkbook(page, studio, ledgerTitle);

  await test.step("在网格选区中添加折线图", async () => {
    await selectCells(page, "A1:E8");
    await button(page, "插入图表").click();
    for (const name of ["柱状图", "条形图", "折线图", "饼图"]) {
      await expect(button(page, name)).toBeVisible();
    }
    await screenshot(page, testInfo, "ledger-chart-picker");
    await button(page, "折线图").click();
    await expect(page.getByRole("img", { name: "折线图 · 数据图", exact: true })).toBeVisible();
    await button(page, "编辑图表").click();
    const chartEditor = page.getByRole("dialog", { name: "编辑图表", exact: true });
    await chartEditor.getByRole("textbox", { name: "图表标题", exact: true }).fill(chartName);
    await button(chartEditor, "应用").click();
    const chart = page.getByRole("img", { name: chartName + " · 数据图", exact: true });
    await expect(chart).toBeVisible();
    await expect
      .poll(async () => (await readWorkbookChartPaths(page, chartName)).length)
      .toBeGreaterThan(0);
    const baseline = await readWorkbookChartPaths(page, chartName);
    await enterCell(page, "D8", "2500");
    await expectLedgerValues(studio, workbook, { income: 2500, total: 14000, balance: 10900 });
    await expect.poll(() => readWorkbookChartPaths(page, chartName)).not.toEqual(baseline);
    await expect(page.getByRole("textbox", { name: "名称框", exact: true })).toHaveValue("D9");
    await screenshot(page, testInfo, "ledger-saved-chart");
  });

  await test.step("重开后下载并读回可编辑表格与图表部件", async () => {
    await page.reload();
    await expect(
      page.getByRole("img", { name: chartName + " · 数据图", exact: true }),
    ).toBeVisible();
    const [detail, summary] = await downloadFile(page, testInfo, ledgerTitle);
    expect([detail.name, summary.name]).toEqual(["收支明细", "月度汇总"]);
    expect(detail.cells).toMatchObject({ D8: 2500, E8: 10900, C9: 3100, D9: 14000, E9: 10900 });
    expect(detail.formulaCells).toMatchObject({ E8: "E7+D8-C8", D9: "SUM(D2:D8)", E9: "D9-C9" });
    expect(detail.numberFormats.D8).toMatch(/¥.*#,##0\.00/u);
    expect(detail.frozenRows).toBe(1);
    expect(detail.validations).toContainEqual(
      expect.objectContaining({ range: expect.stringContaining("B8"), type: "list" }),
    );
    expect(detail.drawing).toBe(true);
    const chart = detail.chartParts.find(({ line }) => line);
    expect(chart?.ranges.join(" ")).toMatch(/收支明细.*\$E\$2:\$E\$8/u);
    expect(summary.cells).toMatchObject({ C2: 14000, D2: 10900 });
  });
});

test("[WB-WORKBOOK-29] 公式栏重新获得焦点时，回车和 Tab 只移动一格", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await openWorkbook(page, studio, ledgerTitle);
  const formula = formulaBar(page);
  const address = page.getByRole("textbox", { name: "名称框", exact: true });
  for (const [key, shift, target, income] of [
    ["Enter", false, "D9", 2500],
    ["Enter", true, "D7", 2600],
    ["Tab", false, "E8", 2700],
    ["Tab", true, "C8", 2800],
  ]) {
    await test.step("D8 按 " + (shift ? "Shift+" : "") + key + " 到 " + target, async () => {
      await selectCells(page, "D8");
      await formula.fill(String(income));
      const handled = await pressFormulaOnRefocus(formula, key, { shiftKey: shift });
      await expectLedgerValues(studio, workbook, {
        income,
        total: 11500 + income,
        balance: 8400 + income,
      });
      await screenshot(page, testInfo, "formula-commit-" + target.toLowerCase());
      expect(await address.inputValue()).toBe(target);
      expect(handled).toBe(true);
    });
  }

  await test.step("B8 拒绝下拉选项以外的内容，选区停在原处", async () => {
    await selectCells(page, "B8");
    await formula.fill("无效分类");
    expect(await pressFormulaOnRefocus(formula, "Enter")).toBe(true);
    await expect(page.getByText(/你选择的不是下拉列表中的选项/u)).toBeVisible();
    await expect(address).toHaveValue("B8");
    const detail = await studio.readWorkbookRange(workbook.workbookId, workbook.sheets[0].sheetId, {
      rowOffset: 6,
      rowLimit: 1,
    });
    expect(detail.rows[0].values[1]).toBe("收入");
    await screenshot(page, testInfo, "formula-validation-rejected");
  });
});

test("[WB-WORKBOOK-30] 公式栏输入法选词和带修饰键的 Tab 不触发网格移动", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await openWorkbook(page, studio, ledgerTitle);
  await selectCells(page, "D8");
  const formula = formulaBar(page);
  await formula.fill("5700");
  for (const [key, modifiers] of [
    ["Enter", { isComposing: true }],
    ["Tab", { isComposing: true }],
    ["Tab", { altKey: true }],
    ["Tab", { ctrlKey: true }],
    ["Tab", { metaKey: true }],
  ]) {
    expect(await pressFormulaOnRefocus(formula, key, modifiers)).toBe(false);
    await expect(formula).toBeFocused();
    await expect(formula).toHaveText("5700");
    await expect(page.getByRole("textbox", { name: "名称框", exact: true })).toHaveValue("D8");
  }
  await screenshot(page, testInfo, "formula-composition-draft");
  await formula.press("Escape");
  await expect(formula).not.toBeFocused();
  await expect(formula).toHaveText("2000");
  await screenshot(page, testInfo, "formula-cancelled");
  await expectLedgerValues(studio, workbook, { income: 2000, total: 13500, balance: 10400 });
});

test("[WB-WORKBOOK-05] 在空白网格粘贴十行五列，在窄窗切换工作表", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: "批量粘贴练习",
    sheets: [
      ledgerSheet("批量录入", ["标题一", "标题二", "标题三", "标题四", "标题五"], []),
      ledgerSheet("汇总", ["标题"], []),
    ],
  });
  await openWorkbook(page, studio, "批量粘贴练习");
  const values = Array.from({ length: 10 }, (_, row) =>
    Array.from({ length: 5 }, (_, column) => "值" + (row + 1) + "·" + (column + 1)),
  );
  await selectCells(page, "A2");
  await pasteWorkbookMatrix(page, studio, values);
  const sheetId = workbook.sheets[0].sheetId;
  async function readCells() {
    const range = await studio.readWorkbookRange(workbook.workbookId, sheetId, { rowLimit: 10 });
    return range.rows.map(({ values: rowValues }) => rowValues);
  }

  await expect.poll(readCells).toEqual(values);
  await button(page, "撤销").click();
  await expect
    .poll(async () => (await readCells()).flat().filter((value) => value !== null))
    .toEqual([]);
  await button(page, "重做").click();
  await expect.poll(readCells).toEqual(values);
  await screenshot(page, testInfo, "workbook-paste-ten-by-five");
  const literal = "<b>预算</b> & <span>编注</span>";
  await enterCell(page, "A2", literal);
  await expect.poll(async () => (await readCells())[0]?.[0]).toBe(literal);
  await selectCells(page, "A2");
  await expect(formulaBar(page)).toHaveText(literal);

  await page.setViewportSize({ width: 400, height: 740 });
  await expect(tab(page, "汇总")).toBeVisible();
  await tab(page, "汇总").click();
  await expect(tab(page, "汇总")).toHaveAttribute("aria-selected", "true");
  const geometry = await readWorkbookViewport(page);
  expect(geometry.documentWidth).toBe(geometry.viewportWidth);
  expect(geometry.canvasHeight).toBeGreaterThan(0);
  await screenshot(page, testInfo, "workbook-narrow-dark");
});

test("[WB-WORKBOOK-06] 切表保护工作草稿，冲突后可读回最新版本", async ({
  page,
  studio,
}, testInfo) => {
  const title = "工作簿冲突恢复";
  const workbook = await studio.seedWorkbook({
    title,
    sheets: [ledgerSheet("明细", ["内容"], [["起始值"]]), ledgerSheet("复核", ["内容"], [])],
  });
  await openWorkbook(page, studio, title);
  await selectCells(page, "A2");
  const editing = formulaBar(page);
  await editing.fill("本地草稿");
  await expect(page.getByRole("status").getByText("未保存", { exact: true })).toBeVisible();
  await tab(page, "复核").click();
  const warning = page.getByRole("dialog", { name: "放弃未提交的单元格？", exact: true });
  await expect(warning).toBeVisible();
  await screenshot(page, testInfo, "ledger-draft-guard");
  await button(warning, "继续编辑").click();
  await expect(editing).toHaveText("本地草稿");

  const sheetId = workbook.sheets[0].sheetId;
  const original = await studio.readWorkbookRange(workbook.workbookId, sheetId, { rowLimit: 1 });
  await studio.updateWorkbookCell(workbook.workbookId, sheetId, original.revision, {
    rowId: original.rows[0].rowId,
    columnId: original.columns[0].columnId,
    value: "后台新版本",
  });
  await editing.press("Enter");
  const readLatest = button(page, "读取最新版本");
  await expect(readLatest).toBeVisible();
  await screenshot(page, testInfo, "ledger-save-conflict");
  await readLatest.click();
  const confirmation = page.getByRole("dialog", { name: "读取最新版本？", exact: true });
  await expect(confirmation).toBeVisible();
  await button(confirmation, "继续查看").click();
  await expect(readLatest).toBeVisible();
  await readLatest.click();
  await button(confirmation, "放弃修改并读取").click();
  await selectCells(page, "A2");
  await expect(editing).toHaveText("后台新版本");
  await expect(readLatest).toHaveCount(0);
});

async function expectCurrencyPrecision(studio, workbook, digits) {
  const format = new RegExp("¥.*#,##0\\." + "0".repeat(digits) + "$", "u");
  await expect
    .poll(async () => {
      const range = await studio.readWorkbookRange(
        workbook.workbookId,
        workbook.sheets[0].sheetId,
        {
          address: "D8",
          includePresentation: true,
        },
      );

      return range.presentation.styles[0]?.numberFormat;
    })
    .toMatch(format);
}

async function openFormatTools(page) {
  const more = button(page, "更多");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
}

async function closeFormatTools(page) {
  const more = button(page, "更多");
  await page.keyboard.press("Escape");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(more).toBeFocused();
}

async function expectToolbarOrder(page, controls) {
  for (const control of controls) {
    await expect(control).toBeInViewport();
  }
  const bounds = await Promise.all(controls.map((control) => control.boundingBox()));
  for (const [index, current] of bounds.entries()) {
    expect(current.x).toBeGreaterThanOrEqual(0);
    if (index > 0) {
      const previous = bounds[index - 1];
      const nextRow = current.y >= previous.y + previous.height;
      if (!nextRow) {
        expect(current.x).toBeGreaterThanOrEqual(previous.x + previous.width);
      }
    }
  }
  await controls[0].focus();
  for (const control of controls.slice(1)) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  return bounds;
}

async function checkNumberToolbar(page, testInfo, theme) {
  await page.emulateMedia({ colorScheme: theme });
  const toolbar = page.getByRole("toolbar", { name: "工具栏", exact: true });
  const more = button(toolbar, "更多");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(button(page, "插入图表")).toBeInViewport();
  await expect(toolbar.getByRole("button")).toHaveCount(14);
  const main = await expectToolbarOrder(page, [
    button(toolbar, "撤销"),
    button(toolbar, "重做"),
    button(toolbar, "粗体 (Ctrl+B)"),
    button(toolbar, "背景色:"),
    button(toolbar, "背景色: 下拉菜单"),
    button(toolbar, "水平对齐:"),
    button(toolbar, "水平对齐: 下拉菜单"),
    button(toolbar, "排序和筛选:"),
    button(toolbar, "排序和筛选: 下拉菜单"),
    button(toolbar, "文本换行:"),
    button(toolbar, "文本换行: 下拉菜单"),
    button(toolbar, "数据验证"),
    button(toolbar, "查找和替换"),
    more,
  ]);
  await expect(more).toBeFocused();
  await more.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const format = toolbar.getByRole("button", { name: /^格式: (?!下拉菜单)/u });
  const dropdown = button(toolbar, "格式: 下拉菜单");
  const currency = button(toolbar, "人民币");
  const decrease = button(toolbar, "减少小数位数");
  const increase = button(toolbar, "增加小数位数");
  const font = toolbar.getByRole("button", { name: /^字体: (?!下拉菜单)/u });
  const positions = await expectToolbarOrder(page, [
    format,
    dropdown,
    currency,
    decrease,
    increase,
    font,
  ]);
  const accessibility = await toolbar.ariaSnapshot();
  expect(accessibility).toMatch(
    /撤销[\s\S]*重做[\s\S]*粗体[\s\S]*背景色[\s\S]*水平对齐[\s\S]*排序和筛选[\s\S]*文本换行[\s\S]*数据验证[\s\S]*查找[\s\S]*更多[\s\S]*格式: [\s\S]*人民币[\s\S]*减少小数位数[\s\S]*增加小数位数[\s\S]*字体:/u,
  );
  const glyphs = await Promise.all(
    [decrease, increase].map((control) => sampleWorkbookToolbarGlyph(page, control)),
  );

  for (const glyph of glyphs) {
    expect(glyph.contrast).toBeGreaterThanOrEqual(4.5);
  }
  await observe(testInfo, "number-toolbar-" + theme, { main, positions, accessibility, glyphs });
  await screenshot(page, testInfo, "number-toolbar-" + theme);
  const currencyBounds = await currency.boundingBox();
  await currency.hover();
  const hint = page.getByText("人民币金额", { exact: true });
  await expect(hint).toBeVisible();
  await expect(hint).toBeInViewport({ ratio: 1 });
  const hintBounds = await hint.boundingBox();
  expect(hintBounds.y).toBeGreaterThanOrEqual(currencyBounds.y + currencyBounds.height);
  await screenshot(page, testInfo, "number-toolbar-hint-" + theme);
  const paint = await sampleWorkbookToolbarGlyph(page, hint, { tooltip: true });
  await observe(testInfo, "number-toolbar-hint-" + theme, { currencyBounds, hintBounds, paint });
  expect(paint.crossingRows).toEqual([]);
  expect(paint.contrast).toBeGreaterThanOrEqual(4.5);
  await restWorkbookPointer(page);
  await closeFormatTools(page);
}

test("[WB-WORKBOOK-07] 数字工具按顺序操作，重命名工作表保留跨表引用", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({ title: ledgerTitle, sheets: ledgerSheets() });
  await openWorkbook(page, studio, ledgerTitle);

  await test.step("明暗主题下数字组紧跟数字格式，鼠标和 Tab 顺序一致", async () => {
    for (const theme of ["light", "dark"]) {
      await checkNumberToolbar(page, testInfo, theme);
    }
  });

  await selectCells(page, "D8");
  await openFormatTools(page);
  await button(page, "人民币").click();
  await expectCurrencyPrecision(studio, workbook, 2);
  await button(page, "减少小数位数").press("Enter");
  await expectCurrencyPrecision(studio, workbook, 1);
  await button(page, "增加小数位数").press("Space");
  await expectCurrencyPrecision(studio, workbook, 2);
  await closeFormatTools(page);

  await test.step("窄窗内通过更多菜单访问数字组", async () => {
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 340, height: 650 });
    const toolbar = page.getByRole("toolbar", { name: "工具栏", exact: true });
    await expect(toolbar.getByRole("button")).toHaveCount(9);
    await expect(button(page, "文本换行:")).toBeInViewport({ ratio: 1 });
    await expect(button(page, "数据验证")).toBeInViewport({ ratio: 1 });
    const compact = ["粗体 (Ctrl+B)", "背景色: 下拉菜单", "水平对齐: 下拉菜单"];
    for (const label of compact) {
      await expect(button(toolbar, label)).toBeHidden();
    }
    await button(page, "更多").press("Enter");
    for (const label of [...compact, "人民币", "减少小数位数", "增加小数位数"]) {
      await expect(button(page, label)).toBeInViewport();
    }
    await screenshot(page, testInfo, "number-toolbar-narrow-overflow");
    await button(page, "减少小数位数").click();
    await expectCurrencyPrecision(studio, workbook, 1);
    await page.setViewportSize(wide);
    await expect(button(page, "增加小数位数")).toHaveCount(1);
    await button(page, "增加小数位数").click();
    await expectCurrencyPrecision(studio, workbook, 2);
    await closeFormatTools(page);
  });

  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();

  await button(page, "重命名工作表").click();
  const rename = page.getByRole("dialog", { name: "重命名工作表", exact: true });
  await rename.getByRole("textbox", { name: "工作表名称", exact: true }).fill("收支台账");
  await button(rename, "保存").click();
  await expect(tab(page, "收支台账")).toBeVisible();
  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();

  await tab(page, "月度汇总").click();
  await selectCells(page, "D2");
  await expect(formulaBar(page)).toHaveText(/收支台账'?!E9/u);
  await enterCell(page, "D3", "=收支台账!E9");
  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
  const [detail, summary] = await downloadFile(page, testInfo, ledgerTitle);
  expect(detail.name).toBe("收支台账");
  expect(detail.cells.D8).toBe(2000);
  expect(detail.numberFormats.D8).toMatch(/¥.*#,##0\.00/u);
  expect(summary.formulaCells.D2).toMatch(/收支台账'?!E9/u);
  expect(summary.formulaCells.D3).toMatch(/收支台账'?!E9/u);
  expect(summary.cells.D2).toBe(10400);
  expect(summary.cells.D3).toBe(10400);
});

test("[WB-WORKBOOK-08] 系统明暗模式下进入单元格编辑后仍有清晰文本", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });

  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    await openWorkbook(page, studio, ledgerTitle);
    for (const [address, text] of [
      ["A2", "项目预付款"],
      ["A1", "摘要"],
    ]) {
      await expect(formulaBar(page)).toBeVisible();
      const editor = await openWorkbookFirstColumnEditor(page, Number(address.slice(1)));
      await expect(editor).toBeFocused();
      await expect(editor).toHaveText(text);
      const paint = await readWorkbookControlPaint(editor, false, text);
      const view = colorScheme + "-" + address.toLowerCase();
      await screenshot(page, testInfo, "workbook-edit-" + view);
      await observe(testInfo, "workbook-editor-paint-" + view, paint);
      expect(paint.focused).toBe(true);
      expect(paint.contrast).toBeGreaterThanOrEqual(4.5);
      await editor.press("Escape");
    }
  }
});

async function addPositionedChart(page, title, position) {
  await selectCells(page, "A1:E8");
  await button(page, "插入图表").click();
  await button(page, title).click();
  const chart = page.getByRole("region", { name: title, exact: true });
  await button(chart, "编辑图表").click();
  const form = page.getByRole("dialog", { name: "编辑图表", exact: true });
  await form.getByRole("textbox", { name: "图表位置", exact: true }).fill(position);
  await button(form, "应用").click();
  await expect(form).toHaveCount(0);
}

async function readChartPosition(page, title) {
  const chart = page.getByRole("region", { name: title, exact: true });
  await button(chart, "编辑图表").click();
  const form = page.getByRole("dialog", { name: "编辑图表", exact: true });
  const position = await form.getByRole("textbox", { name: "图表位置", exact: true }).inputValue();
  await button(form, "取消").click();
  return position;
}

function chartAnchor(address) {
  const [, letters, row] = /^([A-Z]+)(\d+)$/u.exec(address);
  const column = [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
  return { row: Number(row) - 1, column: column - 1 };
}

test("[WB-WORKBOOK-09] 拖动图表后保留独立位置，横纵滚动和缩放不会遮挡工具栏", async ({
  page,
  studio,
}, testInfo) => {
  const sheets = ledgerSheets();
  const ledger = sheets[0];
  ledger.rows.push(
    ...Array.from({ length: 58 }, () => ({ values: [null, null, null, null, null] })),
  );
  await studio.seedWorkbook({
    title: ledgerTitle,
    sheets,
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.setViewportSize({ width: 1420, height: 932 });
  await page.emulateMedia({ colorScheme: "light" });
  await openWorkbook(page, studio, ledgerTitle);
  let movedPosition;

  await test.step("实际拖动第一张图，保存并重开后两张图各有不同的位置", async () => {
    await addPositionedChart(page, "折线图", "F4");
    await addPositionedChart(page, "柱状图", "F18");
    expect(await readChartPosition(page, "折线图")).toBe("F4");
    expect(await readChartPosition(page, "柱状图")).toBe("F18");
    await dragWorkbookChart(page, "折线图", { x: 120, y: 58 });
    movedPosition = await readChartPosition(page, "折线图");
    expect(movedPosition).not.toBe("F4");
    expect(await readChartPosition(page, "柱状图")).toBe("F18");
    await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("tab", { name: "收支明细", exact: true })).toBeVisible();
    expect(await readChartPosition(page, "折线图")).toBe(movedPosition);
    expect(await readChartPosition(page, "柱状图")).toBe("F18");
    await screenshot(page, testInfo, "ledger-dragged-charts-restored");
  });

  await test.step("将图表滚过冻结表头，工具栏和缩放仍可操作", async () => {
    await page.setViewportSize({ width: 1280, height: 700 });
    const start = await readWorkbookChartLayout(page);
    expect(start.charts).toHaveLength(2);
    const firstChart = (view) => view.charts.find(({ title }) => title === "折线图").bounds;
    const secondChart = (view) => view.charts.find(({ title }) => title === "柱状图").bounds;
    expect(firstChart(start).bottom).toBeLessThan(secondChart(start).top);
    await wheelWorkbookGrid(page, { x: 0, y: 90 }, 13);
    await expect
      .poll(async () => (await readWorkbookChartLayout(page)).scrollY)
      .toBeGreaterThan(300);
    await expect
      .poll(async () => {
        const { scrollX } = await readWorkbookChartLayout(page);
        if (scrollX === 0) {
          await wheelWorkbookGrid(page, { x: 230, y: 0 });
        }
        return scrollX;
      })
      .toBeGreaterThan(0);
    const scrolled = await readWorkbookChartLayout(page);
    expect(firstChart(scrolled).top).toBeLessThan(scrolled.grid.top);
    expect(firstChart(scrolled).left).toBeLessThan(firstChart(start).left);
    expect(firstChart(scrolled).bottom).toBeLessThan(secondChart(scrolled).top);
    expect(scrolled.toolbarObstruction).toBe(false);
    await button(page, "插入图表").click();
    await expect(button(page, "折线图")).toBeVisible();
    await page.keyboard.press("Escape");
    await button(page, "放大").click();
    const enlarged = await readWorkbookChartLayout(page);
    expect(enlarged.toolbarObstruction).toBe(false);
    await screenshot(page, testInfo, "ledger-charts-scrolled-and-zoomed");
    await button(page, "缩小").click();
    await expect
      .poll(async () => {
        const { scrollX } = await readWorkbookChartLayout(page);
        if (scrollX > 0) {
          await wheelWorkbookGrid(page, { x: -90, y: 0 }, 4);
        }
        return scrollX;
      })
      .toBe(0);
    await expect
      .poll(async () => {
        const { scrollY } = await readWorkbookChartLayout(page);
        if (scrollY > 0) {
          await wheelWorkbookGrid(page, { x: 0, y: -90 }, 16);
        }
        return scrollY;
      })
      .toBe(0);
    const restored = await readWorkbookChartLayout(page);
    expect(firstChart(restored).top).toBeCloseTo(firstChart(start).top, 0);
    expect(secondChart(restored).left).toBeCloseTo(secondChart(start).left, 0);
    await observe(testInfo, "ledger-chart-viewport", { start, scrolled, enlarged, restored });
  });

  await test.step("Excel 图表锚点对应拖动后的位置，另一张保持", async () => {
    const [detail] = await downloadFile(page, testInfo, ledgerTitle);
    const line = detail.chartParts.find(({ line: lineChart }) => lineChart);
    const column = detail.chartParts.find(({ columnOrBar }) => columnOrBar === "col");
    expect(line.anchor).toEqual(chartAnchor(movedPosition));
    expect(column.anchor).toEqual(chartAnchor("F18"));
  });
});

async function openValidation(page) {
  await selectCells(page, "H6");
  await expect(button(page, "更多")).toHaveAttribute("aria-expanded", "false");
  await button(page, "数据验证").click();
  const dialog = workbookValidationDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

test("[WB-WORKBOOK-10] 数据验证面板在明暗主题中有清晰标签并可保存和取消", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["dark", "light"]) {
    const title = ledgerTitle + (theme === "dark" ? " · 暗色" : " · 明色");
    await studio.seedWorkbook({ title, sheets: ledgerSheets() });
    await page.emulateMedia({ colorScheme: theme });
    await openWorkbook(page, studio, title);
    const dialog = await openValidation(page);
    const condition = dialog.getByRole("combobox").first();
    const listInput = dialog.getByRole("textbox").nth(1);
    const cancel = dialog.getByText(/取\s*消/u, { exact: true });
    const confirm = dialog.getByText(/确\s*定/u, { exact: true });
    const selectable = dialog.getByRole("checkbox", { name: "输入数据无效时禁止输入" });
    await expect(dialog.getByRole("textbox").first()).toHaveValue("H6");
    await expect(condition).toHaveValue("dropdown");
    await expect(listInput).toBeVisible();
    await expect(listInput).toHaveValue("");
    const captions = {
      title: dialog.getByText("数据验证", { exact: true }),
      conditionLabel: dialog.getByText("验证条件", { exact: true }),
      condition,
      checkboxLabel: dialog.getByText("输入数据无效时禁止输入", { exact: true }),
      placeholder: listInput,
      confirm,
      cancel,
    };
    const paint = Object.fromEntries(
      await Promise.all(
        Object.entries(captions).map(async ([name, locator]) => {
          await expect(locator).toBeVisible();
          return [name, await readWorkbookControlPaint(locator, name === "placeholder")];
        }),
      ),
    );
    await screenshot(page, testInfo, "ledger-validation-panel-" + theme);
    await observe(testInfo, "ledger-validation-paint-" + theme, paint);
    for (const [caption, colors] of Object.entries(paint)) {
      expect(
        colors.contrast,
        caption + " displays legible text in " + theme,
      ).toBeGreaterThanOrEqual(4.5);
    }

    await condition.selectOption("number_integer");
    await expect(condition).toHaveValue("number_integer");
    await cancel.click();
    await expect(dialog).toHaveCount(0);
    await openValidation(page);
    await expect(condition).toHaveValue("dropdown");
    await listInput.fill("允许,待确认");
    const entered = await readWorkbookControlPaint(listInput);
    expect(entered.contrast, "the typed options are readable in " + theme).toBeGreaterThanOrEqual(
      4.5,
    );
    await selectable.check();
    await expect(selectable).toBeChecked();
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await openValidation(page);
    await expect(listInput).toHaveValue("允许,待确认");
    await expect(selectable).toBeChecked();
    await cancel.click();
  }
});

test("[WB-WORKBOOK-11] 图表选择器遮住底层选框，关闭后仍保留选区", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.setViewportSize({ width: 1586, height: 992 });
  await page.emulateMedia({ colorScheme: "light" });
  await openWorkbook(page, studio, ledgerTitle);
  const trigger = button(page, "插入图表");
  const picker = page.getByRole("dialog", { name: "插入图表", exact: true });
  const nameBox = page.getByRole("textbox", { name: "名称框", exact: true });
  await selectCells(page, "A1:C8");
  await trigger.click();
  await expect(picker).toBeVisible();
  const ordinary = await captureChartPickerInterior(page);
  await screenshot(page, testInfo, "chart-picker-with-selection-away");
  await page.keyboard.press("Escape");

  await selectCells(page, "D2:F5");
  await trigger.click();
  await expect(picker).toBeVisible();
  const overlap = await readChartPickerOverlap(page);
  const crossed = overlap.filter((tile) => tile.crossed);
  await observe(testInfo, "chart-picker-masks-selection-edges", overlap);
  const overSelection = await captureChartPickerInterior(page);
  await screenshot(page, testInfo, "chart-picker-with-selection-behind");
  expect(crossed.length).toBeGreaterThanOrEqual(2);
  expect(crossed.every((tile) => tile.covered)).toBe(true);
  expect(overSelection.equals(ordinary)).toBe(true);

  const modes = ["柱状图", "条形图", "折线图", "饼图"];
  for (const [index, mode] of modes.entries()) {
    const choice = button(picker, mode);
    await expect(choice).toBeFocused();
    await choice.hover();
    await expect(choice).toBeEnabled();
    if (index + 1 < modes.length) {
      await page.keyboard.press("Tab");
    }
  }
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(nameBox).toHaveValue("D2:F5");
  await expect(trigger).toBeFocused();
});

test("[WB-WORKBOOK-12] 收入支出下拉足够宽，加宽列和缩放后仍可在边缘选择", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await openWorkbook(page, studio, ledgerTitle);
  async function readCategory() {
    const range = await studio.readWorkbookRange(workbook.workbookId, workbook.sheets[0].sheetId, {
      rowOffset: 6,
      rowLimit: 1,
    });

    return range.rows[0]?.values[1];
  }

  await selectCells(page, "B8");
  const inactiveGlyph = await sampleWorkbookDropdownGlyph(page, -1);
  const activeGlyph = await sampleWorkbookDropdownGlyph(page);
  await screenshot(page, testInfo, "ledger-category-glyphs-before-opening");
  await selectCells(page, "C8");
  const unvalidatedGlyph = await sampleWorkbookDropdownGlyph(page);
  await observe(testInfo, "ledger-category-visible-glyphs", {
    inactiveGlyph,
    activeGlyph,
    unvalidatedGlyph,
  });
  expect(inactiveGlyph.darkInk).toBeGreaterThan(unvalidatedGlyph.darkInk + 4);
  expect(activeGlyph.darkInk).toBeGreaterThan(unvalidatedGlyph.darkInk + 4);
  await enterCell(page, "B8", "支出");
  await expect.poll(readCategory).toBe("支出");
  await selectCells(page, "B8");
  const keyboardList = await openWorkbookDropdownByKey(page);
  const keyboardChoice = keyboardList.getByText("收入", { exact: true });
  await expect(keyboardChoice).toBeVisible();
  await screenshot(page, testInfo, "ledger-category-keyboard-opening");
  await keyboardChoice.press("Enter");
  await expect.poll(readCategory).toBe("收入");

  await selectCells(page, "B8");
  const before = await readSelectedCellWidth(page);
  await widenSelectedCellColumn(page, 92);
  await expect.poll(() => readSelectedCellWidth(page)).toBeGreaterThan(before + 75);
  for (const scaled of [false, true]) {
    if (scaled) {
      await button(page, "放大").click();
      await button(page, "放大").click();
    }
    await selectCells(page, "B8");
    const cellWidth = await readSelectedCellWidth(page);
    const dropdown = await openWorkbookDropdown(page);
    const value = scaled ? "收入" : "支出";
    const item = dropdown.getByText(value, { exact: true });
    await expect(item).toBeVisible();
    const menuWidth = (await dropdown.boundingBox()).width;
    const colors = await readWorkbookControlPaint(item, false, value);
    const stage = scaled ? "zoomed" : "widened";
    await screenshot(page, testInfo, "ledger-category-dropdown-" + stage);
    await observe(testInfo, "ledger-category-width-" + stage, {
      before,
      cellWidth,
      menuWidth,
      colors,
    });
    expect(menuWidth + 1).toBeGreaterThanOrEqual(cellWidth);
    expect(colors.contrast).toBeGreaterThanOrEqual(4.5);
    await clickWorkbookOptionTrailingEdge(page, item);
    await expect.poll(readCategory).toBe(value);
  }
  await enterCell(page, "B8", "支出");
  await expect.poll(readCategory).toBe("支出");
  await enterCell(page, "B8", "退款");
  await expect(page.getByText("你选择的不是下拉列表中的选项", { exact: true })).toBeVisible();
  await screenshot(page, testInfo, "ledger-category-rejects-other-text");
  await page.getByText("确定", { exact: true }).click();
  await selectCells(page, "B8");
  await expect(formulaBar(page)).toHaveText("支出");
  expect(await readCategory()).toBe("支出");
});

async function measureMenuLeaf(locator, text, menu, state) {
  await expect(locator).toBeVisible();
  return { menu, state, ...(await readWorkbookControlPaint(locator, false, text)) };
}

async function auditCategoryChoices(page, testInfo, theme) {
  await selectCells(page, "B6");
  await expect(formulaBar(page)).toHaveText("支出");
  const dropdown = await openWorkbookDropdown(page);
  const values = ["收入", "支出"];
  const choices = values.map((value) => dropdown.getByText(value, { exact: true }));
  const measures = [];
  for (const [index, value] of values.entries()) {
    const leaf = choices[index];
    await restWorkbookPointer(page);
    measures.push(await measureMenuLeaf(leaf, value, "类别下拉", index === 1 ? "当前值" : "普通"));
    await leaf.hover();
    measures.push(await measureMenuLeaf(leaf, value, "类别下拉", "悬停自身"));
    if (index === 0) {
      await screenshot(page, testInfo, "ledger-menu-category-hover-" + theme);
    }
    await choices[1 - index].hover();
    measures.push(await measureMenuLeaf(leaf, value, "类别下拉", "悬停另一项"));
  }

  await restWorkbookPointer(page);
  await dropdown.press("Tab");
  for (const [index, value] of values.entries()) {
    const leaf = choices[index];
    await expect(leaf).toBeFocused();
    measures.push(await measureMenuLeaf(leaf, value, "类别下拉", "Tab 焦点"));
    if (index + 1 < values.length) {
      await page.keyboard.press("Tab");
    }
  }
  await screenshot(page, testInfo, "ledger-menu-category-" + theme);
  await choices[0].click();
  await expect(dropdown).toHaveCount(0);
  await expect(formulaBar(page)).toHaveText("收入");
  return measures;
}

async function auditContextLeaves(page, testInfo, theme, scope) {
  await selectCells(page, "B6");
  const menu = await openWorkbookContextMenu(page, scope);
  await expect(menu).toBeVisible();
  const values = ["复制", "粘贴", "清除内容"];
  if (scope === "cell") {
    values.push("筛选选区");
  }
  const measures = [];
  for (const value of values) {
    const leaf = menu.getByText(value, { exact: true });
    await restWorkbookPointer(page);
    measures.push(await measureMenuLeaf(leaf, value, scope, "普通"));
    await leaf.hover();
    measures.push(await measureMenuLeaf(leaf, value, scope, "悬停"));
  }
  await screenshot(page, testInfo, "ledger-menu-context-" + scope + "-" + theme);
  await menu.getByText("复制", { exact: true }).click();
  await expect(menu).toHaveCount(0);
  return measures;
}

test("[WB-WORKBOOK-13] 类别和右键菜单的实际文字在明暗和交互状态下都可读", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["dark", "light"]) {
    const title = ledgerTitle + (theme === "dark" ? " · 暗色菜单" : " · 明色菜单");
    const workbook = await studio.seedWorkbook({
      title,
      sheets: ledgerSheets(),
      nativeSheets: ledgerSheetPresentation(),
    });
    await page.emulateMedia({ colorScheme: theme });
    await openWorkbook(page, studio, title);
    const measures = await auditCategoryChoices(page, testInfo, theme);
    for (const scope of ["cell", "column", "row"]) {
      measures.push(...(await auditContextLeaves(page, testInfo, theme, scope)));
    }
    await observe(testInfo, "ledger-menu-text-contrast-" + theme, measures);
    for (const measure of measures) {
      const name = [theme, measure.menu, measure.text, measure.state].join(" · ");
      const minimum = measure.disabled ? 3 : 4.5;
      expect.soft(measure.contrast, name).toBeGreaterThanOrEqual(minimum);
    }
    const { rows } = await studio.readWorkbookRange(
      workbook.workbookId,
      workbook.sheets[0].sheetId,
      {
        rowOffset: 4,
        rowLimit: 1,
      },
    );
    expect(rows[0].values[1]).toBe("收入");
  }
});

test("[WB-WORKBOOK-16] 真鼠标框选复制九格，关闭浮层后首击与键盘仍可用", async ({
  page,
  studio,
}, testInfo) => {
  const workbook = await studio.seedWorkbook({
    title: ledgerTitle,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.setViewportSize({ width: 1586, height: 992 });
  await openWorkbook(page, studio, ledgerTitle);
  const nameBox = page.getByRole("textbox", { name: "名称框", exact: true });

  await test.step("点格后用真实鼠标从 A2 拖到 C4，剪贴板包含九格", async () => {
    await addPositionedChart(page, "折线图", "F4");
    await clickLedgerCell(page, 2, 1);
    await expect(nameBox).toHaveValue("A2");
    await dragLedgerCells(page, { row: 2, column: 1 }, { row: 4, column: 3 });
    await expect(nameBox).toHaveValue("A2:C4");
    const tsv = await copyWorkbookSelection(page, studio);
    const rows = tsv
      .replace(/\r\n/gu, "\n")
      .trimEnd()
      .split("\n")
      .map((row) => row.split("\t"));
    expect(rows.map((row) => row.length)).toEqual([3, 3, 3]);
    expect(rows.map((row) => row.slice(0, 2))).toEqual([
      ["项目预付款", "收入"],
      ["设备租赁", "支出"],
      ["现场交通", "支出"],
    ]);
    await screenshot(page, testInfo, "ledger-mouse-selection-over-chart-layer");
  });

  await test.step("普通选格后方向键移动，直接输入更新目标格", async () => {
    await clickLedgerCell(page, 2, 1);
    await page.keyboard.press("Control+Shift+f");
    await clickLedgerCell(page, 2, 1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(nameBox).toHaveValue("C2");
    await page.keyboard.type("17");
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => {
        const range = await studio.readWorkbookRange(
          workbook.workbookId,
          workbook.sheets[0].sheetId,
          {
            rowLimit: 1,
          },
        );

        return range.rows[0]?.values[2];
      })
      .toBe(17);
  });

  await test.step("工具和弹窗关后第一次指针点击就选对格子", async () => {
    await openFormatTools(page);
    await button(page, "人民币").click();
    await closeFormatTools(page);
    await clickLedgerCell(page, 3, 1);
    await expect(nameBox).toHaveValue("A3");
    await button(page, "插入图表").click();
    await expect(page.getByRole("dialog", { name: "插入图表" })).toBeVisible();
    await page.keyboard.press("Escape");
    await clickLedgerCell(page, 4, 1);
    await expect(nameBox).toHaveValue("A4");

    const validation = await openValidation(page);
    await validation.getByText(/取\s*消/u, { exact: true }).click();
    await clickLedgerCell(page, 3, 3);
    await expect(nameBox).toHaveValue("C3");
    await selectCells(page, "B8");
    const dropdown = await openWorkbookDropdown(page);
    await expect(dropdown).toBeVisible();
    await expect(dropdown.getByRole("option", { name: "收入", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dropdown).toHaveCount(0);
    await clickLedgerCell(page, 4, 2);
    await expect(nameBox).toHaveValue("B4");
    const menu = await openWorkbookContextMenu(page, "cell");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await clickLedgerCell(page, 5, 2);
    await expect(nameBox).toHaveValue("B5");
  });
});

async function readBorderSample(controls, item, dasharray, state) {
  await expect(item).toBeVisible();
  const paint = await controls.stroke(item);
  expect.soft(paint.strokeDasharray, state).toEqual(dasharray);
  expect.soft(paint.strokeWidth, state).toBeGreaterThan(0);
  expect.soft(paint.contrast, state).toBeGreaterThanOrEqual(4.5);
  return { ...paint, state };
}

test("[WB-WORKBOOK-14] 双击金额或公式后格内编辑与单元格对齐且只有一个焦点框", async ({
  page,
  studio,
}, testInfo) => {
  const sheets = ledgerSheets();
  const longText = "第一行测试单元格换行与指定字体\n第二行测试内容仍可编辑";
  sheets[0].rows[6].values[0] = longText;
  const nativeSheets = ledgerSheetPresentation();
  const note = nativeSheets[0].celldata.find(({ r, c }) => r === 7 && c === 0);
  Object.assign(note.v, { ff: "Courier New", fs: 14, tb: 2 });
  nativeSheets[0].config.rowlen = { 7: 58 };
  const workbook = await studio.seedWorkbook({ title: ledgerTitle, sheets, nativeSheets });
  const { sheetId } = workbook.sheets[0];

  function cellPoint(row, column, zoom) {
    const { columnlen, rowlen } = nativeSheets[0].config;
    const columns = Array.from({ length: column }, (_, index) =>
      Math.round((columnlen[index] + 1) * zoom),
    );
    const rows = Array.from({ length: row }, (_, index) =>
      Math.round(((rowlen[index] ?? 27) + 1) * zoom),
    );

    return {
      x: columns.reduce((total, width) => total + width, 0) + (columnlen[column] * zoom) / 2,
      y: rows.reduce((total, height) => total + height, 0) + ((rowlen[row] ?? 27) * zoom) / 2,
    };
  }

  async function assertAmountEditor(view, zoom) {
    const editor = await openWorkbookCellEditor(page, cellPoint(2, 2, zoom));
    await expect(editor).toBeFocused();
    await expect(editor).toHaveText("1200");
    const geometry = await readWorkbookInlineEditor(editor);
    expect(geometry.frameOutline).toBe("solid");
    expect(geometry.fieldOutline).toBe("none");
    expect(geometry.markerVisibility).toBe("hidden");
    expect(geometry.alignment).toBe("right");
    expect(geometry.centerOffset).toBeLessThan(1.5);
    expect(Math.abs(geometry.frameHeight - geometry.selectedHeight)).toBeLessThanOrEqual(3);
    expect(Math.abs(geometry.frameWidth - geometry.selectedWidth)).toBeLessThanOrEqual(3);
    expect(Math.abs(geometry.fieldHeight - geometry.frameHeight)).toBeLessThanOrEqual(3);
    await screenshot(page, testInfo, "inline-amount-" + view);
    await observe(testInfo, "inline-editor-" + view, geometry);
    await editor.press("Escape");
    await expect(editor).not.toBeFocused();
    await expect(formulaBar(page)).toHaveText("1200");
  }

  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    await openWorkbook(page, studio, ledgerTitle);
    await assertAmountEditor(colorScheme + "-100", 1);

    const formula = await openWorkbookCellEditor(page, cellPoint(2, 4, 1));
    await expect(formula).toHaveText("=E2+D3-C3");
    await formula.press("Escape");

    const description = await openWorkbookCellEditor(page, cellPoint(7, 0, 1));
    const styled = await readWorkbookInlineEditor(description);
    expect(styled.font).toContain("Courier New");
    expect(styled.scrollHeight).toBeGreaterThanOrEqual(styled.clientHeight);
    await expect(description).toHaveText(longText);
    await description.press("Escape");

    await button(page, "放大").click();
    await expect(page.getByText("110%", { exact: true })).toBeVisible();
    await assertAmountEditor(colorScheme + "-110", 1.1);
  }

  const amount = await studio.readWorkbookRange(workbook.workbookId, sheetId, {
    rowOffset: 1,
    rowLimit: 1,
  });
  expect(amount.rows[0].values[2]).toBe(1200);
});

test("[WB-WORKBOOK-15] 边框点线与虚线的 SVG 画线在明暗主题下清晰可辨", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["dark", "light"]) {
    const title = ledgerTitle + " · 边框 " + theme;
    await studio.seedWorkbook({ title, sheets: ledgerSheets() });
    await page.emulateMedia({ colorScheme: theme });
    await openWorkbook(page, studio, title);
    await selectCells(page, "B6");
    await openFormatTools(page);
    await button(page, "边框: 下拉菜单").click();
    const controls = workbookBorderControls(page);
    await controls.style.hover({ position: { x: 1, y: 1 } });
    const dotted = controls.sample("2,5");
    const dashed = controls.sample("5,5");
    const measurements = [
      await readBorderSample(controls, dotted, [2, 5], theme + " · 点线普通"),
      await readBorderSample(controls, dashed, [5, 5], theme + " · 虚线普通"),
    ];
    await screenshot(page, testInfo, "border-samples-" + theme);

    for (const [sample, dasharray] of [
      [dotted, [2, 5]],
      [dashed, [5, 5]],
    ]) {
      await sample.hover();
      const paint = await readBorderSample(controls, sample, dasharray, theme + " · 悬停");
      expect(paint.hovered).toBe(true);
      measurements.push(paint);
    }
    await controls.style.hover({ position: { x: 1, y: 1 } });
    await page.keyboard.press("Tab");
    await dashed.focus();
    const focused = await readBorderSample(controls, dashed, [5, 5], theme + " · 键盘焦点");
    expect(focused).toMatchObject({ focused: true, focusVisible: true, hovered: false });
    measurements.push(focused);
    await screenshot(page, testInfo, "border-focused-" + theme);

    await dashed.click();
    measurements.push(
      await readBorderSample(controls, controls.preview, [5, 5], theme + " · 线型预览"),
    );
    await controls.color.hover({ position: { x: 1, y: 1 } });
    await controls.colorChoice.click();
    const swatch = await readWorkbookControlPaint(controls.swatch);
    expect(swatch.background).toEqual([180, 95, 6]);
    await observe(testInfo, "border-actual-svg-" + theme, {
      measurements,
      swatch: swatch.background,
    });
  }
});

async function verifyToolbarGlyph(page, control, state) {
  const paint = await sampleWorkbookToolbarGlyph(page, control);
  expect(paint).toMatchObject(state);
  expect(paint.contrast).toBeGreaterThanOrEqual(4.5);
  expect(paint.contrastingPixels).toBeGreaterThanOrEqual(5);
  return paint;
}

async function verifyFormatToggle(page, label) {
  const control = button(page, label);
  const plain = await verifyToolbarGlyph(page, control, { pressed: "false", hovered: false });
  await control.click();
  await expect(control).toHaveAttribute("aria-pressed", "true");
  const hovered = await verifyToolbarGlyph(page, control, { pressed: "true", hovered: true });
  await restWorkbookPointer(page);
  const selected = await verifyToolbarGlyph(page, control, { pressed: "true", hovered: false });
  expect(selected.background).not.toBe(plain.background);
  await button(page, "更多").focus();
  await page.keyboard.press("Tab");
  await control.focus();
  const focused = await verifyToolbarGlyph(page, control, { pressed: "true", focused: true });
  await control.press("Enter");
  await expect(control).toHaveAttribute("aria-pressed", "false");
  return { label, plain, selected, hovered, focused };
}

async function verifyHeaderColors(page, studio, workbook) {
  const { workbookId, sheets } = workbook;
  const readStyle = () => studio.readWorkbookCellStyle(workbookId, sheets[0].sheetId, 0, 0);
  await selectCells(page, "A1");
  const initial = await readStyle();
  expect(initial).toMatchObject({ bg: "#2b5352", fc: "#ffffff", bl: 1 });
  await button(page, "粗体 (Ctrl+B)").click();
  await expect.poll(readStyle).toMatchObject({ bg: initial.bg, fc: initial.fc, bl: 0 });
  await openFormatTools(page);
  await button(page, "斜体 (Ctrl+I)").click();
  await expect.poll(readStyle).toMatchObject({ bg: initial.bg, fc: initial.fc, bl: 0, it: 1 });
}

test("[WB-WORKBOOK-17] 加粗斜体下划线和展开控件的真实图标在明暗主题都清晰", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["dark", "light"]) {
    const title = ledgerTitle + " · 工具状态 " + theme;
    const workbook = await studio.seedWorkbook({
      title,
      sheets: ledgerSheets(),
      nativeSheets: ledgerSheetPresentation(),
    });
    await page.emulateMedia({ colorScheme: theme });
    await openWorkbook(page, studio, title);
    await selectCells(page, "D8");
    await restWorkbookPointer(page);
    const measurements = [await verifyFormatToggle(page, "粗体 (Ctrl+B)")];
    await openFormatTools(page);
    for (const label of ["斜体 (Ctrl+I)", "下划线"]) {
      await restWorkbookPointer(page);
      measurements.push(await verifyFormatToggle(page, label));
    }
    await closeFormatTools(page);
    await verifyHeaderColors(page, studio, workbook);
    const arrow = button(page, "边框: 下拉菜单");
    await expect(arrow).toHaveAttribute("aria-expanded", "false");
    await arrow.click();
    await expect(arrow).toHaveAttribute("aria-expanded", "true");
    const expanded = await verifyToolbarGlyph(page, arrow, { hovered: true });
    await screenshot(page, testInfo, "toolbar-expanded-" + theme);
    await clickLedgerCell(page, 1, 1);
    await expect(button(page, "更多")).toHaveAttribute("aria-expanded", "false");
    await openFormatTools(page);
    await expect(arrow).toHaveAttribute("aria-expanded", "false");
    await closeFormatTools(page);
    await button(page, "粗体 (Ctrl+B)").click();
    await restWorkbookPointer(page);
    await screenshot(page, testInfo, "toolbar-bold-active-" + theme);
    await observe(testInfo, "toolbar-real-pixels-" + theme, { measurements, expanded });
  }
});

test("[WB-WORKBOOK-20] 工作台卡片随保存版更新并显示空工作表", async ({ page, studio }, info) => {
  const title = "运维账本";
  const emptyTitle = "空白工作簿";
  const seeded = await studio.seedWorkbook({
    title,
    sheets: [ledgerSheet("本月款项", ["摘要", "人民币"], [["设备预付款", 300]])],
  });
  await studio.seedWorkbook({ title: emptyTitle, sheets: [] });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(studio.url);
  await button(page, "切换为卡片视图").click();

  const card = workbookCard(page, title);
  await expect(card).toBeVisible();
  await screenshot(page, info, "workbook-preview-light");
  await expect(card.getByText("本月款项", { exact: true })).toBeVisible();
  await expect(card.getByText("人民币", { exact: true })).toBeVisible();
  await expect(card.getByText("设备预付款", { exact: true })).toBeVisible();
  await expect(workbookCard(page, emptyTitle).getByText("暂无数据", { exact: true })).toBeVisible();

  await card.click();
  await enterCell(page, "A2", "设备货款已核对");
  await expect
    .poll(async () => {
      const { rows } = await studio.readWorkbookRange(seeded.workbookId, seeded.sheets[0].sheetId, {
        address: "A2",
      });

      return rows[0]?.values[0];
    })
    .toBe("设备货款已核对");
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "返回工作台", exact: true }).click();
  await expect(card.getByText("设备货款已核对", { exact: true })).toBeVisible();

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(card.getByText("设备货款已核对", { exact: true })).toBeVisible();
  await expect(card.getByText("设备预付款", { exact: true })).toHaveCount(0);
  await screenshot(page, info, "workbook-preview-dark");
});

test("[WB-WORKBOOK-38] 全部替换后旧查找结果消失，仅修改匹配的单元格", async ({
  page,
  studio,
}, testInfo) => {
  const title = "匹配和替换";
  const book = await studio.seedWorkbook({
    title,
    sheets: [
      ledgerSheet("首表", ["编号"], [["abc"], ["ABC"], ["abc-2"], ["abc"], ["xABCx"]]),
      ledgerSheet("对照", ["编号"], [["abc"]]),
    ],
  });
  const read = async (sheet) => {
    const range = await studio.readWorkbookRange(book.workbookId, book.sheets[sheet].sheetId);
    return range.rows.map(({ values }) => values[0]);
  };
  await openWorkbook(page, studio, title);
  await selectCells(page, "A2");
  await button(page, "查找和替换").click();
  const { panel, results } = workbookFindControls(page);
  await panel.getByText("替换", { exact: true }).first().click();
  await panel.getByRole("textbox").first().fill("abc");
  await panel.getByRole("textbox").nth(1).fill("DONE");
  await panel.getByRole("checkbox").nth(1).check();
  await panel.getByRole("checkbox").nth(2).check();
  await panel.getByText("查找全部", { exact: true }).click();
  await expect(results).toHaveCount(2);
  await expect(results.nth(0)).toContainText("A2");
  await expect(results.nth(1)).toContainText("A5");
  await screenshot(page, testInfo, "find-all-results");
  await panel.getByText("全部替换", { exact: true }).click();
  await page.getByText(/确\s*定/u, { exact: true }).click();
  await expect(results).toHaveCount(0);
  await screenshot(page, testInfo, "replace-results-cleared");
  await panel.getByText("关闭", { exact: true }).click();
  await expect.poll(() => read(0)).toEqual(["DONE", "ABC", "abc-2", "DONE", "xABCx"]);
  await expect.poll(() => read(1)).toEqual(["abc"]);
  await page.reload();
  await selectCells(page, "A2");
  await expect(formulaBar(page)).toHaveText("DONE");
  await screenshot(page, testInfo, "replace-reopened");
});

test("[WB-WORKBOOK-39] 按填充色和字体色筛选并保存，点击色块时菜单保持打开", async ({
  page,
  studio,
}, testInfo) => {
  const title = "分类颜色";
  const nativeSheets = ledgerSheetPresentation();
  for (const cell of nativeSheets[0].celldata) {
    if (cell.c !== 1 || cell.r < 1 || cell.r > 7) {
      continue;
    }

    const income = [1, 4, 7].includes(cell.r);
    cell.v.bg = income ? "#ffdd99" : "#abdbff";
    cell.v.fc = income ? "#900900" : "#205bbe";
  }
  const book = await studio.seedWorkbook({ title, sheets: ledgerSheets(), nativeSheets });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const colors = workbookColorFilterControls(page, 1);
  const { filter, menu, submenu } = colors;
  const previous = await read();

  await openWorkbook(page, studio, title);
  for (const [index, name] of ["fill", "font"].entries()) {
    await selectCells(page, "A1:E8");
    await button(page, "排序和筛选: 下拉菜单").click();
    await page.getByText("筛选", { exact: true }).click();
    await filter.click();
    await colors.openColorMenu();
    await expect(submenu).toBeVisible();
    const { checkbox, swatch } = colors.colorGroup(index);
    await expect(checkbox).toBeChecked();
    if (name === "fill") {
      await checkbox.click();
    } else {
      await swatch.click();
    }
    await expect(submenu).toBeVisible();
    await expect(checkbox).not.toBeChecked();
    await screenshot(page, testInfo, name + "-color-menu");
    const revision = (await read()).revision;
    await submenu.getByText(/确\s*认/u, { exact: true }).click();
    await expect(menu).toBeHidden();
    await expect.poll(async () => (await read()).revision).not.toBe(revision);
    expect((await read()).rows).toEqual(previous.rows);
    await page.reload();
    await filter.click();
    const expense = colors.valueItem("支出");
    await expect(expense.getByRole("checkbox")).not.toBeChecked();
    await screenshot(page, testInfo, name + "-color-filter-reopened");
    if (index === 0) {
      await colors.clear.click();
      await expect(menu).toBeHidden();
      await expect(filter).toBeHidden();
    }
  }
});

test("[WB-WORKBOOK-40] 右键输入行高列宽后回车提交，点击外部仍可取消", async ({
  page,
  studio,
}, testInfo) => {
  const title = "单元格尺寸";
  const book = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const previous = await read();
  await openWorkbook(page, studio, title);
  for (const [name, value] of [
    ["height", "60"],
    ["width", "203"],
  ]) {
    const field = page.getByRole("spinbutton");
    const openSizeMenu = () => openWorkbookSizeMenu(page, name);
    await openSizeMenu();
    await field.fill(value);
    const revision = (await read()).revision;
    await field.press("Enter");
    await expect(field).toBeHidden();
    await expect.poll(async () => (await read()).revision).not.toBe(revision);
    await page.reload();
    await openSizeMenu();
    await expect(field).toHaveValue(value);
    await screenshot(page, testInfo, name + "-saved-on-enter");
    await field.fill("100");
    await page.mouse.click(1000, 600);
    await expect(field).toBeHidden();
    await openSizeMenu();
    await expect(field).toHaveValue(value);
    await field.fill("1e2");

    const exponentRevision = (await read()).revision;
    if (name === "height") {
      await field.press("Enter");
    } else {
      await page.getByText(/列宽/u).click({ position: { x: 5, y: 8 } });
    }

    await expect(field).toBeHidden();
    await expect.poll(async () => (await read()).revision).not.toBe(exponentRevision);
    await page.reload();
    await openSizeMenu();
    await expect(field).toHaveValue("100");
    await screenshot(page, testInfo, name + "-saved-exponent-input");
    await page.keyboard.press("Escape");
  }
  expect((await read()).rows).toEqual(previous.rows);
});

test("[WB-WORKBOOK-41] 斜体快捷键与万元精度正确，自定义格式可从箭头打开", async ({
  page,
  studio,
}, testInfo) => {
  const title = "格式和快捷键";
  const book = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const sheetId = book.sheets[0].sheetId;
  const readStyle = () => studio.readWorkbookCellStyle(book.workbookId, sheetId, 1, 3);
  await openWorkbook(page, studio, title);
  await selectCells(page, "D2");
  await page.keyboard.press("ControlOrMeta+i");
  await expect.poll(async () => (await readStyle()).it).toBe(1);
  await page.reload();
  await selectCells(page, "D2");
  await expect.poll(async () => (await readStyle()).it).toBe(1);
  await page.keyboard.press("ControlOrMeta+i");
  await expect.poll(async () => (await readStyle()).it).toBe(0);
  await enterCell(page, "D2", "22500.55");
  await selectCells(page, "D2");
  const openFormat = async () => {
    const dropdown = button(page, "格式: 下拉菜单");
    if (!(await dropdown.isVisible())) {
      await button(page, "更多").click();
    }
    await dropdown.click();
  };

  for (const [format, fa] of [
    ["万元", "w"],
    ["万元2位小数", "w0.00"],
  ]) {
    await openFormat();
    await page.getByText(format, { exact: true }).last().click();
    await expect.poll(async () => (await readStyle()).ct.fa).toBe(fa);
    await page.reload();
    await selectCells(page, "D2");
    await expect(page.getByRole("alert").filter({ hasText: /D\. 2 2万2500\.55$/u })).toBeAttached();
    await expect(formulaBar(page)).toHaveText("22500.55");
    await screenshot(page, testInfo, fa === "w" ? "wan-exact" : "wan-two-decimal");
  }

  for (const [name, mode] of [
    ["更多货币格式", "pointer"],
    ["更多数字格式", "keyboard"],
  ]) {
    await openFormat();
    const { entry, arrow, submenu, dialog } = workbookCustomFormatControls(page);
    if (mode === "pointer") {
      await arrow.click();
    } else {
      await entry.focus();
      await entry.press("Enter");
    }
    await expect(submenu).toBeVisible();
    await screenshot(page, testInfo, mode + "-custom-format-menu");
    const option = submenu.getByText(name, { exact: true });
    if (mode === "pointer") {
      await option.click();
    } else {
      await option.focus();
      await option.press("Enter");
    }
    await expect(dialog).toBeVisible();
    await screenshot(page, testInfo, mode + "-custom-format-dialog");
    await dialog.getByText(/取\s*消/u, { exact: true }).click();
    await expect(dialog).toBeHidden();
  }
});

test("[WB-WORKBOOK-42] 数据验证确认和删除拒绝非法范围并保留输入", async ({
  page,
  studio,
}, testInfo) => {
  const title = "数据验证范围";
  const book = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const before = await read();
  await openWorkbook(page, studio, title);
  await selectCells(page, "B2");
  await button(page, "数据验证").click();
  const dialog = workbookValidationDialog(page);
  const range = dialog.getByRole("textbox").first();
  const options = dialog.getByRole("textbox").nth(1);
  const confirm = dialog.getByText(/确\s*定/u, { exact: true });
  const remove = dialog.getByText("删除验证", { exact: true });
  const cancel = dialog.getByText(/取\s*消/u, { exact: true });
  const error = dialog.getByRole("alert");

  await expect(options).toHaveValue("收入,支出");
  for (const [invalid, action] of [
    ["A1:DY1", confirm],
    ["B1:B10002", remove],
    ["A1:NaN", confirm],
    ["A1:B2:C3", remove],
    ["A0", confirm],
  ]) {
    await range.fill(invalid);
    await action.click();
    await expect(error).toContainText("单元格范围格式错误");
    await expect(range).toHaveValue(invalid);
    expect(await read()).toEqual(before);
  }
  await screenshot(page, testInfo, "invalid-range-retained");
  await cancel.click();
  await page.reload();
  await selectCells(page, "B2");
  await button(page, "数据验证").click();
  await expect(options).toHaveValue("收入,支出");
  expect(await read()).toEqual(before);
  await range.fill("DX10001");
  await expect(error).toHaveCount(0);
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await read()).revision).not.toBe(before.revision);
  const applied = await read();
  await page.reload();
  await button(page, "数据验证").click();
  await range.fill("DX10001");
  await remove.click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await read()).revision).not.toBe(applied.revision);
  expect((await read()).rows).toEqual(before.rows);
});

test("[WB-WORKBOOK-43] 空复选框和下拉验证警告后保留已保存金额与规则", async ({
  page,
  studio,
}, testInfo) => {
  const title = "无效验证不能改账";
  const book = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const read = () => studio.readWorkbookRange(book.workbookId, book.sheets[0].sheetId);
  const before = await read();
  const dialog = workbookValidationDialog(page);
  const condition = dialog.getByRole("combobox").first();
  const confirm = dialog.getByText(/确\s*定/u, { exact: true });
  await openWorkbook(page, studio, title);
  for (const [kind, label, warning] of [
    ["dropdown", "下拉列表", "下拉列表选项不可为空"],
    ["checkbox", "复选框", "复选框内容不可为空"],
  ]) {
    await selectCells(page, "D2");
    await button(page, "数据验证").click();
    await condition.selectOption({ label });
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(warning, { exact: true })).toBeVisible();
    await screenshot(page, testInfo, kind + "-invalid-warning");
    await page.getByText(/确\s*定/u, { exact: true }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    expect(await read()).toEqual(before);
    await page.reload();
    await selectCells(page, "D2");
    await expect(formulaBar(page)).toHaveText("8000");
    expect(await read()).toEqual(before);
  }

  await selectCells(page, "B2");
  await button(page, "数据验证").click();
  await expect(dialog.getByRole("textbox").nth(1)).toHaveValue("收入,支出");
  await dialog.getByText(/取\s*消/u, { exact: true }).click();

  await selectCells(page, "I4");
  await button(page, "数据验证").click();
  await condition.selectOption({ label: "复选框" });
  const firstOption = dialog.getByRole("textbox").nth(1);
  const lastOption = dialog.getByRole("textbox").nth(2);
  await firstOption.fill("已签");
  await lastOption.fill("未签");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await read()).revision).not.toBe(before.revision);
  await page.reload();
  await selectCells(page, "I4");
  await button(page, "数据验证").click();
  await expect(firstOption).toHaveValue("已签");
  await expect(lastOption).toHaveValue("未签");
  await screenshot(page, testInfo, "valid-checkbox-reopened");
  await dialog.getByText(/取\s*消/u, { exact: true }).click();
  expect((await read()).rows[0].values[3]).toBe(8000);
});
