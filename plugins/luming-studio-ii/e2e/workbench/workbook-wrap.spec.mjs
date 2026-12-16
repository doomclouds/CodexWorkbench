import {
  expect,
  ledgerSheet,
  observe,
  readWorkbookWrapPaint,
  screenshot,
  test,
  widenSelectedCellColumn,
} from "../support/studio.mjs";

const title = "通讯协议解析约定";
const lastLine = "结束";
const longText =
  "请求序号从零到二百五十五循环，设备答复必须原样带回该序号。遇到重试仍使用原序号。\n" + lastLine;
const fixedText = "请求有固定行高时，仍需保持用户手动编辑的行高。\n第二行\n第三行\n固定高度";
const shortText = "返回序号";
const typedLongText =
  "联调时按报文序号核对请求和答复，所有重试使用同一序号，以免设备把重试识别成新的采集任务。";
const fixedHeight = 38;
const widthTestFloor = 55;
const widthTestText = "为保持联调记录可读，按设备原样记录响应中的全部字段。";
const columns = ["序号", "字段", "请求", "应答", "解析约定", "示例"];

function formulaEditor(page) {
  return page.getByRole("textbox", { name: /^(公式栏|当前单元格输入)$/u });
}

async function selectCell(page, address) {
  const box = page.getByRole("textbox", { name: "名称框", exact: true });
  await box.click();
  await box.press("ControlOrMeta+a");
  await page.keyboard.insertText(address);
  await box.press("Enter");
  await expect(box).toHaveValue(address);
}

