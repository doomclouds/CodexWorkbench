import {
  clickLedgerCell,
  dragLedgerCells,
  expect,
  hoverLedgerCell,
  hoverSelectedWorkbookCell,
  ledgerSheetPresentation,
  ledgerSheets,
  observe,
  openLedgerContextMenu,
  openWorkbenchMcpHost,
  prepareWorkbookContextClipboard,
  readWorkbookContextFocus,
  readWorkbookContextFeedback,
  readWorkbookContextPlacement,
  screenshot,
  test,
} from "../support/studio.mjs";

const title = "项目收支明细";
const request = "把验收尾款改成 2,500 元，并核对期末余额。";
const workTitle = "备注";
const submit = "附加到草稿";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const composer = (scope) => scope.getByRole("dialog", { name: "附加表格上下文", exact: true });
const addressBox = (scope) => scope.getByRole("textbox", { name: "名称框", exact: true });
const instructionInput = (dialog) => dialog.getByRole("textbox", { name: "修改指令", exact: true });

async function enterSelection(scope) {
  const trigger = button(scope, workTitle);
  await expect(trigger).toHaveCount(1);
  await expect(button(scope, "备注列表")).toHaveCount(0);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-pressed", "true");
  await expect(composer(scope)).toBeHidden();
}

async function expectAnchored(page, scope, info, address, tag) {
  const dialog = composer(scope);
  await expect(dialog).toContainText(address);
  await expect(instructionInput(dialog)).toBeFocused();
  await expect(instructionInput(dialog)).toHaveAttribute("placeholder", "输入修改要求…");
  const geometry = await readWorkbookContextPlacement(page, dialog, scope);
  await observe(info, tag, geometry);
  expect(geometry).toMatchObject({ inside: true, modal: false, overlaps: false });
  expect(geometry.gap).toBeLessThanOrEqual(24);
  if (address === "D8") {
    const { target, popover } = geometry;
    expect(popover.height).toBeLessThanOrEqual(48);
    expect(popover.y).toBeGreaterThanOrEqual(target.y + target.height - 1);
    expect(popover.x + popover.width / 2).toBeLessThan(target.x + target.width / 2);
  }
}

function attachment(attempt) {
  expect(attempt.params).toMatchObject({
    role: "user",
    _meta: { "openai/message": { target: "active", send: false } },
    content: [{ type: "text" }],
  });
  expect(attempt.params.content).toHaveLength(1);
  const lines = attempt.params.content[0].text.split("\n");
  expect(lines[0]).toBe("鹿鸣工作簿选区");
  return JSON.parse(lines[1]);
}

