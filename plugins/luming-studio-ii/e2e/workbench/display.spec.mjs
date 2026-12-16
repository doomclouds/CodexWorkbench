import {
  controlNextThumbnail,
  expect,
  observe,
  readCardCover,
  readControlPresentation,
  screenshot,
  test,
} from "../support/studio.mjs";

const firstTitle = "Alpha 展示白板";
const secondTitle = "Beta 展示白板";
const desktop = { width: 1366, height: 820 };
const narrow = { width: 390, height: 760 };

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function board(page, title = firstTitle) {
  return button(page, "打开白板：" + title);
}

function titleBar(page, studio) {
  return page.getByRole("heading", { level: 1, name: studio.workbenchTitle, exact: true });
}

async function openWorkbench(page, studio, descriptors) {
  await studio.seedBoards(descriptors);
  await page.goto(studio.url);
  await expect(titleBar(page, studio)).toBeVisible();
  await button(page, "切换为卡片视图").click();
  return board(page, descriptors[0].title);
}

async function box(locator) {
  const measured = await locator.boundingBox();
  if (!measured) {
    throw new Error("Expected a visible workbench control");
  }

  return measured;
}

function dimensions({ width, height }) {
  return { width: Math.round(width), height: Math.round(height) };
}

async function arrangement(page) {
  const first = await box(board(page));
  const second = await box(board(page, secondTitle));
  const horizontal = Math.abs(first.y - second.y) < 2;
  const distance = horizontal ? first.x - second.x : first.y - second.y;

  return { horizontal, distance: Math.round(Math.abs(distance)), card: dimensions(first) };
}

test("[WB-DISPLAY-01] 卡片和列表布局切换后跨刷新保留", async ({ page, studio }, testInfo) => {
  await page.setViewportSize(desktop);
  await openWorkbench(page, studio, [{ title: firstTitle }, { title: secondTitle }]);
  await expect(board(page)).toBeVisible();
  await expect(board(page, secondTitle)).toBeVisible();
  const grid = await arrangement(page);
  expect(grid.horizontal).toBe(true);
  expect(grid.distance).toBeGreaterThan(200);
  await screenshot(page, testInfo, "workbench-grid");

  await button(page, "切换为列表视图").click();
  await expect(button(page, "切换为卡片视图")).toBeVisible();
  const list = await arrangement(page);
  expect(list.horizontal).toBe(false);
  expect(list.card.width).toBeGreaterThan(grid.card.width);

  await page.reload();
  await expect(button(page, "切换为卡片视图")).toBeVisible();
  await expect(board(page)).toBeVisible();
  expect(await arrangement(page)).toEqual(list);
  await screenshot(page, testInfo, "workbench-list-after-reload");
  await observe(testInfo, "display-layout", { grid, list });
});

