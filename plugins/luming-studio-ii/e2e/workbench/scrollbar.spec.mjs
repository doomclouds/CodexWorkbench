import { expect, observe, screenshot, test } from "../support/studio.mjs";

async function bounds(locator) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Expected a visible workbench control.");
  }

  return box;
}

async function scrollPosition(thumb) {
  return Number(await thumb.getAttribute("aria-valuenow"));
}

async function verifyEdge(thumb, viewport) {
  let edge;
  await expect(async () => {
    const [area, grip] = await Promise.all([bounds(viewport), bounds(thumb)]);
    expect(grip.x + grip.width).toBeCloseTo(area.x + area.width, 0);
    expect(grip.y).toBeGreaterThanOrEqual(area.y);
    expect(grip.y + grip.height).toBeLessThanOrEqual(area.y + area.height + 1);
    edge = { area, grip };
  }).toPass({ timeout: 1000, intervals: [16, 32, 64, 128] });

  return edge;
}

test("[WB-DISPLAY-07] 溢出列表的滚动条贴齐作品区域，拖动时不隐藏或挤压列表", async ({
  page,
  studio,
}, testInfo) => {
  const titles = Array.from({ length: 32 }, (_, index) => "滚动验收白板 " + (index + 1));
  await studio.seedBoards(titles.map((title) => ({ title })));
  await page.goto(studio.url);
  await expect(page.getByRole("button", { name: "切换为卡片视图", exact: true })).toBeVisible();
  const viewport = page.getByRole("region", { name: "当前文件夹作品", exact: true });
  const thumb = viewport.getByRole("scrollbar", { name: "当前文件夹滚动条", exact: true });
  const firstBoard = viewport.getByRole("button", { name: /^打开白板：/u }).first();
  const outside = page.getByRole("heading", { name: studio.workbenchTitle, exact: true });
  await expect(firstBoard).toBeVisible();
  await expect(thumb).toHaveAttribute("aria-controls", await viewport.getAttribute("id"));
  await expect(thumb).toHaveAttribute("aria-orientation", "vertical");
  await expect
    .poll(async () => Number(await thumb.getAttribute("aria-valuemax")))
    .toBeGreaterThan(0);

  for (const width of [1366, 740]) {
    await page.setViewportSize({ width, height: 740 });
    await outside.hover();
    await expect(thumb).toHaveCSS("opacity", "0");
    const { area } = await verifyEdge(thumb, viewport);
    const listWidth = (await bounds(firstBoard)).width;
    await page.mouse.move(area.x + area.width - 3, area.y + area.height / 2);
    await expect(thumb).toHaveCSS("opacity", "1");
    expect((await bounds(firstBoard)).width).toBeCloseTo(listWidth, 0);
    await screenshot(page, testInfo, "workbench-scrollbar-edge-" + width);
  }

  const { area } = await verifyEdge(thumb, viewport);
  const listWidth = (await bounds(firstBoard)).width;
  const centerX = area.x + area.width / 2;
  await page.mouse.move(centerX, area.y + area.height / 2);
  await expect(thumb).toHaveCSS("opacity", "0");
  const beforeWheel = await scrollPosition(thumb);
  await page.mouse.wheel(0, 210);
  await expect.poll(() => scrollPosition(thumb)).toBeGreaterThan(beforeWheel);
  await expect(thumb).toHaveCSS("opacity", "1");

  const grip = await bounds(thumb);
  const gripCenterY = grip.y + grip.height / 2;
  const beforeDrag = await scrollPosition(thumb);
  await page.mouse.move(grip.x + grip.width - 3, gripCenterY);
  await page.mouse.down();
  try {
    await page.mouse.move(centerX, Math.min(gripCenterY + 100, area.y + area.height - 12), {
      steps: 10,
    });
    await expect.poll(() => scrollPosition(thumb)).toBeGreaterThan(beforeDrag);
    const idleDeadline = Date.now() + 950;
    await expect(async () => {
      await expect(thumb).toHaveCSS("opacity", "1", { timeout: 200 });
      expect(Date.now()).toBeGreaterThanOrEqual(idleDeadline);
    }).toPass({ timeout: 2_800, intervals: [200] });
    expect((await bounds(firstBoard)).width).toBeCloseTo(listWidth, 0);
    await screenshot(page, testInfo, "workbench-scrollbar-drag-held");
  } finally {
    await page.mouse.up();
  }

  await page.mouse.move(centerX, area.y + area.height / 2);
  await expect(thumb).toHaveCSS("opacity", "0");
  expect((await bounds(firstBoard)).width).toBeCloseTo(listWidth, 0);
  await verifyEdge(thumb, viewport);
  await screenshot(page, testInfo, "workbench-scrollbar-idle");
});

