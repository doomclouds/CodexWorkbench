import { expect, screenshot, test } from "../support/studio.mjs";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

async function chooseScope(page, name, role = "menuitemradio") {
  await button(page, "筛选作品").click();
  await page.getByRole(role, { name, exact: true }).click();
}

for (const [id, layout, cards] of [
  ["WB-PROJECT-07", "列表", false],
  ["WB-PROJECT-08", "卡片", true],
]) {
  test(`[${id}] ${layout}布局离开已固定后按原标题和形式搜索目标范围`, async ({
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
    await button(page, "搜索作品").click();
    const search = page.getByRole("textbox", { name: "搜索作品名称", exact: true });
    await search.fill("结算");
    await chooseScope(page, "仅白板");
    await expect(sketch).toBeVisible();
    await chooseScope(page, "已固定");
    await expect(sketch).toHaveCount(0);

    await chooseScope(page, "全部项目", "menuitem");
    const noMatches = page.getByRole("heading", { name: "没有找到匹配的作品", exact: true });
    await expect(unassigned.or(noMatches)).toBeVisible();
    await screenshot(page, testInfo, "scope-all-projects");
    await expect.soft(sketch).toBeVisible();
    await expect.soft(unassigned).toBeVisible();
    await expect(search).toHaveValue("结算");
    await expect(button(page, "打开 HTML 页面：结算页")).toHaveCount(0);
    await expect(button(page, "移除作品形式")).toBeVisible();

    await chooseScope(page, "已固定");
    await expect(unassigned).toHaveCount(0);
    await chooseScope(page, "未归入项目");
    await expect(unassigned.or(noMatches)).toBeVisible();
    await screenshot(page, testInfo, "scope-unassigned");
    await expect(unassigned).toBeVisible();
    await expect(sketch).toHaveCount(0);
    await expect(search).toHaveValue("结算");
    await expect(button(page, "打开 HTML 页面：结算页未分组原型")).toHaveCount(0);
    await expect(button(page, "移除作品形式")).toBeVisible();
  });
}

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
