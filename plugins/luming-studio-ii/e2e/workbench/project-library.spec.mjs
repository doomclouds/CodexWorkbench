import {
  deferTagFolderReads,
  expect,
  failNextTagWrite,
  observe,
  observeTagFolderRendering,
  readCardCover,
  readTagChipColor,
  screenshot,
  test,
  workTitleFits,
} from "../support/studio.mjs";

const records = "走查记录";
const nested = "第一轮";
const merchant = "商户端";
const operations = "运营端";
const prototype = "设计原型";
const requirements = "需求梳理";
const checkout = "结算页";
const checkoutPage = "打开 HTML 页面：结算页";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function folder(page, name) {
  return button(page, "打开文件夹：" + name);
}

function sketch(scope) {
  return button(scope, "打开白板：结算页草图");
}

function project(scope, name) {
  return button(scope, "打开项目：" + name);
}

function action(scope, name) {
  return scope.getByRole("menuitem", { name, exact: true });
}

function textbox(scope, name) {
  return scope.getByRole("textbox", { name, exact: true });
}

function filterTrigger(page) {
  return button(page, "筛选作品");
}

function tagOption(page, name) {
  return page.getByRole("menuitemcheckbox", { name, exact: true });
}

function tagChip(page, name) {
  return button(page, "按标签筛选：" + name);
}

function workRow(page, work) {
  return page.getByRole("article").filter({ has: work });
}

function conditions(page) {
  return page.getByRole("group", { name: "筛选条件", exact: true });
}

async function applyFilterTag(page, tag) {
  await filterTrigger(page).click();
  await tagOption(page, tag).click();
  await page.keyboard.press("Escape");
}

async function openTagEditor(page, title = checkout) {
  await button(page, "打开 HTML 页面：" + title).hover();
  await button(page, "管理作品：" + title).click();
  await action(page, "编辑标签").click();
  return page.getByRole("dialog", { name: "编辑标签", exact: true });
}

async function openTagManager(page) {
  await button(page, "管理项目：" + merchant).click();
  await action(page, "管理标签").click();
  return page.getByRole("dialog", { name: "管理标签", exact: true });
}

async function manageTag(dialog, name, operation) {
  await button(dialog, "管理标签：" + name).click();
  await action(dialog, operation).click();
}

async function enterMerchant(page, studio, width, cards) {
  await page.setViewportSize({ width, height: 820 });
  await page.goto(studio.url);
  if (cards) {
    await button(page, "切换为卡片视图").click();
  }
  const merchantProject = project(page, merchant);
  await merchantProject.click();
  await expect(merchantProject).toHaveAttribute("aria-current", "page");
}

async function setScope(page, scope) {
  await button(page, "筛选作品").click();
  await page.getByRole("menuitemradio", { name: scope, exact: true }).click();
}

async function deleteDialog(page) {
  await button(page, "管理文件夹：" + records).click();
  await page.getByRole("menuitem", { name: "删除文件夹", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "删除文件夹「走查记录」？", exact: true });
  const recursive = dialog.getByRole("checkbox", {
    name: "同时删除所有子文件夹和作品",
    exact: true,
  });
  await expect(recursive).toBeVisible();
  await expect(recursive).not.toBeChecked();
  return { dialog, recursive };
}

test("[WB-PROJECT-01] 宽窗项目检索同时找到交互页面与子目录草图", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 1366, true);
  const html = button(page, checkoutPage);
  await test.step("按标签与标题从商户端找到两类作品", async () => {
    await applyFilterTag(page, prototype);
    await button(page, "搜索作品").click();
    await page.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill("结算页");
    await expect(html).toHaveCount(1);
    await expect(sketch(page)).toBeVisible();
    await expect(button(page, "打开白板：付款需求")).toHaveCount(0);
    await expect
      .poll(() => readCardCover(sketch(page)), { timeout: 20000 })
      .toMatchObject({
        state: "ready",
      });
    await expect
      .poll(() => readCardCover(html), { timeout: 20000 })
      .toMatchObject({
        state: "ready",
      });
    await screenshot(page, testInfo, "project-scoped-search");
  });
  await test.step("在同一项目、标签和标题条件下切换作品形式", async () => {
    await setScope(page, "仅 HTML 页面");
    await expect(sketch(page)).toHaveCount(0);
    await expect(html).toHaveCount(1);
    await screenshot(page, testInfo, "project-html-format");
    await setScope(page, "仅白板");
    await expect(html).toHaveCount(0);
    await expect(sketch(page)).toBeVisible();
    await setScope(page, "全部形式");
    await expect(html).toBeVisible();
  });
  await test.step("重开商户端原型并核对作品 ID", async () => {
    await html.click();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(fixture.pageId);
  });
});

