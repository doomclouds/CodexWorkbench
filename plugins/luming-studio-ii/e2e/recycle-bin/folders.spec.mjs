import { expect, htmlPageFrame, screenshot, test } from "../support/studio.mjs";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function openFolder(scope, name) {
  return button(scope, "打开文件夹：" + name);
}

async function enterUnassigned(page) {
  const root = button(page, "查看未归入项目");
  await root.click();
  await expect(root).toHaveAttribute("aria-current", "page");
  await expect(button(page, "折叠文件夹：作品库")).toHaveAttribute("aria-expanded", "true");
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
  await button(page, "打开回收站").click();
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
  await enterUnassigned(page);
  await expect(openFolder(page, "商户端")).toBeVisible();
  await deleteFolder(page, "商户端");
  await expect(openFolder(page, "商户端")).toHaveCount(0);
  await expect(project).toBeVisible();
  await openTrash(page);
  await restoreAndCapture(page, testInfo, restoreFolder(page, "商户端"), "商户端");
  await button(page, studio.workbenchBackLabel).click();
  await enterUnassigned(page);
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
    await button(page, "所有空间").click();
    await expect(button(page, "打开项目：" + name)).toBeFocused();
  }
  await openTrash(page);
  const region = page.getByRole("region", { name: "已回收的文件夹", exact: true });
  const batches = region.getByRole("article");
  await expect(restoreFolder(region, "发布记录")).toHaveCount(2);
  await screenshot(page, testInfo, "same-name-recycle-paths");
  const merchant = batches.filter({ hasText: "商户端 / 商户端归档" });
  const operations = batches.filter({ hasText: "运营端 / 运营端归档" });
  for (const batch of [merchant, operations]) {
    await expect(batch.getByRole("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/u);
  }

  await restoreFolder(merchant, "发布记录").click();
  await expect(merchant).toHaveCount(0);
  await expect(restoreFolder(operations, "发布记录")).toBeEnabled();
  await screenshot(page, testInfo, "same-name-only-one-restored");
  await page.goto(studio.url);
  await enterProject(page, "商户端");
  await openFolder(page, "商户端归档").click();
  await openFolder(page, "发布记录").click();
  await expect(button(page, "打开白板：商户端归档作品")).toBeVisible();
  await button(page, "所有空间").click();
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
  await enterUnassigned(page);
  await deleteFolder(page, name);
  await openTrash(page);
  await restoreAndCapture(page, testInfo, restoreFolder(page, name), name);
  await button(page, studio.workbenchBackLabel).click();
  await enterUnassigned(page);
  const folders = openFolder(page, name);
  await folders.first().click();
  await expect(folders).toHaveCount(2);
  await folders.last().click();
  await expect(button(page, "打开白板：同名文件夹的作品")).toBeVisible();
  await screenshot(page, testInfo, "same-name-tree-recovered");
});

async function openReleaseArchive(page, studio) {
  await page.goto(studio.url);
  await enterProject(page, "产品交付");
  await openFolder(page, "版本归档").click();
}

async function prepareFolderBatches(page, studio) {
  await openReleaseArchive(page, studio);
  await deleteFolder(page, "空文件夹");
  await deleteFolder(page, "已移交的资料");
  await deleteFolder(page, "发布材料", true);
  await openTrash(page);
  await expect(button(page, "恢复作品：已单独回收的备忘")).toBeEnabled();
}

function folderBatches(page) {
  return page.getByRole("region", { name: "已回收的文件夹", exact: true }).getByRole("article");
}

async function openFolderPurge(page, name) {
  await button(page, "永久删除文件夹：" + name).click();
  const dialog = page.getByRole("dialog", { name: `永久删除「${name}」？`, exact: true });
  await expect(button(dialog, "永久删除")).toBeEnabled();
  return dialog;
}

async function confirmFolderPurge(page, dialog, name) {
  await button(dialog, "永久删除").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`已永久删除文件夹「${name}」。`, { exact: true })).toBeVisible();
  await expect(button(page, "永久删除文件夹：" + name)).toHaveCount(0);
}

async function expectWorkUnavailable(page, board, errorText) {
  const direct = await page.context().newPage();
  try {
    await direct.goto(board.url);
    await expect(direct.getByText(errorText)).toBeVisible();
  } finally {
    await direct.close();
  }
}

