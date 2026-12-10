import {
  expect,
  holdWorkbookWriteReply,
  ledgerSheets,
  screenshot,
  test,
} from "../support/studio.mjs";

function workbookCard(page, title) {
  return page.getByRole("button", { name: "打开表格工作簿：" + title, exact: true });
}

function titleField(page) {
  return page.getByRole("textbox", { name: "作品名称", exact: true });
}

async function fillTitle(page, title) {
  const field = titleField(page);
  await field.click();
  await field.press("ControlOrMeta+a");
  await page.keyboard.insertText(title);
  await expect(field).toHaveValue(title);
  return field;
}

async function rename(page, title) {
  await (await fillTitle(page, title)).press("Enter");
  await expect(titleField(page)).toHaveAttribute("title", title);
}

async function editAmount(page, value) {
  const nameBox = page.getByRole("textbox", { name: "名称框", exact: true });
  await nameBox.click();
  await nameBox.press("ControlOrMeta+a");
  await page.keyboard.insertText("D8");
  await nameBox.press("Enter");
  await expect(nameBox).toHaveValue("D8");
  const formula = page.getByRole("textbox", { name: "当前单元格输入", exact: true });
  await formula.fill(value);
  await formula.press("Enter");
}

test("[WB-WORKBOOK-18] 工作簿中文标题可编辑并可取消，单元格和标题并发保存各自版本", async ({
  page,
  studio,
}, testInfo) => {
  const initial = "项目收支明细";
  const first = "十二月项目收支台账";
  const second = "十二月项目收支台账终稿";
  const workbook = await studio.seedWorkbook({ title: initial, sheets: ledgerSheets() });
  await page.goto(studio.url);
  await workbookCard(page, initial).click();
  await expect(titleField(page)).toBeEditable();
  const cells = await holdWorkbookWriteReply(page, studio, "UpdateWorkbook");
  await editAmount(page, "2600");
  await cells.committed;

  try {
    await rename(page, first);
  } finally {
    await cells.release();
  }
  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
  await expect(titleField(page)).toHaveValue(first);

  const entry = await holdWorkbookWriteReply(page, studio, "ManageWorkbook");
  await (await fillTitle(page, second)).press("Enter");
  await entry.committed;
  try {
    await editAmount(page, "3200");
    const readAmount = async () => {
      const range = await studio.readWorkbookRange(
        workbook.workbookId,
        workbook.sheets[0].sheetId,
        {
          rowOffset: 6,
          rowLimit: 1,
        },
      );

      return range.rows[0]?.values[3];
    };
    await expect.poll(readAmount).toBe(3200);
  } finally {
    await entry.release();
  }
  await expect(titleField(page)).toHaveAttribute("title", second);
  await expect(page.getByRole("status").getByText("已保存", { exact: true })).toBeVisible();
  await (await fillTitle(page, "取消这次标题修改")).press("Escape");
  await expect(titleField(page)).toHaveValue(second);
  await screenshot(page, testInfo, "workbook-title-saved");

  await page.getByRole("button", { name: /返回/u }).first().click();
  await workbookCard(page, second).click();
  await expect(titleField(page)).toHaveValue(second);
  await page.reload();
  await expect(titleField(page)).toHaveValue(second);
  const row = await studio.readWorkbookRange(workbook.workbookId, workbook.sheets[0].sheetId, {
    rowOffset: 6,
    rowLimit: 1,
  });
  expect(row.rows[0]?.values[3]).toBe(3200);

  const last = "返回时保存的中文标题";
  const beforeBack = await holdWorkbookWriteReply(page, studio, "ManageWorkbook");
  await fillTitle(page, last);
  await page.getByRole("button", { name: /返回/u }).first().click();
  await beforeBack.committed;
  try {
    await expect(page.getByRole("dialog", { name: "工作簿正在保存", exact: true })).toBeVisible();
  } finally {
    await beforeBack.release();
  }
  await expect(workbookCard(page, last)).toBeVisible();
});