test("[WB-DISPLAY-02] 初次跟随系统明暗，手动切换后跨刷新保留", async ({
  page,
  studio,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openWorkbench(page, studio, [{ title: firstTitle }]);
  const toDark = button(page, "切换为暗色主题");
  const toLight = button(page, "切换为明亮主题");
  await expect(toDark).toBeVisible();
  await screenshot(page, testInfo, "workbench-system-light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(toLight).toBeVisible();
  await screenshot(page, testInfo, "workbench-system-dark");

  await toLight.click();
  await expect(toDark).toBeVisible();
  await page.reload();
  await expect(toDark).toBeVisible();
  await expect(board(page)).toBeVisible();
  await screenshot(page, testInfo, "workbench-manual-light-after-reload");
});

test("[WB-DISPLAY-03] 窄窗口里的卡片、列表和管理入口不横向溢出", async ({
  page,
  studio,
}, testInfo) => {
  await page.setViewportSize(narrow);
  await openWorkbench(page, studio, [
    { title: firstTitle },
    { title: secondTitle + "和一段用于检验标题边界的文字" },
  ]);
  await expect(board(page)).toBeVisible();
  const grid = await box(board(page));
  expect(grid.x).toBeGreaterThanOrEqual(0);
  expect(grid.x + grid.width).toBeLessThanOrEqual(narrow.width);
  const view = await box(button(page, "切换为列表视图"));
  expect(view.x + view.width).toBeLessThanOrEqual(narrow.width);
  await screenshot(page, testInfo, "workbench-narrow-grid");

  await button(page, "切换为列表视图").click();
  const list = await box(board(page));
  const management = await box(button(page, "管理作品：" + firstTitle));
  expect(list.x).toBeGreaterThanOrEqual(0);
  expect(management.x).toBeGreaterThanOrEqual(list.x + list.width - 1);
  expect(management.x + management.width).toBeLessThanOrEqual(narrow.width);
  await screenshot(page, testInfo, "workbench-narrow-list");
  await observe(testInfo, "narrow-card-size", { grid: dimensions(grid), list: dimensions(list) });
});

test("[WB-DISPLAY-04] 有内容和空白的已保存白板都显示真实封面", async ({
  page,
  studio,
}, testInfo) => {
  const blank = await openWorkbench(page, studio, [
    { title: firstTitle },
    { title: secondTitle, withContent: true },
  ]);
  const populated = board(page, secondTitle);
  await expect.poll(() => readCardCover(populated)).toMatchObject({ state: "ready" });
  try {
    await expect
      .poll(() => readCardCover(blank))
      .toEqual({
        state: "ready",
        width: 960,
        height: 540,
        padding: "0px",
      });
  } finally {
    await screenshot(page, testInfo, "workbench-saved-covers");
    await observe(testInfo, "saved-cover", { blank: await readCardCover(blank) });
  }

  await button(page, "切换为列表视图").click();
  await expect.poll(() => readCardCover(populated)).toEqual({ state: "empty" });
});

test("[WB-DISPLAY-05] 封面加载完成后显示图片，损坏图片降级", async ({ page, studio }, testInfo) => {
  const gate = await controlNextThumbnail(page, studio, "hold");
  const cover = await openWorkbench(page, studio, [{ title: firstTitle, withContent: true }]);
  try {
    await expect.poll(gate.started).toBe(true);
    await expect.poll(() => readCardCover(cover)).toEqual({ state: "pending" });
    await screenshot(page, testInfo, "cover-waiting");
    await observe(testInfo, "cover-waiting", await readCardCover(cover));
  } finally {
    gate.release();
  }
  await expect.poll(() => readCardCover(cover)).toMatchObject({ state: "ready" });
  await screenshot(page, testInfo, "cover-completed");

  const corrupt = await controlNextThumbnail(page, studio, "corrupt");
  await page.reload();
  await expect.poll(corrupt.started).toBe(true);
  await expect.poll(() => readCardCover(cover)).toEqual({ state: "failed" });
  await expect(cover.getByText("暂无预览", { exact: true })).toBeHidden();
  await screenshot(page, testInfo, "cover-corrupt-fallback");
});

test("[WB-DISPLAY-06] 管理按钮随卡片悬浮或焦点显示，列表中持续可见", async ({
  page,
  studio,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const cover = await openWorkbench(page, studio, [{ title: firstTitle }]);
  const management = button(page, "管理作品：" + firstTitle);
  await expect(cover).toBeVisible();
  await expect.poll(() => readControlPresentation(management)).toMatchObject({ shown: false });

  await cover.hover();
  await expect.poll(() => readControlPresentation(management)).toMatchObject({ shown: true });
  const hover = await readControlPresentation(management);
  await screenshot(page, testInfo, "workbench-grid-manage-hover");

  await titleBar(page, studio).hover();
  await expect.poll(() => readControlPresentation(management)).toMatchObject({ shown: false });
  await cover.focus();
  await expect.poll(() => readControlPresentation(management)).toMatchObject({ shown: true });

  await button(page, "切换为列表视图").click();
  await titleBar(page, studio).hover();
  await expect.poll(() => readControlPresentation(management)).toMatchObject({ shown: true });
  await screenshot(page, testInfo, "workbench-list-manage-visible");
  await observe(testInfo, "manage-hover-colors", hover);
});

test("[WB-DISPLAY-10] 明暗主题下新建文件夹的创建按钮可读，取消后还焦", async ({
  page,
  studio,
}, testInfo) => {
  await page.goto(studio.url);
  const manage = button(page, "管理文件夹：作品库");
  const dialog = page.getByRole("dialog", { name: "新建文件夹", exact: true });
  const submit = button(dialog, "创建");
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(
      button(page, theme === "light" ? "切换为暗色主题" : "切换为明亮主题"),
    ).toBeVisible();
    await manage.click();
    await page.getByRole("menuitem", { name: "新建子文件夹", exact: true }).click();
    await dialog.getByRole("textbox", { name: "文件夹名称" }).fill("走查记录");
    await expect(submit).toBeEnabled();
    await screenshot(page, testInfo, `folder-create-idle-${theme}`);
    const idle = await readControlPresentation(submit, { textContrast: true });
    await submit.hover();
    await screenshot(page, testInfo, `folder-create-hover-${theme}`);
    const hovered = await readControlPresentation(submit, { textContrast: true });
    await observe(testInfo, `folder-create-${theme}`, { idle, hovered });
    expect.soft(idle.contrast, theme + " 默认").toBeGreaterThanOrEqual(4.5);
    expect.soft(hovered.contrast, theme + " 悬停").toBeGreaterThanOrEqual(4.5);
    await button(dialog, "取消").press("Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manage).toBeFocused();
  }
});

test("[WB-DISPLAY-11] 720 像素作品库首屏容纳四件作品，筛选可用键盘退出", async ({
  page,
  studio,
}, testInfo) => {
  await page.setViewportSize({ width: 720, height: 850 });
  const works = [firstTitle, secondTitle, "路线说明", "评审记录"].map((title) => ({ title }));
  await openWorkbench(page, studio, works);
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(4);
  await screenshot(page, testInfo, "workbench-compact-grid");
  for (const card of await cards.all()) {
    await expect(card).toBeInViewport({ ratio: 1 });
  }

  const filter = button(page, "筛选作品");
  await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await expect(filter).toBeFocused();
});

function expectMenuOpening(opening) {
  expect(opening.duration).toBe("0.3s");
  expect(opening.easing).toBe("cubic-bezier(0.19, 1, 0.22, 1)");
  expect(opening.frames).toEqual([
    { offset: 0, opacity: "1", scale: "0.96" },
    { offset: 1, opacity: "1", scale: "1" },
  ]);
  expect(opening.origin.x).toBeCloseTo(opening.center, 0);
  expect(opening.origin.y).toBe(0);
}

test("[WB-DISPLAY-12] 新建与筛选从各自按钮展开，立即取消再打开仍能用键盘操作", async ({
  page,
  studio,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(studio.url);
  const create = button(page, "新建作品");
  const menu = page.getByRole("menu", { name: "新建作品", exact: true });
  const openings = await readControlPresentation(create, {
    openMenu: async () => {
      await create.press("ArrowDown");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Enter");
    },
  });
  await observe(testInfo, "create-menu-openings", openings);
  expect(openings).toHaveLength(2);
  openings.forEach(expectMenuOpening);
  await expect(menu).toHaveCount(1);
  await expect(menu.getByRole("menuitem", { name: "白板", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "导入作品", exact: true })).toBeFocused();
  await expect(menu).toHaveCSS("opacity", "1");
  await screenshot(page, testInfo, "create-menu-reopened");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(create).toBeFocused();

  const filter = button(page, "筛选作品");
  const filterOpenings = await readControlPresentation(filter, { openMenu: () => filter.click() });
  await observe(testInfo, "filter-menu-opening", filterOpenings);
  expect(filterOpenings).toHaveLength(1);
  expectMenuOpening(filterOpenings[0]);
  await page.keyboard.press("Escape");
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await expect(filter).toBeFocused();
});

test("[WB-DISPLAY-13] 减少动态效果时菜单立即可用，关闭仍回到触发按钮", async ({
  page,
  studio,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(studio.url);
  for (const [name, role, first, scene] of [
    ["新建作品", "menuitem", "白板", "create"],
    ["筛选作品", "menuitemradio", "全部形式", "filter"],
  ]) {
    const trigger = button(page, name);
    const menu = page.getByRole("menu", { name, exact: true });
    await trigger.click();
    await expect(menu).toHaveCSS("animation-name", "none");
    await expect(menu).toHaveCSS("opacity", "1");
    await expect(menu).toHaveCSS("scale", "none");
    await page.keyboard.press("Home");
    await expect(menu.getByRole(role, { name: first, exact: true })).toBeFocused();
    await screenshot(page, testInfo, "reduced-motion-" + scene);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});