test("[WB-PROJECT-02] 窄窗停用再撤销项目标签，保留白板、原路径和其他标签", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 400, false);
  const panel = await openTagManager(page);
  await manageTag(panel, prototype, "停用");
  await expect(panel.getByText(/2\s*件作品/u).last()).toBeVisible();
  await screenshot(page, testInfo, "project-narrow-tag-retire-preview");
  await button(panel, "确认停用").click();
  const undo = button(panel, "撤销停用：" + prototype);
  await expect(undo).toBeVisible();
  await screenshot(page, testInfo, "project-narrow-tag-retired");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button(page, checkoutPage)).toBeVisible();
  await filterTrigger(page).click();
  await expect(tagOption(page, prototype)).toHaveCount(0);
  await tagOption(page, requirements).click();
  await page.keyboard.press("Escape");
  await expect(sketch(page)).toBeVisible();
  await expect(button(page, "打开白板：付款需求")).toBeVisible();
  await project(page, operations).click();
  await expect(tagChip(page, prototype)).toBeVisible();
  await project(page, merchant).click();
  await openTagManager(page);
  await undo.click();
  await expect(undo).toHaveCount(0);
  await page.keyboard.press("Escape");
  await applyFilterTag(page, prototype);
  await expect(sketch(page)).toBeVisible();
  await expect(button(page, checkoutPage)).toBeVisible();
  await screenshot(page, testInfo, "project-narrow-tag-restored");
  await button(conditions(page), "移除标签：" + prototype).click();
  await folder(page, records).click();
  await folder(page, nested).click();
  await expect(sketch(page)).toBeVisible();
  await sketch(page).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(fixture.sketchId);
});

test("[WB-PROJECT-03] 删除文件夹默认只移除一层并保留子文件夹内的作品", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 400, true);
  const { dialog } = await deleteDialog(page);
  await screenshot(page, testInfo, "project-folder-keep-contents");
  await button(dialog, "删除文件夹").click();
  await expect(dialog).toBeHidden();
  await expect(folder(page, records)).toHaveCount(0);
  await expect(button(page, "打开 HTML 页面：交付清单")).toBeVisible();
  await folder(page, nested).click();
  await expect(sketch(page)).toBeVisible();
  await screenshot(page, testInfo, "project-folder-child-promoted");
  await sketch(page).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(fixture.sketchId);
});

test("[WB-PROJECT-04] 递归删除后整组恢复到原目录，之前单独回收的白板仍在回收站", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 1366, false);
  const { dialog, recursive } = await deleteDialog(page);
  await recursive.check();
  await expect(dialog.getByText(/将一起移到回收站/u)).toBeVisible();
  await screenshot(page, testInfo, "project-folder-recycle-tree");
  await button(dialog, "移到回收站").click();
  await expect(dialog).toBeHidden();
  await expect(folder(page, records)).toHaveCount(0);
  await setScope(page, "回收站");
  const restore = page.getByRole("button", { name: /^恢复文件夹：走查记录(?:$| · )/u });
  await expect(restore).toBeVisible();
  await screenshot(page, testInfo, "project-folder-recycle-batch");
  await restore.click();
  await expect(restore).toHaveCount(0);
  await expect(page.getByText("已单独回收", { exact: true })).toBeVisible();
  await page.goto(studio.url);
  await project(page, merchant).click();
  await folder(page, records).click();
  await expect(button(page, "打开 HTML 页面：交付清单")).toBeVisible();
  await folder(page, nested).click();
  await expect(sketch(page)).toBeVisible();
  await expect(button(page, "打开白板：已单独回收")).toHaveCount(0);
  await screenshot(page, testInfo, "project-folder-original-path");
  await sketch(page).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(fixture.sketchId);
});

