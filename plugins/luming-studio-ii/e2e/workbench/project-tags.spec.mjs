import {
  expect,
  observe,
  observeTagRefreshRequests,
  screenshot,
  test,
} from "../support/studio.mjs";

const prototype = "设计原型";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function menuitem(scope, name) {
  return scope.getByRole("menuitem", { name, exact: true });
}

async function openMerchant(page, studio) {
  await page.goto(studio.url);
  await button(page, "打开项目：商户端").click();
  await expect(button(page, "打开 HTML 页面：结算页")).toBeVisible();
}

async function openManager(page) {
  await button(page, "管理项目：商户端").click();
  await menuitem(page, "管理标签").click();
  const dialog = page.getByRole("dialog", { name: "管理标签", exact: true });
  await expect(button(dialog, "管理标签：" + prototype)).toBeVisible();
  return dialog;
}

async function editTag(dialog, name, action) {
  const manage = button(dialog, "管理标签：" + name);
  await manage.click();
  await menuitem(dialog, action).click();
}

function nameField(dialog) {
  return dialog.getByRole("textbox", { name: "标签名称", exact: true });
}

function colorField(dialog, name) {
  return dialog.getByRole("radio", { name, exact: true });
}

for (const [id, localRename] of [
  ["WB-TAG-07", true],
  ["WB-TAG-08", false],
]) {
  const layout = localRename ? "改名" : "改色";
  test(`[${id}] 标签${layout}遇到其他窗口修改时保留草稿并经过显式确认`, async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedProjectLibrary();
    const peer = await page.context().newPage();
    await openMerchant(page, studio);
    await openMerchant(peer, studio);
    const local = await openManager(page);
    const remote = await openManager(peer);
    const renamed = "更新后的设计原型";
    const purple = "紫色";

    await editTag(local, prototype, localRename ? "重命名" : "更改颜色");
    if (localRename) {
      await nameField(local).fill(renamed);
      await editTag(remote, prototype, "更改颜色");
      await colorField(remote, purple).check();
    } else {
      await colorField(local, purple).check();
      await editTag(remote, prototype, "重命名");
      await nameField(remote).fill(renamed);
    }
    await button(remote, "保存").click();
    await expect(button(remote, "保存")).toHaveCount(0);

    const conflict = local.getByText("标签已更新。", { exact: true });
    await expect(conflict).toBeVisible();
    await screenshot(page, testInfo, "tag-conflict");
    await expect(
      local.getByText(`当前名称「${localRename ? prototype : renamed}」`, { exact: true }),
    ).toBeVisible();
    await expect(
      local.getByText(localRename ? /^当前颜色#a786c5$/iu : /^当前颜色#64748b$/iu),
    ).toBeVisible();
    await expect(
      local.getByText(localRename ? "颜色已更改。" : "名称已更改。", { exact: true }),
    ).toBeVisible();

    if (localRename) {
      await expect(nameField(local)).toHaveValue(renamed);
      await expect(button(local, "管理标签：" + prototype)).toBeVisible();
    } else {
      await expect(colorField(local, purple)).toBeChecked();
      await expect(button(local, "管理标签：" + renamed)).toBeVisible();
    }

    await button(local, "按最新版本保存").click();
    await expect(button(local, "按最新版本保存")).toHaveCount(0);
    await editTag(local, renamed, "更改颜色");
    await expect(colorField(local, purple)).toBeChecked();
    await screenshot(page, testInfo, "tag-confirmed");
  });
}

test("[WB-TAG-09] 其他窗口停用选中的标签后保留条件，移除后可见项目作品", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  const peer = await page.context().newPage();
  await openMerchant(page, studio);
  await openMerchant(peer, studio);
  await button(page, "按标签筛选：" + prototype)
    .first()
    .click();
  const condition = page.getByRole("group", { name: "筛选条件", exact: true });
  await expect(button(condition, "移除标签：" + prototype)).toBeVisible();
  const manager = await openManager(peer);
  await editTag(manager, prototype, "停用");
  await button(manager, "确认停用").click();
  await expect(button(manager, "撤销停用：" + prototype)).toBeVisible();

  const missing = page.getByRole("heading", { name: "没有找到匹配的作品", exact: true });
  const retired = condition.getByText("设计原型（已停用）", { exact: true });
  await expect.soft(missing).toBeVisible();
  await expect.soft(retired).toBeVisible();
  await screenshot(page, testInfo, "selected-retired-tag");
  await condition.getByRole("button", { name: /^移除标签：设计原型/u }).click();
  await expect(button(page, "打开 HTML 页面：结算页")).toBeVisible();
  await expect(button(page, "打开白板：付款需求")).toBeVisible();
  await button(page, "筛选作品").click();
  await expect(page.getByRole("menuitemcheckbox", { name: prototype, exact: true })).toHaveCount(0);
});

test("[WB-TAG-10] 勾选作品标签时每个已展开目录只刷新一次", async ({ page, studio }, testInfo) => {
  await studio.seedProjectLibrary();
  await openMerchant(page, studio);
  await button(page, "打开文件夹：走查记录").click();
  await expect(button(page, "打开文件夹：第一轮")).toBeVisible();
  const work = button(page, "打开 HTML 页面：交付清单");
  await work.hover();
  await button(page, "管理作品：交付清单").click();
  await menuitem(page, "编辑标签").click();
  const editor = page.getByRole("dialog", { name: "编辑标签", exact: true });
  const checkbox = editor.getByRole("checkbox", { name: prototype, exact: true });
  await expect(checkbox).not.toBeChecked();
  const stop = observeTagRefreshRequests(page, studio);
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  const row = page.getByRole("article").filter({ has: work });
  await expect(button(row, "按标签筛选：" + prototype)).toBeVisible();
  const counts = await stop();
  await observe(testInfo, "tag-write-rpc-counts", counts);
  await screenshot(page, testInfo, "tag-write-rpc-visible-result");
  expect(counts).toEqual({
    requests: { ManagePurpose: 1, ListWorks: 1, ListFolder: 3, ResolveProject: 1 },
    folderReads: [1, 1, 1],
  });
  await expect(editor).toBeVisible();
  await expect(work).toBeVisible();
  await expect(button(page, "打开文件夹：第一轮")).toBeVisible();
});
