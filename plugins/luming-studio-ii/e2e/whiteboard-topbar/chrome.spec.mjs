import { controlNextCanvasSave, expect, observe, screenshot, test } from "../support/studio.mjs";

const shape = {
  id: "topbar-save-shape",
  kind: "shape",
  label: "顶栏保存形状",
  x: 100,
  y: 140,
  width: 168,
  height: 96,
};

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

function boardName(page) {
  return page.getByRole("textbox", { name: /^(?:白板|作品)名称$/u });
}

function saved(page) {
  return page.getByRole("status", { name: "已保存", exact: true });
}

function statusLayout(page, title, status) {
  const canvas = page.getByRole("region", { name: title, exact: true });
  return Promise.all(
    [boardName(page), status, button(page, "版本历史"), canvas].map((target) =>
      target.boundingBox(),
    ),
  );
}

async function openWorkbench(page, studio) {
  await button(page, studio.workbenchBackLabel).click();
  await expect(
    page.getByRole("heading", { name: studio.workbenchTitle, exact: true }),
  ).toBeVisible();
}

test("[TOPBAR-CHROME-01] 白板标题支持确认、失焦与撤销，返回工作台后能重开", async ({
  page,
  studio,
}, testInfo) => {
  const original = "顶栏标题验收";
  const confirmed = "确认后的白板标题";
  const final = "失焦保存的白板标题";
  const board = await studio.seedBasicBoard({ title: original, objects: [] });
  await page.goto(board.url);
  const name = boardName(page);
  await expect(name).toHaveValue(original);
  await expect(saved(page)).toBeVisible();

  await name.fill("放弃这次修改");
  await name.press("Escape");
  await expect(name).toHaveValue(original);
  await name.fill("   ");
  await name.press("Enter");
  await expect(name).toHaveValue(original);
  expect((await studio.readBoard(board)).title).toBe(original);

  await name.fill("  " + confirmed + "  ");
  await name.press("Enter");
  await expect.poll(async () => (await studio.readBoard(board)).title).toBe(confirmed);
  await expect(name).toHaveValue(confirmed);
  await name.fill(final);
  await name.press("Tab");
  await expect.poll(async () => (await studio.readBoard(board)).title).toBe(final);
  await expect(name).toHaveValue(final);
  await expect(saved(page)).toBeVisible();
  await screenshot(page, testInfo, "chrome-renamed-board");

  await openWorkbench(page, studio);
  await button(page, "打开白板：" + final).click();
  await expect(name).toHaveValue(final);
  await expect(saved(page)).toBeVisible();
  await observe(testInfo, "title-after-reopen", { title: final, status: "已保存" });
});

test("[TOPBAR-CHROME-02] 白板仅沿用工作台的明暗偏好，重开后保留", async ({
  page,
  studio,
}, testInfo) => {
  const title = "顶栏主题验收";
  const board = await studio.seedBasicBoard({ title, objects: [] });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(board.url);
  await expect(boardName(page)).toHaveValue(title);
  const canvas = page.getByRole("region", { name: title, exact: true });
  const selectedTool = button(page, "选择");
  const share = button(page, "分享");
  const toDark = button(page, "切换为暗色主题");
  const toLight = button(page, "切换为明亮主题");

  await expect(page.getByRole("button", { name: /^切换为.*主题$/u })).toHaveCount(0);
  await expect(canvas).toHaveCSS("background-color", "rgb(242, 242, 242)");
  await expect(saved(page)).toHaveCSS("color", "rgb(23, 112, 82)");
  await expect(selectedTool).toHaveCSS("color", "rgb(25, 24, 18)");
  await expect(selectedTool).toHaveCSS("background-color", "rgb(238, 238, 235)");
  await screenshot(page, testInfo, "chrome-light-theme-entry");
  await openWorkbench(page, studio);
  await toDark.click();
  await expect(toLight).toBeVisible();
  await button(page, "打开白板：" + title).click();
  await expect(canvas).toHaveCSS("background-color", "rgb(31, 31, 29)");
  await expect(saved(page)).toHaveCSS("color", "rgb(131, 220, 182)");
  await expect(selectedTool).toHaveCSS("color", "rgb(241, 241, 239)");
  await expect(selectedTool).toHaveCSS("background-color", "rgb(66, 66, 64)");
  await screenshot(page, testInfo, "chrome-dark-theme-entry");

  await share.click();
  const panel = page.getByRole("dialog", { name: "分享", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: /^切换为.*主题$/u })).toHaveCount(0);
  await screenshot(page, testInfo, "chrome-share-without-theme");

  await page.reload();
  await expect(canvas).toHaveCSS("background-color", "rgb(31, 31, 29)");
  await expect(page.getByRole("button", { name: /^切换为.*主题$/u })).toHaveCount(0);
  await openWorkbench(page, studio);
  await expect(toLight).toBeVisible();
  await toLight.click();
  await button(page, "打开白板：" + title).click();
  await expect(canvas).toHaveCSS("background-color", "rgb(242, 242, 242)");
  await observe(testInfo, "theme-shared-preference", { persisted: true, canvasTheme: "light" });
});