test("[WB-PROJECT-05] 在一个项目新建作品后，另一个窗口的同名搜索仍按自己的项目限定", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 1366, true);
  const peer = await page.context().newPage();
  await peer.goto(studio.url);
  await project(peer, operations).click();
  await button(page, "新建作品").click();
  await page.getByRole("menuitem", { name: "HTML 页面", exact: true }).click();
  await expect(page).toHaveURL(/[?&]page=/u);
  const id = new URL(page.url()).searchParams.get("page");
  await button(page, "返回工作台").click();
  await button(page, "搜索作品").click();
  await page.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill("未命名 HTML 页面");
  const created = button(page, "打开 HTML 页面：未命名 HTML 页面");
  await expect(created).toBeVisible();
  await button(peer, "搜索作品").click();
  await peer.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill("未命名 HTML 页面");
  await expect(
    peer.getByRole("heading", { name: "没有找到匹配的作品", exact: true }),
  ).toBeVisible();
  await expect(button(peer, "打开 HTML 页面：未命名 HTML 页面")).toHaveCount(0);
  await screenshot(page, testInfo, "project-created-in-selected-window");
  await screenshot(peer, testInfo, "project-other-window-independent-search");
  await created.click();
  await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(id);
});

test("[WB-PROJECT-06] 400 像素卡片视图从项目切到全库并区分同名作品", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  await page.setViewportSize({ width: 400, height: 820 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(studio.url);
  await button(page, "切换为卡片视图").click();
  await test.step("从项目卡进入商户端并检查项目入口", async () => {
    await button(page, "进入项目：" + merchant).click();
    const selected = project(page, merchant);
    await expect(selected).toHaveAttribute("aria-current", "page");
    await expect(selected.getByText("所选项目", { exact: true })).toHaveCount(0);
    await expect
      .poll(() => workTitleFits(selected.getByText(merchant, { exact: true })))
      .toBe(true);
    await button(page, "展开项目：" + merchant).click();
    const ordinaryFolder = folder(page, records);
    await expect(ordinaryFolder).toBeVisible();
    const manage = button(page, "管理项目：" + merchant);
    const bounds = await manage.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(400);
    await manage.click();
    const menu = page.getByRole("menu", { name: "管理项目：" + merchant, exact: true });
    await expect(menu.getByRole("menuitem", { name: "新建白板", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /删除|归档/u })).toHaveCount(0);
    await screenshot(page, testInfo, "project-narrow-project-menu");
    await page.keyboard.press("Escape");
  });

  await test.step("显式切到全库搜索，按项目区分两份同名 HTML", async () => {
    await button(page, "切换为列表视图").click();
    await button(page, "搜索作品").click();
    await page.getByRole("textbox", { name: "搜索作品名称", exact: true }).fill("结算页");
    await expect(button(page, checkoutPage)).toHaveCount(1);
    await button(page, "筛选作品").click();
    await action(page, "全部项目").click();

    const results = page.getByRole("region", { name: "作品管理", exact: true });
    const checkout = button(results, checkoutPage);
    await expect(checkout).toHaveCount(2);
    for (const name of [merchant, operations]) {
      const result = workRow(results, button(page, checkoutPage)).filter({ hasText: name });
      await expect(result).toBeInViewport();
      const title = result.getByRole("heading", { name: "结算页", exact: true });
      await expect.poll(() => workTitleFits(title)).toBe(true);
    }
    await screenshot(page, testInfo, "project-narrow-global-search");
  });
});

for (const [id, layout, mode] of [
  ["WB-PROJECT-10", "卡片", "cards"],
  ["WB-PROJECT-11", "列表", "list"],
]) {
  test(`[${id}] ${layout}模式从项目树打开直属文件夹及作品`, async ({ page, studio }, testInfo) => {
    const name = "CodexWorkbench";
    const fixture = await studio.seedProjectLibrary({ name });
    await page.goto(studio.url);
    if (mode === "cards") {
      await button(page, "切换为卡片视图").click();
    }

    const tree = page.getByRole("navigation", { name: "作品库目录", exact: true });
    const current = page.getByRole("region", { name: "当前文件夹", exact: true });
    const projectEntry = project(tree, name);
    const htmlInTree = button(tree, "打开目录中的HTML 页面：结算页");
    const childHtml = button(tree, "打开目录中的HTML 页面：交付清单");
    const nestedBoard = button(tree, "打开目录中的白板：结算页草图");
    const rootHtml = button(current, checkoutPage);
    const childHtmlInPane = button(current, "打开 HTML 页面：交付清单");
    const rootFolder = button(current, "进入文件夹：" + records);

    await test.step("展开项目，核对项目名、直属节点和右侧展示", async () => {
      await expect(htmlInTree).toHaveCount(0);
      await projectEntry.click();
      await expect(projectEntry).toHaveAttribute("aria-current", "page");
      await expect(tree.getByText("所选项目", { exact: true })).toHaveCount(0);
      const projectTitle = projectEntry.getByText(name, { exact: true });
      await expect.poll(() => workTitleFits(projectTitle, { singleLine: true })).toBe(true);
      await expect(folder(tree, records)).toBeVisible();
      await expect(htmlInTree).toBeVisible();
      await expect(button(tree, "打开目录中的白板：付款需求")).toBeVisible();
      await expect(childHtml).toHaveCount(0);
      await expect(nestedBoard).toHaveCount(0);
      await expect(rootHtml).toBeVisible();
      await expect
        .poll(() => readCardCover(rootHtml))
        .toMatchObject({
          state: mode === "cards" ? "ready" : "empty",
        });
      await screenshot(page, testInfo, "project-tree-" + mode);
      await expect(rootFolder).toBeVisible();
      await expect(button(current, "打开白板：付款需求")).toBeVisible();
      await expect(childHtmlInPane).toHaveCount(0);
      await expect(sketch(current)).toHaveCount(0);
      await expect(current.getByRole("article")).toHaveCount(2);
    });

    await test.step("用箭头展开和折叠子文件夹，右侧继续显示所选项目", async () => {
      await button(tree, "展开文件夹：" + records).click();
      await expect(childHtml).toBeVisible();
      await expect(folder(tree, nested)).toBeVisible();
      await expect(nestedBoard).toHaveCount(0);
      await expect(rootHtml).toBeVisible();
      await expect(rootFolder).toBeVisible();
      await expect(childHtmlInPane).toHaveCount(0);
      await expect(sketch(current)).toHaveCount(0);
      await button(tree, "折叠文件夹：" + records).click();
      await expect(childHtml).toHaveCount(0);
      await expect(folder(tree, nested)).toHaveCount(0);
      await expect(htmlInTree).toBeVisible();
      await expect(projectEntry).toHaveAttribute("aria-current", "page");
      await expect(current.getByRole("article")).toHaveCount(2);
    });

    await test.step("筛选和搜索跨目录，清除条件后恢复当前目录", async () => {
      await applyFilterTag(page, prototype);
      await expect(sketch(current)).toBeVisible();
      await button(page, "搜索作品").click();
      await textbox(page, "搜索作品名称").fill("结算页草图");
      await expect(sketch(current)).toBeVisible();
      await expect(rootHtml).toHaveCount(0);
      await button(conditions(page), "清除关键词").click();
      await button(conditions(page), "移除标签：" + prototype).click();
      await expect(rootHtml).toBeVisible();
      await expect(rootFolder).toBeVisible();
      await expect(sketch(current)).toHaveCount(0);
    });

    await test.step("鼠标打开 HTML，返回后从子目录用键盘打开原白板", async () => {
      await htmlInTree.click();
      await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(fixture.pageId);
      await button(page, "返回工作台").click();
      await expect(projectEntry).toHaveAttribute("aria-current", "page");
      const recordsFolder = folder(tree, records);
      await recordsFolder.click();
      await expect(recordsFolder).toHaveAttribute("aria-current", "page");
      await expect(rootHtml).toHaveCount(0);
      await expect(childHtmlInPane).toBeVisible();
      await expect(button(current, "进入文件夹：" + nested)).toBeVisible();
      await expect(sketch(current)).toHaveCount(0);
      await screenshot(page, testInfo, "project-child-" + mode);
      await folder(tree, nested).click();
      await expect(nestedBoard).toBeVisible();
      await expect(sketch(current)).toBeVisible();
      await nestedBoard.press("Enter");
      await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(fixture.sketchId);
    });
  });
}

test("[WB-TAG-01] 单件作品可添加已有标签及原地新建，失败后保留选择并可重试", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 1366, false);
  const editor = await openTagEditor(page);
  const existing = editor.getByRole("checkbox", { name: requirements, exact: true });
  const original = editor.getByRole("checkbox", { name: prototype, exact: true });
  const find = textbox(editor, "查找或新建标签");
  const review = "待评审";
  const create = button(editor, "新建「" + review + "」并添加");

  await test.step("勾选项目已有标签，再输入新名称并取消", async () => {
    await expect(original).toBeChecked();
    await expect(existing).not.toBeChecked();
    await existing.click();
    await expect(existing).toBeChecked();
    await expect(original).toBeChecked();
    await screenshot(page, testInfo, "tag-editor-applied-existing");
    await find.fill(review);
    await expect(create).toBeVisible();
    await find.press("Escape");
    await expect(editor).toBeHidden();
    await openTagEditor(page);
    await expect(existing).toBeChecked();
    await expect(editor.getByRole("checkbox", { name: review, exact: true })).toHaveCount(0);
  });

  await test.step("新建失败只影响该操作，显式重试后创建并关联", async () => {
    await find.fill(review);
    await failNextTagWrite(page, studio);
    await create.click();
    await expect(editor.getByRole("alert")).toBeVisible();
    await expect(find).toHaveValue(review);
    await screenshot(page, testInfo, "tag-inline-create-retry");
    await create.click();
    await find.fill("");
    const applied = editor.getByRole("checkbox", { name: review, exact: true });
    await expect(applied).toBeChecked();
    await expect(original).toBeChecked();
    await expect(existing).toBeChecked();
    await screenshot(page, testInfo, "tag-inline-create-saved");
    await existing.click();
    await expect(existing).not.toBeChecked();
    await expect(applied).toBeChecked();
    await page.keyboard.press("Escape");
  });

  await page.reload();
  await project(page, merchant).click();
  await openTagEditor(page);
  await expect(editor.getByRole("checkbox", { name: review, exact: true })).toBeChecked();
  await expect(original).toBeChecked();
  await expect(existing).not.toBeChecked();
  await page.keyboard.press("Escape");
  await applyFilterTag(page, requirements);
  await expect(sketch(page)).toBeVisible();
  await expect(button(page, checkoutPage)).toHaveCount(0);
  await button(conditions(page), "移除标签：" + requirements).click();
  await button(page, checkoutPage).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(fixture.pageId);
});