test("[WB-WORKBOOK-25] 点击或拖选工作簿后只附加当前 Codex 草稿，宿主拒绝可原地重试", async ({
  page,
  studio,
}, info) => {
  const workbook = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  await page.setViewportSize({ width: 1586, height: 992 });
  const host = await openWorkbenchMcpHost(page, studio);
  const { frame } = host;
  const dialog = composer(frame);
  const input = instructionInput(dialog);
  const workbookId = workbook.workbookId;
  const sheetId = workbook.sheets[0].sheetId;
  const revision = String(workbook.revision);
  const initial = await studio.readWorkbookRange(workbookId, sheetId, { address: "D8:E9" });
  await button(frame, "打开表格工作簿：" + title).click();
  const startingHost = await host.inspect();
  expect(startingHost.attempts).toEqual([]);

  await test.step("先进入选取，从一个实际单元格生成当前草稿", async () => {
    const trigger = button(frame, workTitle);
    const hint = frame
      .getByRole("status")
      .filter({ hasText: /点击或拖动选择单元格.*按 Esc 退出/u });
    await expect(trigger).toHaveAttribute("title", "添加备注");
    await expect(hint).toBeHidden();
    await expectWorkbookContextHover(page, frame, info);
    await expect(trigger).toHaveAttribute("title", "退出备注模式");
    await expect(hint).toBeInViewport({ ratio: 1 });
    const hintBox = await hint.boundingBox();
    const tab = frame.getByRole("tab", { name: "收支明细", exact: true });
    await expect(tab).toBeInViewport();
    expect(hintBox.y).toBeGreaterThan(page.viewportSize().height * 0.8);
    expect(hintBox.y + hintBox.height).toBeLessThanOrEqual((await tab.boundingBox()).y);
    await screenshot(page, info, "workbook-note-hint");
    await clickLedgerCell(page, 8, 4, frame);
    await expect(addressBox(frame)).toHaveValue("D8");
    await expectAnchored(page, frame, info, "D8", "workbook-context-single-position");
    await expect(hint).toBeHidden();
    const pointer = await hoverLedgerCell(page, 8, 5, frame);
    await expect
      .poll(() => readWorkbookContextFeedback(frame, pointer))
      .toMatchObject({
        label: "D8",
        outlined: true,
        coversPointer: false,
        locked: true,
      });
    await expect(input).toBeFocused();
    await input.fill(request);
    expect((await host.inspect()).attempts).toEqual([]);
    await screenshot(page, info, "workbook-context-single-host");
    await expect(button(dialog, submit)).toHaveText("");
    await expect(button(dialog, submit)).toHaveAttribute("title", submit);
    await button(dialog, submit).click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toHaveAttribute("title", "添加备注");
    const { attempts } = await host.inspect();
    expect(attempts).toHaveLength(1);
    expect(attempts[0].accepted).toBe(true);
    expect(attachment(attempts[0])).toMatchObject({
      workbookId,
      sheetId,
      revision,
      text: request,
      addresses: ["D8"],
      preview: "D8\n[2000]",
      previewTruncated: false,
      read: { action: "range", workbookId, sheetId, revision, address: "D8" },
    });
  });

  await test.step("拖选包含四个单元格，宿主拒绝后保留来源与指令，实际重试成功", async () => {
    await enterSelection(frame);
    await dragLedgerCells(page, { row: 8, column: 4 }, { row: 9, column: 5 }, frame);
    await expect(addressBox(frame)).toHaveValue("D8:E9");
    await expectAnchored(page, frame, info, "D8:E9", "workbook-context-range-position");
    const pointer = await hoverLedgerCell(page, 9, 5, frame);
    await expect
      .poll(() => readWorkbookContextFeedback(frame, pointer))
      .toMatchObject({
        label: "D8:E9",
        outlined: true,
        coversPointer: true,
        locked: true,
      });
    await input.fill(request);
    expect((await host.inspect()).attempts).toHaveLength(1);
    await host.rejectNext();
    await button(dialog, submit).click();
    await expect(dialog.getByRole("alert")).toContainText("宿主尚未确认已附加");
    await expect(dialog).toContainText("D8:E9");
    await expect(input).toHaveValue(request);
    await screenshot(page, info, "workbook-context-range-rejected");
    await button(dialog, submit).click();
    await expect(dialog).toBeHidden();
    const { attempts, contexts, requests } = await host.inspect();
    expect(attempts.map(({ accepted }) => accepted)).toEqual([true, false, true]);
    expect(contexts).toEqual(startingHost.contexts);
    const range = attachment(attempts[2]);
    expect(attachment(attempts[1])).toEqual(range);
    expect(range).toEqual({
      workbookId,
      title,
      sheetId,
      sheetName: "收支明细",
      revision,
      text: request,
      addresses: ["D8:E9"],
      preview: "D8:E9\n[2000,10400]\n[13500,10400]",
      previewTruncated: false,
      read: { action: "range", workbookId, sheetId, revision, address: "D8:E9" },
    });
    expect(
      requests.filter(({ method }) =>
        /^(Create|Update|Manage|Delete|Resolve)Workbook/u.test(method),
      ),
    ).toEqual([]);
    expect(await studio.readWorkbookRange(workbookId, sheetId, { address: "D8:E9" })).toEqual(
      initial,
    );
    await observe(info, "workbook-context-draft-host", { attempts, contexts, requests });
    await screenshot(page, info, "workbook-context-accepted-no-overlay");
  });

  await test.step("追加不相邻的选区，从右键附加两个范围和实际数值", async () => {
    await dragLedgerCells(page, { row: 2, column: 1 }, { row: 3, column: 2 }, frame);
    await page.keyboard.down("ControlOrMeta");
    try {
      await clickLedgerCell(page, 8, 4, frame);
    } finally {
      await page.keyboard.up("ControlOrMeta");
    }
    const menu = await openLedgerContextMenu(page, frame, 8, 4);
    await menu.getByText("附加选区到 Codex", { exact: true }).click();
    await expect(dialog).toContainText("A2:B3");
    await expect(dialog).toContainText("D8");
    await instructionInput(dialog).fill(request);
    await button(dialog, submit).click();
    await expect(dialog).toBeHidden();
    const { attempts, contexts } = await host.inspect();
    expect(attempts).toHaveLength(4);
    expect(attempts[3].accepted).toBe(true);
    expect(contexts).toEqual(startingHost.contexts);
    const multiple = attachment(attempts[3]);
    expect(multiple).toMatchObject({
      workbookId,
      sheetId,
      revision,
      text: request,
      addresses: ["A2:B3", "D8"],
      preview: 'A2:B3\n["项目预付款","收入"]\n["设备租赁","支出"]\n\nD8\n[2000]',
      previewTruncated: false,
      read: { action: "range", workbookId, sheetId, revision, address: "A2:B3" },
    });
    await observe(info, "workbook-context-multiple-ranges", multiple);
  });
});