test("[TOPBAR-CHROME-05] 更多工具中的上传与插入操作沿同一列排列", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard({ title: "白板工具检查", objects: [shape] });
  await page.goto(board.url);
  const trigger = button(page, "更多工具");
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "更多工具", exact: true });
  const insert = button(panel, "表格");
  const upload = button(panel, "上传图片或视频");
  await expect(upload).toBeVisible();
  const first = await insert.boundingBox();
  const last = await upload.boundingBox();
  expect(last.x).toBeCloseTo(first.x, 0);
  expect(last.width).toBeCloseTo(first.width, 0);
  await expect(upload).toHaveCSS("justify-content", /^(?:flex|flow)-start$/u);
  await upload.hover();
  await screenshot(page, testInfo, "board-more-upload-aligned");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

async function moveAndCheckStatus(page, studio, board, testInfo, view, expectedX) {
  await expect(saved(page)).toBeVisible();
  await page.getByText(shape.label, { exact: true }).click();
  const hold = await controlNextCanvasSave(page, studio, {
    boardId: board.id,
    action: "move",
    mode: "hold",
  });
  const before = await statusLayout(page, board.title, saved(page));

  try {
    await page.keyboard.press("ArrowRight");
    await hold.observed;
    const saving = page.getByRole("status", { name: /^保存中…?$/u });
    await expect(saving).toBeVisible();
    expect(await statusLayout(page, board.title, saving)).toEqual(before);
    await screenshot(page, testInfo, "chrome-saving-" + view);
  } finally {
    hold.release();
  }

  await expect(saved(page)).toBeVisible();
  await expect
    .poll(async () => (await studio.readBoard(board)).objects.find(({ id }) => id === shape.id)?.x)
    .toBe(expectedX);

  expect(await statusLayout(page, board.title, saved(page))).toEqual(before);

  await screenshot(page, testInfo, "chrome-saved-" + view);
  await observe(testInfo, "save-status-after-receipt-" + view, { status: "已保存", x: expectedX });
}