test("[WB-TAG-02] 项目标签重命名和改色同步到作品，其他项目同名标签仍独立", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 1366, false);
  const renamed = "交互原型";
  const panel = await openTagManager(page);
  const labelRow = panel.getByRole("listitem").filter({ hasText: prototype });
  await expect(labelRow.getByText("2 件", { exact: true })).toBeVisible();
  await screenshot(page, testInfo, "tag-manager-counts");

  await test.step("同项目重名时保留原名称，再为同一标签保存新名称", async () => {
    await manageTag(panel, prototype, "重命名");
    const name = textbox(panel, "标签名称");
    await expect(name).toHaveValue(prototype);
    await name.fill(requirements);
    await button(panel, "保存").click();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(panel.getByText("已有同名标签，请使用其他名称。", { exact: true })).toBeVisible();
    await expect(button(panel, "管理标签：" + prototype)).toBeVisible();
    await name.fill(renamed);
    await button(panel, "保存").click();
    await expect(button(panel, "管理标签：" + renamed)).toBeVisible();
  });

  await test.step("给同一个标签换色并重开管理界面核对保存值", async () => {
    await manageTag(panel, renamed, "更改颜色");
    const purple = panel.getByRole("radio", { name: "紫色", exact: true });
    await purple.click();
    await button(panel, "保存").click();
    await expect(purple).toBeHidden();
    await screenshot(page, testInfo, "tag-manager-renamed-and-colored");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await tagChip(workRow(page, button(page, checkoutPage)), renamed).click();
    await expect(button(conditions(page), "移除标签：" + renamed)).toBeVisible();
    await expect(tagChip(page, renamed)).toHaveCount(2);
    await expect(tagChip(page, prototype)).toHaveCount(0);
    for (const work of [button(page, checkoutPage), sketch(page)]) {
      const chip = tagChip(workRow(page, work), renamed);
      await expect.poll(() => readTagChipColor(chip)).toBe("rgb(167, 134, 197)");
    }
    await screenshot(page, testInfo, "tag-renamed-visible-on-both-works");

    await openTagManager(page);
    await manageTag(panel, renamed, "更改颜色");
    await expect(purple).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await project(page, operations).click();
    await expect(tagChip(page, prototype)).toBeVisible();
    await expect(tagChip(page, renamed)).toHaveCount(0);
  });
});

