import { expect, htmlPageFrame, screenshot, test } from "../support/studio.mjs";

const workTitle = "已保存的 HTML 页面";
const folderPageTitle = "发布检查页面";
const untitledPage = "未命名 HTML 页面";
const library = "作品库";
const source = `<!doctype html>
<meta charset="utf-8">
<main>
  <h1>发布计数器</h1>
  <p id="access">正在核对隔离</p><button id="add">增加次数</button><p id="count">次数：0</p>
</main>
<script>
  const access = document.getElementById('access');
  try {
    access.textContent = parent.document.title ? '可读取宿主' : '可访问宿主';
  } catch (error) {
    access.textContent = '宿主文档已隔离';
  }
  let count = 0;
  document.getElementById('add').addEventListener('click', () => {
    document.getElementById('count').textContent = '次数：' + (++count);
  });
</script>`;

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function heading(scope, name) {
  return scope.getByRole("heading", { name, exact: true });
}

async function runMenuAction(page, label, action) {
  await button(page, label).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

async function chooseScope(page, name) {
  await button(page, "筛选作品").click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

function openFolder(scope, name) {
  return button(scope, "打开文件夹：" + name);
}

function pageCard(page, name) {
  return button(page, "打开 HTML 页面：" + name);
}

async function addFolder(page, parent, title) {
  await runMenuAction(page, "管理文件夹：" + parent, "新建子文件夹");
  const dialog = page.getByRole("dialog", { name: "新建文件夹", exact: true });
  await dialog.getByRole("textbox", { name: "文件夹名称", exact: true }).fill(title);
  await button(dialog, "创建").click();
  await expect(dialog).toBeHidden();
  await openFolder(page, title).click();
}

async function expectSavedPage(page, title) {
  const frame = htmlPageFrame(page);
  await expect(heading(frame, title)).toBeVisible();
  await expect(frame.getByText("宿主文档已隔离", { exact: true })).toBeVisible();
  await expect(frame.getByText("次数：0", { exact: true })).toBeVisible();
  await button(frame, "增加次数").click();
  await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
}

async function newPageAddress(page) {
  await expect(heading(page, untitledPage)).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBeTruthy();
  await expect(button(page, "编辑源码")).toHaveCount(0);
  await expect(button(page, "修订历史")).toHaveCount(0);

  return page.url();
}

test("[WB-HTML-WORK-01] 已保存的 HTML 页面可隔离运行，服务更新在查看时生效", async ({
  page,
  studio,
}, testInfo) => {
  const work = await studio.seedHtmlPage({ title: workTitle, source });
  await page.goto(studio.url);

  await test.step("核对工作台创建入口，打开已有 HTML 作品", async () => {
    await expect(button(page, "新建 HTML 页面")).toBeEnabled();
    await button(page, "新建作品").click();
    const menu = page.getByRole("menu", { name: "新建作品", exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "HTML 页面", exact: true })).toBeEnabled();
    await expect(menu.getByRole("menuitem", { name: "导入 HTML 页面", exact: true })).toHaveCount(
      0,
    );
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await pageCard(page, workTitle).click();
    await expect(heading(page, workTitle)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(work.id);
  });
  const url = page.url();

  await test.step("浏览器界面提供隔离查看和页面内部交互", async () => {
    await expect(button(page, "编辑源码")).toHaveCount(0);
    await expect(button(page, "修订历史")).toHaveCount(0);
    await expect(button(page, "导入 HTML")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "HTML 源码", exact: true })).toHaveCount(0);
    await expectSavedPage(page, "发布计数器");
    await screenshot(page, testInfo, "html-page-viewer-isolated");
  });

  const updatedTitle = "新版发布计数器";
  await test.step("通过页面服务保存新版，在当前查看页读到更新", async () => {
    await studio.saveHtmlPage(work, source.replace("发布计数器", updatedTitle));
    await expectSavedPage(page, updatedTitle);
    await expect(heading(htmlPageFrame(page), "发布计数器")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await screenshot(page, testInfo, "html-page-live-revision");
  });

  await test.step("返回工作台并从原作品入口重开新版", async () => {
    await button(page, "返回工作台").click();
    await pageCard(page, workTitle).click();
    await expect(page).toHaveURL(url);
    await expectSavedPage(page, updatedTitle);
  });
});

test("[WB-HTML-WORK-02] HTML 页面与白板共用嵌套目录、固定和回收，保留原作品地址", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedHtmlPage({
    title: folderPageTitle,
    source: "<main><h1>发布检查清单</h1><p>已保存的 HTML 工作成果。</p></main>",
  });
  await page.goto(studio.url);
  await pageCard(page, folderPageTitle).click();
  await expect(heading(htmlPageFrame(page), "发布检查清单")).toBeVisible();
  const url = page.url();
  await button(page, "返回工作台").click();

  await addFolder(page, library, "发布");
  await addFolder(page, "发布", "内部");
  await button(page, "管理文件夹：内部").click();
  const createBoard = page.getByRole("menuitem", { name: "新建白板", exact: true });
  await expect(createBoard).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "新建 HTML 页面", exact: true })).toBeEnabled();
  await expect(page.getByRole("menuitem", { name: "导入 HTML 页面", exact: true })).toHaveCount(0);
  await createBoard.click();
  await expect(page.getByRole("textbox", { name: "白板名称", exact: true })).toHaveValue(
    "未命名白板",
  );
  await button(page, studio.workbenchBackLabel).click();
  await button(page, "切换为卡片视图").click();

  await test.step("在当前文件夹新建 HTML 页面并核对归属", async () => {
    await button(page, "在当前文件夹新建 HTML 页面").click();
    await newPageAddress(page);
    await button(page, "返回工作台").click();
    await expect(pageCard(page, untitledPage)).toBeVisible();
    await expect(button(page, "打开白板：未命名白板")).toBeVisible();
    await screenshot(page, testInfo, "html-page-created-in-folder");
    await openFolder(page, library).click();
    await expect(pageCard(page, untitledPage)).toHaveCount(0);
  });

  await test.step("从根目录把 HTML 移入含白板的嵌套目录", async () => {
    await pageCard(page, folderPageTitle).hover();
    await runMenuAction(page, "管理作品：" + folderPageTitle, "移动到");
    const move = page.getByRole("dialog", { name: "移动 HTML 页面", exact: true });
    await openFolder(move, "发布").click();
    await openFolder(move, "内部").click();
    await button(move, "移动到此处").click();
    await expect(move).toBeHidden();
    await expect(pageCard(page, folderPageTitle)).toHaveCount(0);

    await openFolder(page, "发布").click();
    await openFolder(page, "内部").click();
    await expect(button(page, "打开白板：未命名白板")).toBeVisible();
    await expect(pageCard(page, folderPageTitle)).toBeVisible();
    await screenshot(page, testInfo, "nested-folder-mixed-works");
    await pageCard(page, folderPageTitle).click();
    await expect(page).toHaveURL(url);
    await expect(heading(htmlPageFrame(page), "发布检查清单")).toBeVisible();
  });

  await test.step("固定及恢复 HTML 作品，打开后仍是原页面", async () => {
    await button(page, "返回工作台").click();
    await pageCard(page, folderPageTitle).hover();
    await runMenuAction(page, "管理作品：" + folderPageTitle, "固定");
    await chooseScope(page, "已固定");
    await expect(pageCard(page, folderPageTitle)).toBeVisible();
    await expect(button(page, "打开白板：未命名白板")).toHaveCount(0);

    await pageCard(page, folderPageTitle).hover();
    await runMenuAction(page, "管理作品：" + folderPageTitle, "移入回收站");
    await expect(pageCard(page, folderPageTitle)).toHaveCount(0);
    await chooseScope(page, "回收站");
    await expect(heading(page, "回收站")).toBeVisible();
    const restore = button(page, "恢复作品：" + folderPageTitle);
    await expect(restore).toBeEnabled();
    await screenshot(page, testInfo, "trashed-html-page");
    await restore.click();
    await expect(restore).toHaveCount(0);

    await button(page, studio.workbenchBackLabel).click();
    await chooseScope(page, "已固定");
    await pageCard(page, folderPageTitle).click();
    await expect(page).toHaveURL(url);
    await expect(heading(htmlPageFrame(page), "发布检查清单")).toBeVisible();
    await screenshot(page, testInfo, "restored-html-page-same-address");
  });
});