test("[TOPBAR-CHROME-03] 真实移动回执到达前后，顶栏状态和画布布局稳定", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard({ title: "顶栏保存状态验收", objects: [shape] });
  await page.goto(board.url);
  const label = saved(page).getByText("已保存", { exact: true });
  await expect(label).toHaveCSS("clip-path", "none");
  await moveAndCheckStatus(page, studio, board, testInfo, "wide", shape.x + 1);

  await page.setViewportSize({ width: 360, height: 640 });
  await expect(saved(page)).toHaveAttribute("title", "已保存");
  await expect(label).toHaveCSS("clip-path", "inset(50%)");
  await button(page, "缩放菜单").click();
  await page.getByRole("menuitem", { name: "适应白板", exact: true }).click();
  await moveAndCheckStatus(page, studio, board, testInfo, "narrow", shape.x + 2);

  await page.setViewportSize({ width: 1366, height: 820 });
  const before = await statusLayout(page, board.title, saved(page));
  const fault = await controlNextCanvasSave(page, studio, {
    boardId: board.id,
    action: "move",
    mode: "before",
  });
  await page.keyboard.press("ArrowRight");
  await fault.observed;
  const failed = page.getByRole("status", { name: "保存未完成", exact: true });
  await expect(failed).toBeVisible();
  await expect(button(page, "重试原移动")).toBeVisible();
  expect((await statusLayout(page, board.title, failed)).slice(0, 3)).toEqual(before.slice(0, 3));
  await screenshot(page, testInfo, "chrome-save-interrupted");
});

async function expectFloatingTools(page, title) {
  const tools = page.getByRole("toolbar", { name: "白板工具", exact: true });
  const history = page.getByRole("group", { name: "撤销与重做", exact: true });
  await expect(history).toBeVisible();
  const [field, name, share, dock, undo, zoom] = await Promise.all(
    [
      page.getByRole("region", { name: title, exact: true }),
      boardName(page),
      button(page, "分享"),
      tools,
      history,
      button(page, "缩放菜单"),
    ].map((target) => target.boundingBox()),
  );
  const center = field.x + field.width / 2;
  expect(name.x + name.width).toBeLessThan(center);
  expect(share.x).toBeGreaterThan(center);
  expect(name.y).toBeGreaterThan(field.y);
  expect(name.y + name.height).toBeLessThan(dock.y);
  expect(share.y + share.height).toBeLessThan(dock.y);
  expect(dock.x - field.x).toBeCloseTo(8, 0);
  expect(dock.width).toBeCloseTo(48, 0);
  expect(dock.height).toBeGreaterThan(dock.width);
  expect(undo.x).toBeCloseTo(dock.x, 0);
  expect(undo.y).toBeGreaterThan(dock.y + dock.height);
  expect(zoom.x).toBeGreaterThan(center);
  expect(zoom.y).toBeGreaterThan(undo.y + undo.height);
  expect(zoom.y + zoom.height).toBeLessThanOrEqual(field.y + field.height);
}

test("[TOPBAR-CHROME-04] 左侧工具支持撤销、重做，右下缩放菜单向上展开", async ({
  page,
  studio,
}, testInfo) => {
  const title = "浮动工具验收";
  const board = await studio.seedBasicBoard({ title, objects: [shape] });
  await page.goto(studio.url);
  await button(page, "打开白板：" + title).click();
  await expect(saved(page)).toBeVisible();
  await expectFloatingTools(page, title);
  const readX = async () =>
    (await studio.readBoard(board)).objects.find(({ id }) => id === shape.id)?.x;
  await page.getByText(shape.label, { exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await expect.poll(readX).toBe(shape.x + 1);
  await button(page, "撤销").click();
  await expect.poll(readX).toBe(shape.x);
  await button(page, "重做").click();
  await expect.poll(readX).toBe(shape.x + 1);
  await screenshot(page, testInfo, "floating-history-redone");

  const zoom = button(page, "缩放菜单");
  await zoom.click();
  const menu = page.getByRole("menu", { name: "缩放与视图", exact: true });
  await expect(menu).toBeVisible();
  const popover = await menu.boundingBox();
  expect(popover.y + popover.height).toBeLessThanOrEqual((await zoom.boundingBox()).y);
  await screenshot(page, testInfo, "floating-zoom-open");
  await menu.getByRole("menuitem", { name: "75%", exact: true }).click();
  await expect(menu).toBeHidden();
  await button(page, "放大白板").click();
  await expect(zoom).toHaveText("90%");
  await button(page, "缩小白板").click();
  await expect(zoom).toHaveText("75%");
});