test("[WB-TAG-03] 窄窗从子目录组合标签、关键词及形式，并可清除条件和检索全库", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 400, false);
  await folder(page, records).click();
  const html = button(page, checkoutPage);
  const payment = button(page, "打开白板：付款需求");
  const untagged = button(page, "打开 HTML 页面：交付清单");
  const filters = filterTrigger(page);
  const match = (name) => page.getByRole("menuitemradio", { name, exact: true });

  await test.step("键盘进入筛选，两项默认全部匹配，再切到任一匹配", async () => {
    await filters.press("Enter");
    await tagOption(page, prototype).press("Space");
    await tagOption(page, requirements).press("Space");
    await expect(match("全部匹配")).toBeChecked();
    await screenshot(page, testInfo, "tag-narrow-filter-options");
    await page.keyboard.press("Escape");
    await expect(filters).toBeFocused();
    await expect(sketch(page)).toBeVisible();
    await expect(html).toHaveCount(0);
    await expect(payment).toHaveCount(0);
    await expect(conditions(page).getByText("范围：" + merchant, { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "tag-narrow-match-all");

    await filters.click();
    await match("任一匹配").click();
    await page.keyboard.press("Escape");
    await expect(html).toHaveCount(1);
    await expect(sketch(page)).toHaveCount(1);
    await expect(payment).toHaveCount(1);
    await expect(untagged).toHaveCount(0);
    await screenshot(page, testInfo, "tag-narrow-match-any");
  });

  await test.step("保留其他筛选，查找无标签作品并逐项移除条件", async () => {
    await button(page, "搜索作品").click();
    const search = textbox(page, "搜索作品名称");
    await search.fill(checkout);
    await setScope(page, "仅 HTML 页面");
    await expect(html).toHaveCount(1);
    await expect(sketch(page)).toHaveCount(0);
    await expect(payment).toHaveCount(0);

    await filters.click();
    await tagOption(page, "无标签").click();
    await expect(tagOption(page, prototype)).not.toBeChecked();
    await expect(tagOption(page, requirements)).not.toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "没有找到匹配的作品" })).toBeVisible();
    await expect(search).toHaveValue(checkout);
    await button(conditions(page), "清除关键词").click();
    await expect(untagged).toBeVisible();
    await expect(html).toHaveCount(0);
    await screenshot(page, testInfo, "tag-narrow-untagged");
    await button(conditions(page), "移除无标签条件").click();
    await button(conditions(page), "移除作品形式").click();
  });

  await test.step("切到全部项目后保留关键词，并清除项目标签", async () => {
    await applyFilterTag(page, prototype);
    await button(page, "搜索作品").click();
    const search = textbox(page, "搜索作品名称");
    await search.fill(checkout);
    await expect(html).toHaveCount(1);
    await filters.click();
    await action(page, "全部项目").click();
    await expect(search).toHaveValue(checkout);
    await expect(button(conditions(page), "移除标签：" + prototype)).toHaveCount(0);
    await expect(html).toHaveCount(2);
    await expect(workRow(page, html).filter({ hasText: merchant })).toBeInViewport();
    await expect(workRow(page, html).filter({ hasText: operations })).toBeInViewport();
    await screenshot(page, testInfo, "tag-narrow-all-projects");
  });
});