test("[TRASH-FOLDER-06] 永久移除空文件夹和解散记录，已上移的内容留在项目中", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderPurge();
  await page.emulateMedia({ colorScheme: "light" });
  await prepareFolderBatches(page, studio);
  await expect(folderBatches(page)).toHaveCount(3);

  for (const name of ["空文件夹", "已移交的资料"]) {
    const dialog = await openFolderPurge(page, name);
    await expect(
      dialog.getByText("该文件夹已解散。仅删除恢复记录，已移出的作品会保留。", { exact: true }),
    ).toBeVisible();

    if (name === "已移交的资料") {
      await screenshot(page, testInfo, "dissolved-folder-purge-confirmation");
    }
    await confirmFolderPurge(page, dialog, name);
  }

  await studio.restart();
  await page.reload();
  await expect(restoreFolder(page, "发布材料")).toBeEnabled();
  await expect(folderBatches(page)).toHaveCount(1);
  await openReleaseArchive(page, studio);
  await expect(openFolder(page, "空文件夹")).toHaveCount(0);
  await expect(openFolder(page, "已移交的资料")).toHaveCount(0);
  const boardTitle = "上移保留的白板";
  await button(page, "打开白板：" + boardTitle).click();
  await expect(page.getByRole("textbox", { name: /^(?:白板|作品)名称$/u })).toHaveValue(boardTitle);

  await openReleaseArchive(page, studio);
  await openFolder(page, "保留的目录").click();
  await expect(button(page, "打开 HTML 页面：持续使用的 HTML")).toBeEnabled();
  await screenshot(page, testInfo, "dissolved-folder-contents-retained");
  await button(page, "打开 HTML 页面：持续使用的 HTML").click();
  await expect(
    htmlPageFrame(page).getByRole("heading", { name: "持续使用", exact: true }),
  ).toBeVisible();
});

test("[TRASH-FOLDER-07] 取消保留递归批次，确认只永久删除批次范围的白板与 HTML", async ({
  page,
  studio,
}, testInfo) => {
  const { removedRoot, removed, removedHtml } = await studio.seedFolderPurge();
  await page.emulateMedia({ colorScheme: "light" });
  await prepareFolderBatches(page, studio);
  await expect(folderBatches(page)).toHaveCount(3);
  const name = "发布材料";
  const scope = "将永久删除此文件夹，以及 2 个子文件夹、2 幅白板和 1 个 HTML 页面。";
  const dialog = await openFolderPurge(page, name);
  await expect(dialog.getByText(scope, { exact: true })).toBeVisible();
  await expect(button(dialog, "取消")).toBeFocused();
  await screenshot(page, testInfo, "recursive-folder-purge-confirmation");
  await button(dialog, "取消").click();
  await expect(dialog).toBeHidden();
  await expect(button(page, "永久删除文件夹：" + name)).toBeFocused();
  await expect(restoreFolder(page, name)).toBeEnabled();
  await expect(folderBatches(page)).toHaveCount(3);

  await studio.restart();
  await page.reload();
  const reopened = await openFolderPurge(page, name);
  await expect(reopened.getByText(scope, { exact: true })).toBeVisible();
  await confirmFolderPurge(page, reopened, name);
  await expect(button(page, studio.workbenchBackLabel)).toBeFocused();

  await studio.restart();
  await page.reload();
  await expect(folderBatches(page)).toHaveCount(2);
  await expect(restoreFolder(page, name)).toHaveCount(0);
  await expect(button(page, "恢复作品：已单独回收的备忘")).toBeEnabled();
  await expect(button(page, "恢复作品：单独回收的变更清单")).toBeEnabled();
  await expectWorkUnavailable(page, removedRoot, /^无法打开白板$/u);
  await expectWorkUnavailable(page, removed, /^无法打开白板$/u);
  await expectWorkUnavailable(page, removedHtml, /^找不到这个 HTML 页面或修订。/u);
  await screenshot(page, testInfo, "recursive-folder-purge-after-restart");

  const independentTitle = "已单独回收的备忘";
  const restoreIndependent = button(page, "恢复作品：" + independentTitle);
  await restoreIndependent.click();
  await expect(restoreIndependent).toHaveCount(0);
  await openReleaseArchive(page, studio);
  await button(page, "打开白板：" + independentTitle).click();
  await expect(page.getByRole("textbox", { name: /^(?:白板|作品)名称$/u })).toHaveValue(
    independentTitle,
  );
});