async function openProjectCards(page, studio, directoryCount) {
  const projectName = await studio.seedWorkbenchScroll(directoryCount);
  await page.setViewportSize({ width: 1180, height: 620 });
  await page.goto(studio.url);
  const toolbar = page.getByRole("heading", { name: studio.workbenchTitle, exact: true });
  await page.getByRole("button", { name: "切换为卡片视图", exact: true }).click();
  const directory = page.getByRole("navigation", { name: "作品库目录", exact: true });
  const project = directory.getByRole("button", { name: "打开项目：" + projectName, exact: true });
  await project.click();
  await expect(project).toHaveAttribute("aria-current", "page");
  const viewport = page.getByRole("region", { name: "作品区域", exact: true });
  const projectCards = page.getByRole("region", { name: "当前文件夹", exact: true });
  await expect(projectCards.getByRole("button", { name: /^打开白板：/u })).toHaveCount(24);
  await directory.getByRole("button", { name: "所有空间", exact: true }).click();
  await expect(project).toBeFocused();
  await expect(directory.getByRole("button", { name: "全部作品", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const cards = page.getByRole("region", { name: "作品管理", exact: true });
  const firstCard = cards.getByRole("button", { name: /^打开白板：/u }).first();
  await expect(firstCard).toBeVisible();
  return { toolbar, directory, project, viewport, cards, firstCard };
}

async function wheelInside(page, pane, viewport, delta) {
  const area = await bounds(pane);
  const frame = await bounds(viewport);
  await page.mouse.move(area.x + area.width / 2, frame.y + frame.height / 2);
  await page.mouse.wheel(0, delta);
}

async function readPanePositions({ toolbar, project, firstCard }) {
  return {
    toolbar: (await bounds(toolbar)).y,
    project: (await bounds(project)).y,
    firstCard: (await bounds(firstCard)).y,
  };
}

async function scrollCards(page, panes, testInfo, scene) {
  const before = await readPanePositions(panes);
  await wheelInside(page, panes.cards, panes.viewport, 340);
  await expect
    .poll(async () => (await bounds(panes.firstCard)).y)
    .toBeLessThan(before.firstCard - 120);
  const after = await readPanePositions(panes);
  await screenshot(page, testInfo, scene);
  await observe(testInfo, scene, { before, after });
  expect(after.project).toBeCloseTo(before.project, 0);
  expect(after.toolbar).toBeCloseTo(before.toolbar, 0);
}

function rail(page, name) {
  return page.getByRole("scrollbar", { name, exact: true });
}

async function dragToEnd(page, thumb, pane) {
  const { area } = await verifyEdge(thumb, pane);
  const end = Number(await thumb.getAttribute("aria-valuemax"));
  expect(await scrollPosition(thumb)).toBeLessThan(end);
  await page.mouse.move(area.x + area.width - 3, area.y + area.height / 2);
  await expect(thumb).toHaveCSS("opacity", "1");
  const grip = await bounds(thumb);
  await page.mouse.move(grip.x + grip.width - 3, grip.y + grip.height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(grip.x + grip.width - 3, area.y + area.height + 30, { steps: 6 });
  } finally {
    await page.mouse.up();
  }

  await expect.poll(() => scrollPosition(thumb)).toBe(end);
}

test("[WB-DISPLAY-08] 作品单侧溢出时，滚动后项目入口和工具栏仍在原位", async ({
  page,
  studio,
}, testInfo) => {
  const panes = await openProjectCards(page, studio, 0);
  await expect(
    panes.directory.getByRole("button", { name: "展开文件夹：作品库", exact: true }),
  ).toHaveAttribute("aria-expanded", "false");
  await scrollCards(page, panes, testInfo, "workbench-right-scroll-short-directory");
  await expect(rail(page, "目录滚动条")).toHaveCount(0);
  await expect(rail(page, "当前文件夹滚动条")).toHaveCount(1);
});

test("[WB-DISPLAY-09] 两栏溢出时分别滚动和拖动，缩到窄窗后使用单栏滚动", async ({
  page,
  studio,
}, testInfo) => {
  const panes = await openProjectCards(page, studio, 23);
  await panes.directory.getByRole("button", { name: "展开文件夹：作品库", exact: true }).click();
  await expect(
    panes.directory.getByRole("button", { name: "打开文件夹：资料目录 17" }),
  ).toHaveCount(1);
  await scrollCards(page, panes, testInfo, "workbench-right-scroll-tall-directory");

  const left = rail(page, "目录滚动条");
  const right = rail(page, "当前文件夹滚动条");
  const leftPane = page.getByRole("region", { name: "目录区域", exact: true });
  const rightPane = page.getByRole("region", { name: "当前文件夹作品", exact: true });
  await expect(left).toHaveAttribute("aria-controls", await leftPane.getAttribute("id"));
  await expect(right).toHaveAttribute("aria-controls", await rightPane.getAttribute("id"));
  await expect(left).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(() => scrollPosition(right)).toBeGreaterThan(0);
  const rightBefore = await scrollPosition(right);
  await wheelInside(page, panes.directory, panes.viewport, 120);
  await expect.poll(() => scrollPosition(left)).toBeGreaterThan(0);
  expect(await scrollPosition(right)).toBe(rightBefore);
  await dragToEnd(page, left, leftPane);
  expect(await scrollPosition(right)).toBe(rightBefore);
  const leftBefore = await scrollPosition(left);
  await dragToEnd(page, right, rightPane);
  expect(await scrollPosition(left)).toBe(leftBefore);
  await wheelInside(page, panes.directory, panes.viewport, -85);
  await expect.poll(() => scrollPosition(left)).toBeLessThan(leftBefore);
  const leftMiddle = await scrollPosition(left);
  await wheelInside(page, panes.cards, panes.viewport, 400);
  expect(await scrollPosition(left)).toBe(leftMiddle);
  await screenshot(page, testInfo, "workbench-both-panes-scrolled");

  const resizedAt = Date.now();
  await page.setViewportSize({ width: 1180, height: 490 });
  const [leftEdge, rightEdge] = await Promise.all([
    verifyEdge(left, leftPane),
    verifyEdge(right, rightPane),
  ]);
  expect(leftEdge.area.height).toBeLessThan(490);
  expect(leftEdge.area.height).toBeCloseTo(rightEdge.area.height, 0);
  await observe(testInfo, "workbench-resized-pane-rails", {
    elapsedMillis: Date.now() - resizedAt,
    left: leftEdge,
    right: rightEdge,
  });

  await page.setViewportSize({ width: 600, height: 490 });
  await expect(left).toHaveCount(0);
  await expect(right).toHaveCount(0);
  const stacked = rail(page, "作品滚动条");
  await expect(stacked).toHaveAttribute("aria-controls", await panes.viewport.getAttribute("id"));
  const before = await scrollPosition(stacked);
  await wheelInside(page, panes.viewport, panes.viewport, 330);
  await expect.poll(() => scrollPosition(stacked)).toBeGreaterThan(before);
  await screenshot(page, testInfo, "workbench-narrow-single-scroll");
});
