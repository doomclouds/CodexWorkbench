import { expect, screenshot, test } from "../support/studio.mjs";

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
  const area = await bounds(viewport);
  const grip = await bounds(thumb);
  expect(grip.x + grip.width).toBeCloseTo(area.x + area.width, 0);
  expect(grip.y).toBeGreaterThanOrEqual(area.y);
  expect(grip.y + grip.height).toBeLessThanOrEqual(area.y + area.height + 1);
  return area;
}

test("[WB-DISPLAY-07] 溢出列表的滚动条贴齐作品区域，拖动时不隐藏或挤压列表", async ({
  page,
  studio,
}, testInfo) => {
  const titles = Array.from({ length: 32 }, (_, index) => "滚动验收白板 " + (index + 1));
  await studio.seedBoards(titles.map((title) => ({ title })));
  await page.goto(studio.url);
  await expect(page.getByRole("button", { name: "切换为卡片视图", exact: true })).toBeVisible();
  const viewport = page.getByRole("region", { name: "作品区域", exact: true });
  const thumb = viewport.getByRole("scrollbar", { name: "作品滚动条", exact: true });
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
    const area = await verifyEdge(thumb, viewport);
    const listWidth = (await bounds(firstBoard)).width;
    await page.mouse.move(area.x + area.width - 3, area.y + area.height / 2);
    await expect(thumb).toHaveCSS("opacity", "1");
    expect((await bounds(firstBoard)).width).toBeCloseTo(listWidth, 0);
    await screenshot(page, testInfo, "workbench-scrollbar-edge-" + width);
  }

  const area = await verifyEdge(thumb, viewport);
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