test("[TRASH-FOLDER-08] 另一标签恢复文件夹后拒绝旧确认，保留已恢复作品", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderPurge();
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepareFolderBatches(page, studio);
  const name = "发布材料";
  const dialog = await openFolderPurge(page, name);
  const second = await page.context().newPage();
  try {
    await second.goto(studio.url);
    await openTrash(second);
    await restoreFolder(second, name).click();
    await expect(second.getByText(`已恢复文件夹「${name}」。`, { exact: true })).toBeVisible();
  } finally {
    await second.close();
  }
  await button(dialog, "永久删除").click();
  await expect(
    dialog.getByText("删除范围已变化，请重新读取并确认。", { exact: true }),
  ).toBeVisible();
  await expect(button(dialog, "永久删除")).toBeDisabled();
  await screenshot(page, testInfo, "recursive-folder-stale-confirmation");
  const retry = button(dialog, "重新读取删除范围");
  await retry.click();
  await expect(dialog.getByRole("alert")).toHaveText("该文件夹已恢复。");
  await expect(retry).toHaveCount(0);
  await expect(button(dialog, "永久删除")).toBeDisabled();
  await expect(button(dialog, "取消")).toBeFocused();
  await screenshot(page, testInfo, "recursive-folder-restored-terminal");
  await button(dialog, "取消").click();
  await expect(dialog).toBeHidden();
  await openReleaseArchive(page, studio);
  await openFolder(page, name).click();
  await expect(button(page, "打开白板：发布走查白板")).toBeEnabled();
  await openFolder(page, "原型文档").click();
  await openFolder(page, "复核资料").click();
  await button(page, "打开 HTML 页面：交付说明 HTML").click();
  await expect(
    htmlPageFrame(page).getByRole("heading", { name: "交付说明", exact: true }),
  ).toBeVisible();
});

test("[TRASH-FOLDER-09] 默认紧凑布局、卡片和窄窗口均能读取回收站并操作文件夹", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedFolderPurge();
  await page.emulateMedia({ colorScheme: "light" });
  await prepareFolderBatches(page, studio);
  await expect(folderBatches(page)).toHaveCount(3);
  const works = page.getByRole("region", { name: "回收站作品", exact: true });
  const board = works
    .getByRole("article")
    .filter({ has: button(page, "打开白板：已单独回收的备忘") });
  const html = works
    .getByRole("article")
    .filter({ has: button(page, "打开 HTML 页面：单独回收的变更清单") });
  const switchToGrid = button(page, "切换为卡片视图");
  await expect(switchToGrid).toBeVisible();
  await expect(works.getByText("名称", { exact: true }).first()).toBeVisible();
  await expect(works.getByText("原位置", { exact: true }).first()).toBeVisible();
  await expect(works.getByText("移入时间", { exact: true }).first()).toBeVisible();
  await expect(works.getByText("操作", { exact: true }).first()).toBeVisible();
  await expect(board.getByText("产品交付 / …", { exact: true })).toBeVisible();
  await expect(html.getByRole("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/u);
  for (const action of [
    restoreFolder(page, "发布材料"),
    button(page, "永久删除文件夹：发布材料"),
    button(board, "恢复作品：已单独回收的备忘"),
    button(board, "永久删除作品：已单独回收的备忘"),
  ]) {
    await expect(action).toBeVisible();
    await expect(action).toHaveText("", { useInnerText: true });
  }
  const listBoard = await board.boundingBox();
  const listHtml = await html.boundingBox();
  expect(listBoard.x).toBeCloseTo(listHtml.x);
  expect(Math.abs(listBoard.y - listHtml.y)).toBeGreaterThanOrEqual(listBoard.height - 1);
  await screenshot(page, testInfo, "compact-wide-list-light");

  await switchToGrid.click();
  await expect(button(page, "切换为列表视图")).toBeVisible();
  const gridBoard = await board.boundingBox();
  const gridHtml = await html.boundingBox();
  expect(gridBoard.y).toBeCloseTo(gridHtml.y);
  expect(Math.abs(gridBoard.x - gridHtml.x)).toBeGreaterThan(200);
  expect(listBoard.height).toBeLessThan(gridBoard.height / 2);
  await expect(button(page, "永久删除文件夹：发布材料")).toBeEnabled();
  await screenshot(page, testInfo, "compact-wide-grid-light");

  await button(page, "切换为列表视图").click();
  await page.setViewportSize({ width: 390, height: 760 });
  const more = button(page, "更多操作：发布材料");
  await expect(more).toBeVisible();
  await expect(button(page, "永久删除文件夹：发布材料")).toHaveCount(0);
  const action = await more.boundingBox();
  expect(action.x).toBeGreaterThanOrEqual(0);
  expect(action.x + action.width).toBeLessThanOrEqual(390);
  await screenshot(page, testInfo, "compact-narrow-list-light");

  await button(page, "切换为暗色主题").click();
  await expect(button(page, "切换为明亮主题")).toBeVisible();
  await screenshot(page, testInfo, "compact-narrow-list-dark");
  await more.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "更多操作：发布材料", exact: true });
  await expect(menu.getByRole("menuitem", { name: "恢复", exact: true })).toBeVisible();
  await screenshot(page, testInfo, "compact-narrow-folder-actions");
  await menu.getByRole("menuitem", { name: "永久删除", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "永久删除「发布材料」？", exact: true });
  await expect(button(dialog, "永久删除")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();
});