test("[WB-TAG-04] 400 像素列表标签可用键盘编辑及筛选，并打开原作品", async ({
  page,
  studio,
}, testInfo) => {
  const fixture = await studio.seedProjectLibrary();
  await enterMerchant(page, studio, 400, false);
  const work = button(page, checkoutPage);
  const title = work.getByRole("heading", { name: checkout, exact: true });
  const menu = button(page, "管理作品：" + checkout);
  await expect.poll(() => workTitleFits(title)).toBe(true);
  await menu.press("Enter");
  await action(page, "编辑标签").press("Enter");
  const editor = page.getByRole("dialog", { name: "编辑标签", exact: true });
  const find = textbox(editor, "查找或新建标签");
  const additional = editor.getByRole("checkbox", { name: requirements, exact: true });
  await expect(find).toBeFocused();
  await additional.press("Space");
  await expect(additional).toBeChecked();
  await find.fill("待评审");
  await find.press("Enter");
  await expect(editor.getByRole("checkbox", { name: "待评审", exact: true })).toBeChecked();
  const bounds = await editor.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(400);
  await screenshot(page, testInfo, "tag-narrow-keyboard-editor");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(menu).toBeFocused();
  const row = workRow(page, work);
  const overflow = button(row, "查看另外 1 个标签");
  await page.keyboard.press("Shift+Tab");
  await expect(overflow).toBeFocused();
  await expect(overflow).toBeInViewport();
  await overflow.press("Enter");
  await expect(button(row, "收起另外 1 个标签")).toBeFocused();
  await expect(row.getByRole("button", { name: /^按标签筛选：/u })).toHaveCount(3);
  await screenshot(page, testInfo, "tag-narrow-overflow-expanded");
  const chip = tagChip(row, requirements);
  await chip.press("Enter");
  await expect(button(conditions(page), "移除标签：" + requirements)).toBeVisible();
  await expect(sketch(page)).toBeVisible();
  await work.press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(fixture.pageId);
});

