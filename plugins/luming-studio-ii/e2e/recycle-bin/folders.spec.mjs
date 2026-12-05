import { expect, screenshot, test } from "../support/studio.mjs";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function openFolder(scope, name) {
  return button(scope, "打开文件夹：" + name);
}

async function enterProject(page, name) {
  const project = button(page, "打开项目：" + name);
  await project.click();
  await expect(project).toHaveAttribute("aria-current", "page");
}

async function requestFolderRemoval(page, name) {
  await button(page, "管理文件夹：" + name)
    .first()
    .click();
  await page.getByRole("menuitem", { name: "删除文件夹", exact: true }).click();
  return page.getByRole("dialog", { name: `删除文件夹「${name}」？`, exact: true });
}

async function deleteFolder(page, name, recursive = false) {
  const dialog = await requestFolderRemoval(page, name);
  if (recursive) {
    await dialog.getByRole("checkbox", { name: "同时删除所有子文件夹和作品" }).check();
  }
  await button(dialog, recursive ? "移到回收站" : "删除文件夹").click();
  await expect(dialog).toBeHidden();
}

async function openTrash(page) {
  await button(page, "筛选作品").click();
  await page.getByRole("menuitemradio", { name: "回收站", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "回收站", exact: true })).toBeVisible();
}

function restoreFolder(scope, name) {
  return scope.getByRole("button", { name: new RegExp("^恢复文件夹：" + name + "(?:$| · )", "u") });
}

async function restoreAndCapture(page, testInfo, restore, name) {
  await restore.click();
  const restored = page.getByText(`已恢复文件夹「${name}」。`, { exact: true });
  const rejected = page.getByRole("alert").filter({ hasText: "恢复文件夹失败" });
  await expect(restored.or(rejected)).toBeVisible();
  await screenshot(page, testInfo, "restore-result");
  await expect(restored).toBeVisible();
  await expect(restore).toHaveCount(0);
}

test("[TRASH-FOLDER-01] 普通文件夹与项目同名时可原位恢复", async ({ page, studio }, testInfo) => {
  await studio.seedFolderRecovery();
  await page.goto(studio.url);
  const project = button(page, "打开项目：商户端");
  await expect(project).toBeVisible();
  await deleteFolder(page, "商户端");
  await expect(project).toBeVisible();
  await openTrash(page);
  await restoreAndCapture(page, testInfo, restoreFolder(page, "商户端"), "商户端");
  await button(page, studio.workbenchBackLabel).click();
  await expect(project).toBeVisible();
  await expect(openFolder(page, "商户端")).toBeVisible();
});

test("[TRASH-FOLDER-02] 删除前共存的同名兄弟文件夹可分别还原", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderRecovery();
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  await openFolder(page, "并列同名验证").click();
  const folders = openFolder(page, "同名兄弟目录");
  await expect(folders).toHaveCount(2);
  await deleteFolder(page, "同名兄弟目录");
  await expect(folders).toHaveCount(1);
  await openTrash(page);
  await restoreAndCapture(page, testInfo, restoreFolder(page, "同名兄弟目录"), "同名兄弟目录");
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  await openFolder(page, "并列同名验证").click();
  await expect(folders).toHaveCount(2);
});

test("[TRASH-FOLDER-03] 已单独回收的白板和 HTML 清理后仍可恢复原空文件夹", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderRecovery();
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  const name = "单独回收验证";
  const deletion = await requestFolderRemoval(page, name);
  await expect(deletion.getByText("此文件夹为空，可在回收站恢复。", { exact: true })).toBeVisible();
  await screenshot(page, testInfo, "folder-deletion-preview-empty");
  await button(deletion, "删除文件夹").click();
  await expect(deletion).toBeHidden();
  await openTrash(page);
  for (const title of ["已单独回收的白板", "已单独回收的 HTML"]) {
    const remove = button(page, "永久删除作品：" + title);
    await remove.click();
    const confirmation = page.getByRole("dialog", { name: "永久删除作品", exact: true });
    await button(confirmation, "永久删除").click();
    await expect(remove).toHaveCount(0);
  }
  await restoreAndCapture(page, testInfo, restoreFolder(page, name), name);
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  await openFolder(page, name).click();
  await expect(button(page, "打开白板：已单独回收的白板")).toHaveCount(0);
  await expect(button(page, "打开 HTML 页面：已单独回收的 HTML")).toHaveCount(0);
});

test("[TRASH-FOLDER-04] 按原项目和路径只恢复两批同名目录中的指定一批", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderRecovery();
  await page.goto(studio.url);
  for (const name of ["商户端", "运营端"]) {
    await enterProject(page, name);
    await openFolder(page, name + "归档").click();
    await deleteFolder(page, "发布记录", true);
  }
  await openTrash(page);
  const region = page.getByRole("region", { name: "已回收的文件夹", exact: true });
  const batches = region.getByRole("article");
  await expect(restoreFolder(region, "发布记录")).toHaveCount(2);
  await screenshot(page, testInfo, "same-name-recycle-paths");
  const merchant = batches.filter({ hasText: "原位置：商户端 / 商户端归档" });
  const operations = batches.filter({ hasText: "原位置：运营端 / 运营端归档" });
  await expect(merchant.getByText(/^原项目：商户端/u)).toBeVisible();
  await expect(operations.getByText(/^原项目：运营端/u)).toBeVisible();
  await expect(merchant.getByText(/^删除于 \d/u)).toBeVisible();
  await expect(operations.getByText(/^删除于 \d/u)).toBeVisible();

  await restoreFolder(merchant, "发布记录").click();
  await expect(merchant).toHaveCount(0);
  await expect(restoreFolder(operations, "发布记录")).toBeEnabled();
  await screenshot(page, testInfo, "same-name-only-one-restored");
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  await openFolder(page, "商户端归档").click();
  await openFolder(page, "发布记录").click();
  await expect(button(page, "打开白板：商户端归档作品")).toBeVisible();
  await page.goto(studio.url);
  await enterProject(page, "运营端");
  await openFolder(page, "运营端归档").click();
  await expect(openFolder(page, "发布记录")).toHaveCount(0);
});

test("[TRASH-FOLDER-05] 解散上移的同名子文件夹能随父目录一起还原", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderRecovery();
  await page.goto(studio.url);
  const name = "两层同名目录";
  await deleteFolder(page, name);
  await openTrash(page);
  await restoreAndCapture(page, testInfo, restoreFolder(page, name), name);
  await button(page, studio.workbenchBackLabel).click();
  const folders = openFolder(page, name);
  await folders.first().click();
  await expect(folders).toHaveCount(2);
  await folders.last().click();
  await expect(button(page, "打开白板：同名文件夹的作品")).toBeVisible();
  await screenshot(page, testInfo, "same-name-tree-recovered");
});
