import { expect, screenshot, test } from "../support/studio.mjs";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function queryField(scope) {
  return scope.getByRole("textbox", { name: "搜索作品名称", exact: true });
}

function rangeItem(page, name) {
  return page.getByRole("menuitemradio", { name, exact: true });
}

async function filterBoards(page, search) {
  await button(page, "搜索作品").click();
  await search.fill("结算");
  await button(page, "筛选作品").click();
  await rangeItem(page, "仅白板").click();
}

async function expectClearedFilters(page) {
  await expect(button(page, "清除搜索")).toHaveCount(0);
  await expect(button(page, "清除关键词")).toHaveCount(0);
  await expect(button(page, "移除作品形式")).toHaveCount(0);
}

for (const [id, layout, cards] of [
  ["WB-PROJECT-07", "列表", false],
  ["WB-PROJECT-08", "卡片", true],
]) {
  test(`[${id}] ${layout}布局扩大搜索保留条件，独立视图不继承项目筛选`, async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedProjectLibrary({ unassigned: true });
    await page.goto(studio.url);
    if (cards) {
      await button(page, "切换为卡片视图").click();
    }
    const project = button(page, "打开项目：商户端");
    const sketch = button(page, "打开白板：结算页草图");
    const unassigned = button(page, "打开白板：结算页未分组白板");
    await project.click();
    const search = queryField(page);
    await filterBoards(page, search);
    await expect(sketch).toBeVisible();
    await expect(unassigned).toHaveCount(0);
    await button(page, "筛选范围").click();
    await rangeItem(page, "全部作品").click();
    await expect(sketch).toBeVisible();
    await expect(unassigned).toBeVisible();
    await expect(search).toHaveValue("结算");
    await expect(button(page, "打开 HTML 页面：结算页")).toHaveCount(0);
    await expect(button(page, "移除作品形式")).toBeVisible();
    await screenshot(page, testInfo, "scope-all-projects");

    await button(page, "查看已固定").click();
    await expect(button(page, "查看已固定")).toHaveAttribute("aria-current", "page");
    await expect(sketch).toHaveCount(0);
    await expect(unassigned).toHaveCount(0);
    await expectClearedFilters(page);
    await button(page, "全部作品视图").click();
    await expect(button(page, "打开 HTML 页面：结算页")).toHaveCount(2);
    await expect(unassigned).toBeVisible();
    await button(page, "查看未归入项目").click();
    await expect(button(page, "打开 HTML 页面：结算页未分组原型")).toBeVisible();
    await filterBoards(page, search);
    await expect(unassigned).toBeVisible();
    await expect(sketch).toHaveCount(0);
    await expect(search).toHaveValue("结算");
    await expect(button(page, "打开 HTML 页面：结算页未分组原型")).toHaveCount(0);
    await expect(button(page, "移除作品形式")).toBeVisible();
    await screenshot(page, testInfo, "scope-unassigned");
    await button(page, "首页").click();
    await expect(button(page, "首页")).toHaveAttribute("aria-current", "page");
    await expectClearedFilters(page);
    await expect(button(page, "打开 HTML 页面：结算页未分组原型")).toBeVisible();
  });
}

test("[WB-PROJECT-14] 搜索空间只过滤左栏，进出项目恢复空间关键词与焦点", async ({
  page,
  studio,
}, info) => {
  await studio.seedProjectLibrary({ unassigned: true });
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto(studio.url);
  const spaces = page.getByRole("textbox", { name: "搜索空间", exact: true });
  const merchant = button(page, "打开项目：商户端");
  const operations = button(page, "打开项目：运营端");
  const back = button(page, "所有空间");
  const tree = page.getByRole("navigation", { name: "作品库目录", exact: true });
  const checkout = button(page, "打开 HTML 页面：结算页");
  const sketch = button(page, "打开白板：结算页草图");
  const unassigned = button(page, "打开白板：结算页未分组白板");
  await expect(merchant).toBeVisible();
  await expect(operations).toBeVisible();
  await expect(button(tree, "查看未归入项目")).toBeVisible();
  await expect(tree.getByText("根目录", { exact: true })).toHaveCount(0);
  await expect(tree.getByText("直属作品", { exact: true })).toHaveCount(0);
  await expect(checkout).toHaveCount(2);
  await expect(unassigned).toBeVisible();
  await spaces.fill("商户");
  await expect(operations).toHaveCount(0);
  await expect(merchant).toBeVisible();
  await expect(checkout).toHaveCount(2);
  await expect(unassigned).toBeVisible();
  await screenshot(page, info, "space-search-list");
  await merchant.press("Enter");
  await expect(back).toBeFocused();
  await expect(merchant).toHaveAttribute("aria-current", "page");
  await expect(spaces).toBeHidden();
  await expect(checkout).toHaveCount(1);
  await expect(unassigned).toHaveCount(0);
  await filterBoards(page, queryField(page));
  await expect(sketch).toBeVisible();
  await expect(checkout).toHaveCount(0);
  await screenshot(page, info, "space-search-inside");
  await back.press("Enter");
  await expect(merchant).toBeFocused();
  await expect(spaces).toHaveValue("商户");
  await expect(operations).toHaveCount(0);
  await expectClearedFilters(page);
  await expect(checkout).toHaveCount(2);
  await expect(unassigned).toBeVisible();
  await screenshot(page, info, "space-search-back");
  await button(page, "清除空间搜索").click();
  await expect(spaces).toHaveValue("");
  await expect(operations).toBeVisible();
  await operations.click();
  await expect(operations).toHaveAttribute("aria-current", "page");
  await expect(checkout).toHaveCount(1);
  await expect(sketch).toHaveCount(0);
  await screenshot(page, info, "space-switch-project");
});

test("[WB-PROJECT-09] 跨窗口回收打开的子文件夹后自动退回仍可访问的父目录", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  const peer = await page.context().newPage();
  for (const window of [page, peer]) {
    await window.goto(studio.url);
    await button(window, "打开项目：商户端").click();
    await button(window, "打开文件夹：走查记录").click();
    await button(window, "打开文件夹：第一轮").click();
    await expect(button(window, "打开白板：结算页草图")).toBeVisible();
  }

  await button(peer, "管理文件夹：第一轮").click();
  await peer.getByRole("menuitem", { name: "删除文件夹", exact: true }).click();
  const dialog = peer.getByRole("dialog", { name: "删除文件夹「第一轮」？", exact: true });
  await dialog.getByRole("checkbox", { name: "同时删除所有子文件夹和作品" }).check();
  await button(dialog, "移到回收站").click();
  await expect(dialog).toBeHidden();

  await expect(button(page, "打开文件夹：第一轮")).toHaveCount(0);
  const selectedParent = button(page, "打开文件夹：走查记录");
  const parentWork = button(page, "打开 HTML 页面：交付清单");
  const staleWork = button(page, "打开白板：结算页草图");
  await expect.soft(parentWork).toBeVisible();
  await screenshot(page, testInfo, "open-folder-after-peer-removal");
  await expect(selectedParent).toHaveAttribute("aria-current", "page");
  await expect(staleWork).toHaveCount(0);
  await button(page, "新建作品").click();
  await page.getByRole("menuitem", { name: "HTML 页面", exact: true }).click();
  await expect(page).toHaveURL(/[?&]page=/u);
  await button(page, "返回工作台").click();
  await expect(selectedParent).toHaveAttribute("aria-current", "page");
  await expect(button(page, "打开 HTML 页面：未命名 HTML 页面")).toBeVisible();
});