for (const [id, layout, cards] of [
  ["WB-TAG-05", "列表", false],
  ["WB-TAG-06", "卡片", true],
]) {
  test(`[${id}] ${layout}布局勾选和取消标签时保留已展开的子目录和作品`, async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedProjectLibrary();
    await enterMerchant(page, studio, 1366, cards);
    await folder(page, records).click();
    await expect(folder(page, nested)).toBeVisible();
    const workTitle = "交付清单";
    const work = button(page, "打开 HTML 页面：" + workTitle);
    const editor = await openTagEditor(page, workTitle);
    const option = editor.getByRole("checkbox", { name: prototype, exact: true });
    const chip = tagChip(workRow(page, work), prototype);
    const loading = page.getByText("正在读取文件夹", { exact: true });
    await expect(option).not.toBeChecked();
    await expect(loading).toHaveCount(0);

    const observations = [];
    for (const [label, checked] of [
      ["add", true],
      ["remove", false],
    ]) {
      const probe = await observeTagFolderRendering(page, { workTitle, childFolder: nested });
      const deferred = await deferTagFolderReads(page, studio);
      const evidence = (cards ? "grid" : "list") + "-tag-" + label;
      try {
        await option.click();
        await expect(option).toBeChecked({ checked });
        const during = await probe.read();
        const showsLoading = during.some(({ loading }) => loading.length > 0);
        await screenshot(page, testInfo, evidence + (showsLoading ? "-loading" : "-stable"));
      } finally {
        await deferred.release();
      }
      await expect(chip).toHaveCount(checked ? 1 : 0);
      await expect(loading).toHaveCount(0);
      await expect(editor).toBeVisible();
      await expect(work).toBeVisible();
      await expect(folder(page, nested)).toBeVisible();
      const states = await probe.stop();
      await observe(testInfo, evidence, { deferredFolderReads: deferred.count(), states });
      await screenshot(page, testInfo, evidence + "-settled");
      observations.push(...states);
    }

    expect(observations.flatMap(({ loading }) => loading)).toEqual([]);
    expect(observations.every(({ work, child, editor }) => work && child && editor)).toBe(true);
  });
}