async function expectWorkbookContextHover(page, scope, info) {
  await test.step("选取模式的气泡光标与单元格提示随鼠标改变", async () => {
    const inactive = await hoverLedgerCell(page, 8, 4, scope);
    const ordinary = await readWorkbookContextFeedback(scope, inactive);
    expect(ordinary).toMatchObject({ label: "", outlined: false });
    expect(ordinary.cursor).not.toMatch(/url\(/u);
    await enterSelection(scope);

    const first = await hoverLedgerCell(page, 8, 4, scope);
    await observe(
      info,
      "workbook-context-pointer-over-grid",
      await readWorkbookContextFeedback(scope, first),
    );
    await screenshot(page, info, "workbook-context-hover-d8");
    await expect
      .poll(() => readWorkbookContextFeedback(scope, first))
      .toMatchObject({
        cursor: expect.stringMatching(/url\(/u),
        canvasCursor: expect.stringMatching(/url\(/u),
        label: "D8",
        outlined: true,
        coversPointer: true,
      });
    const second = await hoverLedgerCell(page, 8, 5, scope);
    await expect
      .poll(() => readWorkbookContextFeedback(scope, second))
      .toMatchObject({
        cursor: expect.stringMatching(/url\(/u),
        canvasCursor: expect.stringMatching(/url\(/u),
        label: "E8",
        outlined: true,
        coversPointer: true,
      });
    await expect(composer(scope)).toBeHidden();
    await screenshot(page, info, "workbook-context-hover-e8");

    const frozen = await hoverLedgerCell(page, 1, 4, scope);
    await expect
      .poll(() => readWorkbookContextFeedback(scope, frozen))
      .toMatchObject({ label: "D1", outlined: true, coversPointer: true });
  });
}

test("[WB-WORKBOOK-27] 独立 Web 缺少 Codex 附加能力时保留窄屏单格和输入", async ({
  page,
  studio,
}, info) => {
  const workbook = await studio.seedWorkbook({
    title,
    sheets: ledgerSheets(),
    nativeSheets: ledgerSheetPresentation(),
  });
  const workbookId = workbook.workbookId;
  const sheetId = workbook.sheets[0].sheetId;
  const address = "A17";
  const before = await studio.readWorkbookRange(workbookId, sheetId, { address });
  await page.setViewportSize({ width: 390, height: 680 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(studio.url);
  await button(page, "打开表格工作簿：" + title).click();
  const clipboard = await prepareWorkbookContextClipboard(page, studio);
  const initialClipboard = await clipboard();
  const dialog = composer(page);
  const input = instructionInput(dialog);
  await enterSelection(page);
  await clickLedgerCell(page, 17, 1);
  await expect(addressBox(page)).toHaveValue(address);
  await expectAnchored(page, page, info, address, "workbook-context-narrow-position");
  await expect(dialog.getByRole("status")).toHaveText(
    "请在 Codex 中打开这个工作簿，再附加所选上下文。",
  );
  await input.fill(request);
  await expect(button(dialog, submit)).toBeDisabled();
  await expect(input).toHaveValue(request);
  await expect(dialog).toContainText(address);
  expect(await clipboard()).toBe(initialClipboard);
  expect(await studio.readWorkbookRange(workbookId, sheetId, { address })).toEqual(before);
  await screenshot(page, info, "workbook-context-web-unavailable");

  const annotation = button(page, workTitle);
  await input.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(annotation).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await readWorkbookContextFocus(page)).sheet).toBe(true);
  await annotation.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(request);
  await expect(dialog).toContainText(address);
  await screenshot(page, info, "workbook-context-resume");
  await button(dialog, "取消").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await readWorkbookContextFocus(page)).sheet).toBe(true);
  const pointer = await hoverLedgerCell(page, 17, 1);
  const restored = await readWorkbookContextFeedback(page, pointer);
  expect(restored).toMatchObject({ label: "", outlined: false });
  expect(restored.cursor).not.toMatch(/url\(/u);
  await page.keyboard.press("ArrowUp");
  await expect(addressBox(page)).toHaveValue("A16");
  await enterSelection(page);
  await clickLedgerCell(page, 17, 1);
  await expect(input).toHaveValue("");
  await input.press("Escape");
  await expect(annotation).toHaveAttribute("aria-pressed", "false");
  await expect(dialog).toBeHidden();
  await verifyScrolledWorkbookHover(page, info);
});

async function verifyScrolledWorkbookHover(page, info) {
  await test.step("放大并滚动后，气泡标签仍对应实际单元格", async () => {
    await button(page, "放大").click();
    await expect(page.getByText("110%", { exact: true })).toBeVisible();
    const name = addressBox(page);
    await name.fill("A36");
    await name.press("Enter");
    await expect(name).toHaveValue("A36");
    await enterSelection(page);
    const pointer = await hoverSelectedWorkbookCell(page);
    await expect
      .poll(() => readWorkbookContextFeedback(page, pointer))
      .toMatchObject({
        cursor: expect.stringMatching(/url\(/u),
        label: "A36",
        outlined: true,
        coversPointer: true,
      });
    await screenshot(page, info, "workbook-context-scrolled-110");
  });
}
