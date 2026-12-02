import { expect, screenshot, test } from "../support/studio.mjs";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function openBoardButton(page, title) {
  return button(page, "打开白板：" + title);
}

function openFolderButton(scope, name) {
  return button(scope, "打开文件夹：" + name);
}

function folderPath(scope, name = "文件夹路径") {
  return scope.getByRole("navigation", { name, exact: true });
}

async function chooseScope(page, name) {
  await button(page, "筛选作品").click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

async function runBoardAction(page, title, action) {
  await openBoardButton(page, title).hover();
  await button(page, "管理作品：" + title).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

async function saveFolder(page, action, name, submit) {
  const dialog = page.getByRole("dialog", { name: action, exact: true });
  await dialog.getByRole("textbox", { name: "文件夹名称", exact: true }).fill(name);
  await button(dialog, submit).click();
  await expect(dialog).toBeHidden();
  await expect(openFolderButton(page, name)).toBeVisible();
}

async function createFolder(page, name) {
  await button(page, "新建文件夹").click();
  await saveFolder(page, "新建文件夹", name, "创建");
}

async function openMoveDialog(page, title) {
  await runBoardAction(page, title, "移动到");
  const dialog = page.getByRole("dialog", { name: "移动白板", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function confirmMove(dialog) {
  await button(dialog, "移动到此处").click();
  await expect(dialog).toBeHidden();
}

test("[WB-FOLDERS-01] 嵌套文件夹中的白板可跨布局查找并保留原链接", async ({
  page,
  studio,
}, testInfo) => {
  const [moved, control] = await studio.seedBoards([
    { title: "设计验收白板", withContent: true },
    { title: "留在根目录的白板" },
  ]);

  await page.goto(studio.url);
  await runBoardAction(page, moved.title, "固定");
  await button(page, "切换为列表视图").click();
  await chooseScope(page, "文件夹");
  const path = folderPath(page);
  await expect(path.getByText("根目录", { exact: true })).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await createFolder(page, "项目");
  await openFolderButton(page, "项目").click();
  await createFolder(page, "设计");
  await button(path, "根目录").click();
  const move = await openMoveDialog(page, moved.title);
  await openFolderButton(move, "项目").click();
  await openFolderButton(move, "设计").click();
  await expect(folderPath(move, "目标文件夹路径")).toContainText("设计");
  await confirmMove(move);
  await expect(openBoardButton(page, control.title)).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);

  await openFolderButton(page, "项目").click();
  await openFolderButton(page, "设计").click();
  await expect(path.getByText("设计", { exact: true })).toHaveAttribute("aria-current", "page");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toHaveCount(0);
  await screenshot(page, testInfo, "workbench-nested-folder-list");

  await button(page, "切换为卡片视图").click();
  await expect(button(page, "切换为列表视图")).toBeVisible();
  await expect(path.getByText("设计", { exact: true })).toHaveAttribute("aria-current", "page");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toHaveCount(0);
  await screenshot(page, testInfo, "workbench-nested-folder-cards");

  await button(path, "项目").click();
  await expect(path).not.toContainText("设计");
  await expect(openFolderButton(page, "设计")).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);
  await screenshot(page, testInfo, "workbench-parent-folder-card");
  await openFolderButton(page, "设计").click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await button(page, "切换为列表视图").click();
  await button(path, "项目").click();
  await button(page, "重命名文件夹：设计").click();
  await saveFolder(page, "重命名文件夹", "设计资料", "保存");
  await expect(openFolderButton(page, "设计")).toHaveCount(0);
  await openFolderButton(page, "设计资料").click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await page.goto(moved.url);
  await expect(page.getByRole("textbox", { name: "白板名称", exact: true })).toHaveValue(
    moved.title,
  );
  await expect(page.getByText(moved.contentText, { exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(moved.id);
  await screenshot(page, testInfo, "workbench-moved-board-original-link");

  await page.goto(studio.url);
  await chooseScope(page, "已固定");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toHaveCount(0);
  await chooseScope(page, "最近作品");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toBeVisible();

  await chooseScope(page, "文件夹");
  await openFolderButton(page, "项目").click();
  await openFolderButton(page, "设计资料").click();
  const moveBack = await openMoveDialog(page, moved.title);
  await expect(
    folderPath(moveBack, "目标文件夹路径").getByText("根目录", { exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await confirmMove(moveBack);
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);
  await button(path, "根目录").click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toBeVisible();
});
