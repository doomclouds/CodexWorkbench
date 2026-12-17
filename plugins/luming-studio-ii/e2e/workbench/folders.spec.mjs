import {
  expect,
  failNextFolderMove,
  screenshot,
  setRoomConnectionOffline,
  test,
} from "../support/studio.mjs";

const library = "作品库";
const newTitle = "未命名白板";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function openBoardButton(page, title) {
  return button(page, "打开白板：" + title);
}

function openFolderButton(scope, name) {
  return button(scope, name === library ? "查看未归入项目" : "打开文件夹：" + name);
}

async function enterUnassigned(page) {
  const root = openFolderButton(page, library);
  await root.click();
  await expect(root).toHaveAttribute("aria-current", "page");
  await expect(button(page, "折叠文件夹：作品库")).toHaveAttribute("aria-expanded", "true");
}

function folderPath(scope, name = "文件夹路径") {
  return scope.getByRole("navigation", { name, exact: true });
}

function currentFolder(scope, name, pathName) {
  return folderPath(scope, pathName).getByText(name, { exact: true });
}

async function runMenuAction(page, trigger, action) {
  await button(page, trigger).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

async function runBoardAction(page, title, action) {
  await openBoardButton(page, title).hover();
  await runMenuAction(page, "管理作品：" + title, action);
}

function runFolderAction(page, name, action) {
  return runMenuAction(page, "管理文件夹：" + name, action);
}

async function saveFolder(page, action, name, submit) {
  const dialog = page.getByRole("dialog", { name: action, exact: true });
  await dialog.getByRole("textbox", { name: "文件夹名称", exact: true }).fill(name);
  await button(dialog, submit).click();
  await expect(dialog).toBeHidden();
  await expect(openFolderButton(page, name)).toBeVisible();
}

async function createFolder(page, parent, name) {
  await runFolderAction(page, parent, "新建子文件夹");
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

function titleField(page) {
  return page.getByRole("textbox", { name: "白板名称", exact: true });
}

async function pointerCenter(locator) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Expected a visible drag target.");
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("[WB-FOLDERS-01] 嵌套文件夹中的白板可跨布局查找并保留原链接", async ({
  page,
  studio,
}, testInfo) => {
  const [moved, control] = await studio.seedBoards([
    { title: "设计验收白板", withContent: true, pinned: true },
    { title: "留在根目录的白板" },
  ]);

  await page.goto(studio.url);
  await enterUnassigned(page);
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await createFolder(page, library, "项目");
  await openFolderButton(page, "项目").click();
  await createFolder(page, "项目", "设计");
  await openFolderButton(page, library).click();
  const move = await openMoveDialog(page, moved.title);
  await openFolderButton(move, "项目").click();
  await openFolderButton(move, "设计").click();
  await expect(currentFolder(move, "设计", "目标文件夹路径")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await confirmMove(move);
  await button(page, "折叠文件夹：项目").click();
  await expect(openBoardButton(page, control.title)).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);

  await openFolderButton(page, "项目").click();
  const design = openFolderButton(page, "设计");
  await design.click();
  await expect(design).toHaveAttribute("aria-current", "page");
  const directoryBoard = button(page, "打开目录中的白板：" + moved.title);
  await expect(directoryBoard).toBeVisible();
  await button(page, "折叠文件夹：设计").click();
  await expect(directoryBoard).toHaveCount(0);
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await button(page, "展开文件夹：设计").press("Enter");
  await expect(directoryBoard).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await screenshot(page, testInfo, "workbench-nested-folder-list");

  await button(page, "切换为卡片视图").click();
  await expect(button(page, "切换为列表视图")).toBeVisible();
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toHaveCount(0);
  await screenshot(page, testInfo, "workbench-nested-folder-cards");

  const path = folderPath(page);
  await button(path, "项目").click();
  await expect(currentFolder(page, "项目")).toHaveAttribute("aria-current", "page");
  await expect(openFolderButton(page, "设计")).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);
  const designCard = button(page, "进入文件夹：设计");
  await expect(designCard).toBeVisible();
  await expect(page.getByText("此文件夹为空", { exact: true })).toHaveCount(0);
  await screenshot(page, testInfo, "workbench-parent-folder-card");
  await designCard.press("Enter");
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await design.press("Enter");
  await expect(design).toHaveAttribute("aria-current", "page");
  await expect(button(page, "折叠文件夹：设计")).toBeVisible();
  await expect(directoryBoard).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await button(page, "切换为列表视图").click();
  await runFolderAction(page, "设计", "重命名");
  await saveFolder(page, "重命名文件夹", "设计资料", "保存");
  await expect(openFolderButton(page, "设计")).toHaveCount(0);
  await expect(button(page, "折叠文件夹：设计资料")).toBeVisible();
  await expect(openBoardButton(page, moved.title)).toBeVisible();

  await page.goto(moved.url);
  await expect(titleField(page)).toHaveValue(moved.title);
  await expect(page.getByText(moved.contentText, { exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(moved.id);
  await screenshot(page, testInfo, "workbench-moved-board-original-link");

  await page.goto(studio.url);
  await button(page, "查看已固定").click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toHaveCount(0);
  await button(page, "首页").click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toBeVisible();

  await openFolderButton(page, library).click();
  await openFolderButton(page, "项目").click();
  await openFolderButton(page, "设计资料").click();
  const moveBack = await openMoveDialog(page, moved.title);
  await expect(currentFolder(moveBack, library, "目标文件夹路径")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await confirmMove(moveBack);

  await button(page, "切换为卡片视图").click();
  await expect(currentFolder(page, "设计资料")).toHaveAttribute("aria-current", "page");
  await expect(openBoardButton(page, moved.title)).toHaveCount(0);
  await button(path, library).click();
  await expect(openBoardButton(page, moved.title)).toBeVisible();
  await expect(openBoardButton(page, control.title)).toBeVisible();
});

test("[WB-FOLDERS-02] 作品库展开目录并原地建板，可从卡片拖入子目录再从列表拖回根", async ({
  page,
  studio,
}, testInfo) => {
  await page.goto(studio.url);
  await enterUnassigned(page);
  await expect(button(page, "切换为卡片视图")).toBeVisible();
  await button(page, "筛选作品").click();
  await expect(page.getByRole("menuitemradio", { name: "全部形式", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitemradio", { name: "全部作品", exact: true })).toHaveCount(0);
  await expect(page.getByRole("menuitemradio", { name: "文件夹", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await createFolder(page, library, "项目");
  await openFolderButton(page, "项目").click();
  await createFolder(page, "项目", "设计");
  await openFolderButton(page, "设计").click();
  await createFolder(page, "设计", "验收");
  await button(page, "折叠文件夹：设计").click();
  await button(page, "折叠文件夹：项目").click();
  await expect(openFolderButton(page, "设计")).toHaveCount(0);
  await button(page, "展开文件夹：项目").click();
  await expect(openFolderButton(page, "设计")).toBeVisible();
  await button(page, "展开文件夹：设计").click();
  await expect(openFolderButton(page, "验收")).toBeVisible();

  await runFolderAction(page, "设计", "新建白板");
  await expect(titleField(page)).toHaveValue(newTitle);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBeTruthy();
  const originalUrl = page.url();
  const back = button(page, studio.workbenchBackLabel);
  await back.click();
  const newBoard = openBoardButton(page, newTitle);
  await expect(newBoard).toBeVisible();
  await expect(openFolderButton(page, "设计")).toHaveAttribute("aria-current", "page");
  await screenshot(page, testInfo, "workbench-directory-created-board");

  await button(page, "切换为卡片视图").click();
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await button(page, "搜索作品").click();
  await page.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill(newTitle);
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await expect(newBoard).toBeVisible();
  await button(page, "清除搜索").click();
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await button(page, "首页").click();
  await button(page, "搜索作品").click();
  await page.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill(newTitle);
  await expect(newBoard).toBeVisible();
  await button(page, studio.workbenchBackLabel).click();
  await expect(button(page, "全部作品")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "清除搜索")).toHaveCount(0);
  await enterUnassigned(page);
  await openFolderButton(page, "项目").click();
  await openFolderButton(page, "设计").click();
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  const target = openFolderButton(page, "验收");
  await expect(target).toBeVisible();
  await expect(button(page, "展开文件夹：验收")).toBeVisible();
  await newBoard.dragTo(target);
  await expect(currentFolder(page, "设计")).toHaveAttribute("aria-current", "page");
  await expect(newBoard).toHaveCount(0);
  await target.click();
  await expect(currentFolder(page, "验收")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "折叠文件夹：验收")).toBeVisible();
  await expect(newBoard).toBeVisible();
  await target.click();
  await expect(target).toHaveAttribute("aria-current", "page");
  await expect(newBoard).toBeVisible();
  await screenshot(page, testInfo, "workbench-directory-card-drop");

  await newBoard.click();
  await expect(titleField(page)).toHaveValue(newTitle);
  await expect(page).toHaveURL(originalUrl);
  await back.click();
  await expect(currentFolder(page, "验收")).toHaveAttribute("aria-current", "page");
  await expect(newBoard).toBeVisible();

  await button(page, "切换为列表视图").click();
  await expect(button(page, "折叠文件夹：项目")).toBeVisible();
  await expect(button(page, "折叠文件夹：设计")).toBeVisible();
  await expect(target).toHaveAttribute("aria-current", "page");
  const directoryBoard = button(page, "打开目录中的白板：" + newTitle);
  await expect(directoryBoard).toBeVisible();
  await button(page, "折叠文件夹：验收").press("Enter");
  await expect(directoryBoard).toHaveCount(0);
  await expect(newBoard).toBeVisible();
  await button(page, "展开文件夹：验收").click();
  await expect(directoryBoard).toBeVisible();
  await expect(newBoard).toBeVisible();
  await newBoard.dragTo(openFolderButton(page, library));
  await button(page, "切换为卡片视图").click();
  await expect(currentFolder(page, "验收")).toHaveAttribute("aria-current", "page");
  await expect(newBoard).toHaveCount(0);
  await button(folderPath(page), library).click();
  await expect(newBoard).toBeVisible();
  await screenshot(page, testInfo, "workbench-directory-list-drop-root");
});

test("[WB-FOLDERS-03] 取消或写入失败的拖动保留白板并移除目标提示", async ({
  page,
  studio,
}, testInfo) => {
  const [board] = await studio.seedBoards([{ title: "拖动恢复白板" }]);
  await page.goto(studio.url);
  await enterUnassigned(page);
  await createFolder(page, library, "目标");
  await button(page, "切换为卡片视图").click();

  const source = openBoardButton(page, board.title);
  const target = openFolderButton(page, "目标");
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  const start = await pointerCenter(source);
  const end = await pointerCenter(target);
  const outside = await pointerCenter(
    page.getByRole("heading", { name: studio.workbenchTitle, exact: true }),
  );
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    await page.mouse.move(start.x + 12, start.y, { steps: 3 });
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.move(end.x + 1, end.y);
    await expect(target).toHaveAttribute("data-drop-target", "true");
    await screenshot(page, testInfo, "workbench-directory-drag-target");
    await page.mouse.move(outside.x, outside.y, { steps: 8 });
  } finally {
    await page.mouse.up();
  }
  await expect(target).not.toHaveAttribute("data-drop-target", "true");
  await expect(source).toBeVisible();
  await screenshot(page, testInfo, "workbench-directory-drag-cancelled");

  await failNextFolderMove(page, studio);
  await source.dragTo(target);
  await expect(page.getByRole("alert").filter({ hasText: "移动白板失败。" })).toBeVisible();
  await expect(target).not.toHaveAttribute("data-drop-target", "true");
  await expect(source).toBeVisible();
  await screenshot(page, testInfo, "workbench-directory-drag-failed");
  await target.click();
  await expect(currentFolder(page, "目标")).toHaveAttribute("aria-current", "page");
  await expect(source).toHaveCount(0);
});

test("[WB-FOLDERS-04] 卡片视图展开文件夹显示直属作品，目录名切换右栏", async ({
  page,
  studio,
}, testInfo) => {
  const sidebar = page.getByRole("navigation", { name: "作品库目录", exact: true });
  const parent = openFolderButton(sidebar, "BMS HIL");
  const project = openFolderButton(sidebar, "项目管理");
  const expandParent = button(sidebar, "展开文件夹：BMS HIL");
  const collapseParent = button(sidebar, "折叠文件夹：BMS HIL");
  const expandProject = button(sidebar, "展开文件夹：项目管理");
  const collapseProject = button(sidebar, "折叠文件夹：项目管理");
  const board = openBoardButton(page, newTitle);
  const directoryBoard = button(sidebar, "打开目录中的白板：" + newTitle);

  await page.goto(studio.url);
  await createFolder(page, library, "BMS HIL");
  for (const name of ["手动测试", "设备资源配置", "项目管理"]) {
    await createFolder(page, "BMS HIL", name);
  }
  await runFolderAction(page, "项目管理", "新建白板");
  await expect(titleField(page)).toHaveValue(newTitle);
  await button(page, studio.workbenchBackLabel).click();
  await expect(board).toBeVisible();
  await openFolderButton(sidebar, library).click();
  await collapseParent.click();
  await button(page, "切换为卡片视图").click();
  await expect(button(page, "进入文件夹：BMS HIL")).toBeVisible();

  await test.step("点左栏箭头展开三个子目录，右栏仍显示未归入项目", async () => {
    await expandParent.click();
    await expect(openFolderButton(sidebar, "手动测试")).toBeVisible();
    await expect(openFolderButton(sidebar, "设备资源配置")).toBeVisible();
    await expect(project).toBeVisible();
    await expect(currentFolder(page, "未归入项目")).toHaveAttribute("aria-current", "page");
    await expect(button(page, "进入文件夹：BMS HIL")).toBeVisible();
  });

  await test.step("从左栏进入只有白板的目录，逐项核对选中项、面包屑和箭头", async () => {
    await project.click();
    await expect(project).toHaveAttribute("aria-current", "page");
    await expect(currentFolder(page, "项目管理")).toHaveAttribute("aria-current", "page");
    await expect(board).toBeVisible();
    await expect(directoryBoard).toBeVisible();
    await screenshot(page, testInfo, "workbench-project-folder-leaf");
    await expect(collapseProject).toBeVisible();
    await project.click();
    await expect(project).toHaveAttribute("aria-current", "page");
    await expect(board).toBeVisible();
  });

  await test.step("目录名与箭头互不触发，从右栏卡片进入得到同一位置", async () => {
    await parent.click();
    await parent.press("Enter");
    await expect(project).toBeVisible();
    await collapseParent.click();
    await expect(project).toHaveCount(0);
    await expect(currentFolder(page, "BMS HIL")).toHaveAttribute("aria-current", "page");
    await button(page, "进入文件夹：项目管理").click();
    await expect(project).toHaveAttribute("aria-current", "page");
    await expect(currentFolder(page, "项目管理")).toHaveAttribute("aria-current", "page");
    await expect(board).toBeVisible();
  });

  await test.step("新建第一个子文件夹后显示箭头，展开与折叠保留右栏卡片", async () => {
    await createFolder(page, "项目管理", "交付资料");
    await expect(collapseProject).toBeVisible();
    await screenshot(page, testInfo, "workbench-project-folder-with-child");
    await collapseProject.click();
    await expect(expandProject).toBeVisible();
    await expect(openFolderButton(sidebar, "交付资料")).toHaveCount(0);
    await expect(button(page, "进入文件夹：交付资料")).toBeVisible();
    await expect(board).toBeVisible();
  });

  await test.step("移走最后一个子文件夹后，仍可通过原目录访问直属作品", async () => {
    await expandProject.click();
    await expect(openFolderButton(sidebar, "交付资料")).toBeVisible();
    await studio.moveFixtureChildFolderToRoot("项目管理", "交付资料");
    await createFolder(page, library, "刷新目录");
    await expect(button(page, "进入文件夹：交付资料")).toHaveCount(0);
    await expect(openFolderButton(sidebar, "交付资料")).toHaveCount(1);
    await expect(collapseProject).toBeVisible();
    await expect(directoryBoard).toBeVisible();
    await expect(currentFolder(page, "项目管理")).toHaveAttribute("aria-current", "page");
    await expect(board).toBeVisible();
    await screenshot(page, testInfo, "workbench-project-folder-after-child-relocation");
  });
});

test("[WB-FOLDERS-05] 目录按名称排列，编辑白板不打乱阅读顺序，改名和固定后重新定位", async ({
  page,
  studio,
}, testInfo) => {
  const parent = "阅读顺序";
  const titles = ["01", "02", "03", "04", "05", "06", "07", "08"];
  const folders = ["资料 2", "资料 10"];
  const back = button(page, studio.workbenchBackLabel);
  const panel = page.getByRole("region", { name: "当前文件夹", exact: true });
  const entries = panel
    .getByRole("button", { name: /^进入文件夹：/u })
    .or(panel.getByRole("heading", { level: 3 }));

  await test.step("在同一目录依次新建 01 至 08，再逆序创建两个子文件夹", async () => {
    await page.goto(studio.url);
    await createFolder(page, library, parent);
    await openFolderButton(page, parent).click();
    await button(page, "切换为卡片视图").click();
    for (const title of titles) {
      await runFolderAction(page, parent, "新建白板");
      const input = titleField(page);
      await expect(input).toHaveValue(newTitle);
      await input.fill(title);
      await input.press("Enter");
      await expect(input).toHaveAttribute("title", title);
      await back.click();
      await expect(openBoardButton(panel, title)).toBeVisible();
    }
    await screenshot(page, testInfo, "numbered-boards-created");
    await expect(entries).toHaveText(titles);
    await createFolder(page, parent, "资料 10");
    await createFolder(page, parent, "资料 2");
    await expect(entries).toHaveText([...folders, ...titles]);
  });

  await test.step("编辑 05 的正文并重开目录，核对卡片、列表和左侧目录", async () => {
    await openBoardButton(panel, "05").click();
    const canvas = page.getByRole("region", { name: "05", exact: true });
    await canvas.dblclick({ position: { x: 370, y: 250 } });
    const editor = page.getByRole("textbox", { name: "编辑文字", exact: true });
    await editor.fill("第五张白板已更新");
    await editor.press("Escape");
    await expect(page.getByText("第五张白板已更新", { exact: true })).toBeVisible();
    await expect(page.getByRole("status", { name: "已保存", exact: true })).toBeVisible();
    await back.click();
    await openFolderButton(page, library).click();
    await button(panel, "进入文件夹：" + parent).click();
    await expect(entries).toHaveText([...folders, ...titles]);
    await screenshot(page, testInfo, "numbered-boards-after-edit");
    await button(page, "切换为明亮主题").click();
    await expect(button(page, "切换为暗色主题")).toBeVisible();
    await button(page, "切换为列表视图").click();
    await expect(entries).toHaveText([...folders, ...titles]);
    const tree = page.getByRole("navigation", { name: "作品库目录", exact: true });
    await expect(
      tree.getByRole("button", { name: /^(?:查看未归入项目$|打开(?:文件夹|目录中的白板)：)/u }),
    ).toHaveText(["未归入项目", parent, ...folders, ...titles]);
    await screenshot(page, testInfo, "numbered-folder-list");
    await openBoardButton(panel, "05").click();
    await expect(page.getByText("第五张白板已更新", { exact: true })).toBeVisible();
    await back.click();
  });

  await test.step("把 01 改为 10 再固定，核对名称位置和文件夹优先级", async () => {
    await runBoardAction(page, "01", "重命名");
    const dialog = page.getByRole("dialog", { name: "重命名作品", exact: true });
    await dialog.getByRole("textbox", { name: "作品名称", exact: true }).fill("10");
    await button(dialog, "保存").click();
    await expect(entries).toHaveText([...folders, ...titles.slice(1), "10"]);
    await runBoardAction(page, "10", "固定");
    await expect(entries).toHaveText([...folders, "10", ...titles.slice(1)]);
    await screenshot(page, testInfo, "numbered-folder-pinned-first");
  });
});

test("[WB-FOLDERS-06] 作品库根目录加载下一页时仍按数字大小连续排列", async ({
  page,
  studio,
}, testInfo) => {
  const titles = Array.from({ length: 62 }, (_, index) => `章节 ${index + 1}`);
  await studio.seedBoards(titles.map((title) => ({ title })));
  await page.goto(studio.url);
  await enterUnassigned(page);
  const panel = page.getByRole("region", { name: "当前文件夹", exact: true });
  const headings = panel.getByRole("heading", { level: 3 });
  const more = button(panel, "加载更多");
  await expect(more).toBeVisible();
  const count = await headings.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(titles.length);
  await expect(headings).toHaveText(titles.slice(0, count));
  await more.click();
  await expect(headings).toHaveText(titles);
  await expect(more).toHaveCount(0);
  await screenshot(page, testInfo, "numbered-folder-next-page");
});

test("[WB-FOLDERS-07] 离线展开文件夹，重连后自动显示下级并保留当前位置", async ({
  page,
  studio,
}, testInfo) => {
  await page.goto(studio.url);
  await createFolder(page, library, "调研记录");
  await createFolder(page, "调研记录", "第一轮访谈");
  await page.reload();
  await enterUnassigned(page);
  const tree = page.getByRole("navigation", { name: "作品库目录", exact: true });
  const expand = button(tree, "展开文件夹：调研记录");
  const collapse = button(tree, "折叠文件夹：调研记录");
  const child = openFolderButton(tree, "第一轮访谈");
  await expect(expand).toBeVisible();
  await setRoomConnectionOffline(page, studio, true);
  try {
    await expand.press("Enter");
    await expect(tree).toContainText("读取文件夹失败");
    await expect(button(tree, "重试")).toBeVisible();
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await expect(openFolderButton(tree, library)).toHaveAttribute("aria-current", "page");
    await screenshot(page, testInfo, "folder-offline");
  } finally {
    await setRoomConnectionOffline(page, studio, false);
  }
  await expect(child).toBeVisible();
  await expect(tree).not.toContainText("读取文件夹失败");
  await expect(button(tree, "重试")).toHaveCount(0);
  await expect(openFolderButton(tree, library)).toHaveAttribute("aria-current", "page");
  await expect(collapse).toBeFocused();
  await screenshot(page, testInfo, "folder-reconnected");
  await child.press("Enter");
  await expect(currentFolder(page, "第一轮访谈")).toHaveAttribute("aria-current", "page");
});