test("[WB-HTML-WORK-03] 根目录快捷入口新建 HTML 页面，刷新工作台仍能重开", async ({
  page,
  studio,
}, testInfo) => {
  await page.goto(studio.url);
  const creation = page.getByRole("region", { name: "新建作品", exact: true });
  await button(creation, "新建 HTML 页面").click();
  const url = await newPageAddress(page);
  await screenshot(page, testInfo, "new-html-page-viewer");

  await button(page, "返回工作台").click();
  await expect(pageCard(page, untitledPage)).toBeVisible();
  await page.reload();
  await pageCard(page, untitledPage).click();
  await expect(heading(page, untitledPage)).toBeVisible();
  await expect(page).toHaveURL(url);
});

test("[WB-HTML-WORK-04] 窄窗的长作品名不裁切 HTML 正文右侧控件", async ({
  page,
  studio,
}, testInfo) => {
  const title = "交付计划与运营流程每周详细排期参数长期归档全量复验页面";
  const source = `<button type="button" style="position:fixed;right:12px;bottom:12px">
  运行预览
</button>
<script>document.querySelector('button').onclick = (event) => {
  event.currentTarget.textContent = '已运行';
};</script>`;
  const work = await studio.seedHtmlPage({ title, source });
  await page.setViewportSize({ width: 320, height: 360 });

  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.goto(studio.url);
    await pageCard(page, title).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(work.id);
    await expect(heading(page, title)).toBeInViewport({ ratio: 1 });
    const authored = htmlPageFrame(page);
    const run = button(authored, "运行预览");
    await expect(run).toBeInViewport({ ratio: 1 });
    await screenshot(page, testInfo, "narrow-long-html-title-" + colorScheme);
    await run.click();
    await expect(button(authored, "已运行")).toBeVisible();
  }
});