async function openWorkbook(page, studio) {
  await page.goto(studio.url);
  await page.getByRole("button", { name: "打开表格工作簿：" + title, exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

async function seedBook(studio) {
  const sheets = [
    ledgerSheet("通信协议", columns, [
      ["1", "预写数据", "", "", longText, ""],
      ["2", "菜单换行", "", "", longText, ""],
      ["3", "手工行高", "", "", fixedText, ""],
      ["4", "普通行", "", "", shortText, ""],
      ["5", "末行对照", "", "", lastLine, ""],
      ["6", "宽列对照", "", "", widthTestText, ""],
    ]),
  ];
  const styles = [2, 0, 2, 0, 0, 2].map((tb, index) => ({
    r: index + 1,
    c: 4,
    v: { tb, ff: "Arial", fs: 11, vt: 1, fc: "#a81664", bg: "#ffffff" },
  }));

  return studio.seedWorkbook({
    title,
    sheets,
    nativeSheets: [
      {
        celldata: styles,
        config: {
          columnlen: { 0: 62, 1: 112, 2: 90, 3: 90, 4: 116, 5: 90 },
          rowlen: { 3: fixedHeight, 6: widthTestFloor },
          customHeight: { 3: 1, 6: 1 },
        },
      },
    ],
  });
}

async function recordCell(page, info, checkpoint) {
  const paint = await readWorkbookWrapPaint(page);
  await observe(info, checkpoint, paint);
  await screenshot(page, info, checkpoint);
  return paint;
}

async function expectWrapped(page, base, witness) {
  await expect
    .poll(async () => {
      const paint = await readWorkbookWrapPaint(page);
      const last = paint.ink.at(-1);
      const finalLineWidth = last ? last.right - last.left : 0;
      return {
        grew: paint.height > base + 25,
        lines: paint.ink.length >= 3,
        lastLineVisible: last?.last > base + 12,
        lastLineMatchesWitness: Math.abs(finalLineWidth - (witness.right - witness.left)) <= 2,
      };
    })
    .toEqual({ grew: true, lines: true, lastLineVisible: true, lastLineMatchesWitness: true });
}

async function baseline(page) {
  await selectCell(page, "E5");
  const normal = await readWorkbookWrapPaint(page);
  await selectCell(page, "E6");
  const [witness] = (await readWorkbookWrapPaint(page)).ink;
  expect(witness).toBeDefined();
  return { normal, witness };
}

async function chooseWrapping(page, label) {
  const more = page.getByRole("button", { name: "更多", exact: true });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "文本换行:", exact: true }).click();
  await page.getByText(label, { exact: true }).click();
}

test("[WB-WORKBOOK-23] Agent 保存的 E 列长文本打开即显示最后一行", async ({
  page,
  studio,
}, info) => {
  await seedBook(studio);
  await openWorkbook(page, studio);
  const { normal, witness } = await baseline(page);
  await selectCell(page, "E2");
  await recordCell(page, info, "seeded-wrap");
  await expectWrapped(page, normal.height, witness);
});

test("[WB-WORKBOOK-23] 工具栏换行和内容编辑随列宽调整行高并保存", async ({
  page,
  studio,
}, info) => {
  const book = await seedBook(studio);
  const { sheetId } = book.sheets[0];
  await openWorkbook(page, studio);
  const { normal, witness } = await baseline(page);

  await test.step("普通行通过工具栏换行，放宽列后行高回缩", async () => {
    await selectCell(page, "E3");
    expect((await readWorkbookWrapPaint(page)).height).toBeCloseTo(normal.height, 0);
    await chooseWrapping(page, "自动换行");
    await recordCell(page, info, "toolbar-command");
    await expectWrapped(page, normal.height, witness);
    const narrow = await recordCell(page, info, "toolbar-wrap");
    await widenSelectedCellColumn(page, 140);
    await expect
      .poll(async () => {
        const paint = await readWorkbookWrapPaint(page);
        return paint.width > narrow.width + 100 && paint.height < narrow.height;
      })
      .toBe(true);
    const wide = await recordCell(page, info, "wider-column");
    await expect(page.getByRole("status")).toContainText("已保存");
    await openWorkbook(page, studio);
    await selectCell(page, "E3");
    const reopened = await recordCell(page, info, "reopened-column");
    expect(reopened.width).toBeCloseTo(wide.width, 0);
    expect(reopened.height).toBeCloseTo(wide.height, 0);
    expect(reopened.ink).toEqual(wide.ink);
  });

  await test.step("短文替换长文后回到普通行高，值能从服务端读回", async () => {
    const editor = formulaEditor(page);
    await editor.fill(shortText);
    await editor.press("Enter");
    await expect
      .poll(async () => {
        const range = await studio.readWorkbookRange(book.workbookId, sheetId, {
          rowOffset: 1,
          rowLimit: 1,
        });

        return range.rows[0]?.values[4];
      })
      .toBe(shortText);
    await selectCell(page, "E3");
    const shortened = await recordCell(page, info, "shortened-wrap");
    expect(shortened.height).toBeCloseTo(normal.height, 0);
  });

  await test.step("直接录入超长内容后重新扩高", async () => {
    const editor = formulaEditor(page);
    await editor.fill(typedLongText);
    await editor.press("Enter");
    await expect
      .poll(async () => {
        const range = await studio.readWorkbookRange(book.workbookId, sheetId, {
          rowOffset: 1,
          rowLimit: 1,
        });

        return range.rows[0]?.values[4];
      })
      .toBe(typedLongText);
    await selectCell(page, "E3");
    await expect
      .poll(async () => (await readWorkbookWrapPaint(page)).height)
      .toBeGreaterThan(normal.height + 12);
    await recordCell(page, info, "typed-long-text");
  });
});

test("[WB-WORKBOOK-23] 手工指定的行高是换行的下限，长文本仍会完整显示", async ({
  page,
  studio,
}, info) => {
  const book = await seedBook(studio);
  const { sheetId } = book.sheets[0];
  await openWorkbook(page, studio);
  await selectCell(page, "E7");
  const fixed = await recordCell(page, info, "manual-height");
  expect(fixed.height).toBeGreaterThan(widthTestFloor + 10);
  expect(fixed.ink.length).toBeGreaterThanOrEqual(3);
  await widenSelectedCellColumn(page, 140);
  await expect
    .poll(async () => {
      const paint = await readWorkbookWrapPaint(page);
      return paint.width > fixed.width + 100 && Math.abs(paint.height - widthTestFloor) <= 3;
    })
    .toBe(true);
  const widened = await recordCell(page, info, "manual-height-wide");

  await selectCell(page, "E4");
  const long = await recordCell(page, info, "manual-height-long");
  expect(long.height).toBeGreaterThan(fixedHeight + 25);
  await chooseWrapping(page, "截断");
  await expect
    .poll(async () => Math.abs((await readWorkbookWrapPaint(page)).height - fixedHeight))
    .toBeLessThanOrEqual(3);
  const clipped = await recordCell(page, info, "manual-height-disabled-wrap");
  await chooseWrapping(page, "自动换行");
  await expect
    .poll(async () => (await readWorkbookWrapPaint(page)).height)
    .toBeGreaterThan(fixedHeight + 25);
  const editor = formulaEditor(page);
  await editor.fill(shortText);
  await editor.press("Enter");
  await expect
    .poll(async () => {
      const range = await studio.readWorkbookRange(book.workbookId, sheetId, {
        rowOffset: 2,
        rowLimit: 1,
      });

      return range.rows[0]?.values[4];
    })
    .toBe(shortText);
  await selectCell(page, "E4");
  const short = await recordCell(page, info, "manual-height-shortened");
  expect(short.height).toBeCloseTo(clipped.height, 0);
  await expect(page.getByRole("status")).toContainText("已保存");
  await openWorkbook(page, studio);
  await selectCell(page, "E4");
  const reopened = await recordCell(page, info, "manual-height-reopened");
  expect(reopened.height).toBeCloseTo(clipped.height, 0);
  expect(reopened.width).toBeCloseTo(widened.width, 0);
});
