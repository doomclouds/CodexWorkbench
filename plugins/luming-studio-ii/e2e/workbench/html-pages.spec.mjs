import {
  enableCanvasClipboard,
  expect,
  htmlPageFrame,
  readCardCover,
  screenshot,
  test,
} from "../support/studio.mjs";

const workTitle = "已保存的 HTML 页面";
const folderPageTitle = "发布检查页面";
const untitledPage = "未命名 HTML 页面";
const library = "作品库";
const source = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 24px; color: #213655; background: #eef3fc; font: 18px system-ui; }
  main { padding: 24px; background: white; border-top: 8px solid #2863ac; }
  input, button { font: inherit; padding: 8px; max-width: 90%; }
  #add { display: block; margin-inline: auto; }
  #phone { display: none; }
  @media (width: 390px) { #phone { display: block; } }
  #desktop { display: none; }
  @media (width: 1280px) { #desktop { display: block; } }
</style>
<main>
  <div id="phone">手机布局</div><div id="desktop">桌面布局</div>
  <label>姓名 <input /></label>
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

function pageName(page) {
  return page.getByRole("textbox", { name: "HTML 页面名称", exact: true });
}

async function expectHtmlHeader(page, narrow) {
  const title = pageName(page);
  const tools = page.getByRole("toolbar", { name: "HTML 页面工具", exact: true });
  const back = button(page, "返回工作台");
  const actions = ["版本历史", "备注", "分享"].map((label) => button(page, label));
  const sizes = ["预览尺寸", "缩小网页", "重置预览缩放", "放大网页"].map((label) =>
    button(tools, label),
  );
  await expect(button(page, "页面信息")).toHaveCount(0);
  await expect(title).toBeEditable();
  const select = button(page, "备注");
  await select.click();
  const surface = selectionLayer(page);
  await expect(surface).toBeInViewport({ ratio: 1 });
  const area = await surface.boundingBox();
  await surface.press("Escape");
  await expect(surface).toHaveCount(0);
  await expect(select).toBeFocused();
  expect(area.x).toBe(0);
  expect(area.width).toBe(page.viewportSize().width);
  expect(area.height + area.y).toBe(page.viewportSize().height);
  if (narrow) {
    expect(area.y).toBeGreaterThanOrEqual(80);
    expect(area.y).toBeLessThanOrEqual(96);
  } else {
    expect(area.y).toBe(48);
    await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  }

  const rows = narrow ? [[back, title, ...actions], sizes] : [[back, title, ...sizes, ...actions]];
  let previousBottom = 0;
  for (const row of rows) {
    let right = 0;
    const boxes = [];
    for (const control of row) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(right);
      expect(box.y).toBeGreaterThanOrEqual(previousBottom);
      expect(box.y + box.height).toBeLessThanOrEqual(area.y);
      right = box.x + box.width;
      boxes.push(box);
    }
    const centers = boxes.map((box) => box.y + box.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
    previousBottom = Math.max(...boxes.map((box) => box.y + box.height));
  }
}

async function runMenuAction(page, label, action) {
  await button(page, label).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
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
  await expect(button(page, "版本历史")).toHaveAccessibleDescription("当前版本 r0");
  await expect(page.getByText("r0", { exact: true })).toHaveCount(0);

  return page.url();
}

test("[WB-HTML-WORK-01] 已保存的 HTML 页面可隔离运行，主动切换后查看新版与只读历史", async ({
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
    await button(page, "切换为卡片视图").click();
    await expect
      .poll(async () => (await readCardCover(pageCard(page, workTitle))).state, { timeout: 20000 })
      .toBe("ready");
    await screenshot(page, testInfo, "html-card-initial-screen");
    await pageCard(page, workTitle).click();
    await expect(heading(page, workTitle)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe(work.id);
  });
  const url = page.url();

  await test.step("浏览器界面提供隔离查看和页面内部交互", async () => {
    await expectHtmlHeader(page, false);
    await expect(button(page, "编辑源码")).toHaveCount(0);
    await expect(button(page, "版本历史")).toBeVisible();
    await expect(button(page, "导入 HTML")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "HTML 源码", exact: true })).toHaveCount(0);
    await expectSavedPage(page, "发布计数器");
    await screenshot(page, testInfo, "html-page-viewer-isolated");
  });

  const frame = htmlPageFrame(page);
  const name = frame.getByRole("textbox", { name: "姓名" });
  await test.step("直接编辑顶栏标题，回车保存和失焦保存均不重启网页", async () => {
    const title = pageName(page);
    await title.fill("计数器预览");
    await expect(page.getByRole("status").filter({ hasText: "未保存" })).toBeVisible();
    await title.press("Enter");
    await expect(heading(page, "计数器预览")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
    await title.fill(workTitle);
    await title.press("Tab");
    await expect(button(page, "预览尺寸")).toBeFocused();
    await expect(heading(page, workTitle)).toBeVisible();
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(url);
  });
  await test.step("切换实际视口，保留姓名和计数", async () => {
    await name.fill("测试访客");
    for (const [size, layout] of [
      ["手机 · 390 px", "手机布局"],
      ["桌面 · 1280 px", "桌面布局"],
    ]) {
      await button(page, "预览尺寸").click();
      await button(page, size).click();
      await expect(frame.getByText(layout, { exact: true })).toBeVisible();
      await expect(name).toHaveValue("测试访客");
      await screenshot(
        page,
        testInfo,
        layout === "手机布局" ? "html-preview-mobile" : "html-preview-desktop",
      );
    }
    await expect(button(page, "演示")).toHaveCount(0);
    const percent = button(page, "重置预览缩放");
    await button(page, "放大网页").click();
    await expect(percent).toHaveText("110%");
    await button(page, "缩小网页").click();
    await expect(percent).toHaveText("100%");
    await percent.click();
    await expect(name).toHaveValue("测试访客");
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
    await expect(button(page, "更多操作")).toHaveCount(0);
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
  });

  const updatedTitle = "新版发布计数器";
  await test.step("保存后旧版继续运行，点查看新版才重置", async () => {
    await studio.saveHtmlPage(work, source.replace("发布计数器", updatedTitle));
    await expect(button(page, "查看新版")).toBeVisible();
    await expect(page.getByText("有新版本 · 切换将重新运行")).toBeVisible();
    await expect(name).toHaveValue("测试访客");
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "html-revision-pending");
    await button(page, "查看新版").click();
    await expect(button(page, "版本历史")).toHaveAccessibleDescription("当前版本 r1");
    await expect(page.getByText("r1", { exact: true })).toHaveCount(0);
    await expect(name).toHaveValue("");
    await expectSavedPage(page, updatedTitle);
    await expect(heading(htmlPageFrame(page), "发布计数器")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await screenshot(page, testInfo, "html-page-live-revision");
  });

  await test.step("从历史面板预览旧版并返回最新版", async () => {
    await button(page, "版本历史").click();
    const panel = page.getByRole("dialog", { name: "版本历史面板" });
    await expect(heading(panel, "版本历史")).toBeVisible();
    await expect(panel.getByText("正在查看 r1", { exact: true })).toBeVisible();
    await expect(panel).toHaveCSS("content", '""', { pseudo: "before" });
    await button(frame, "增加次数").click();
    await expect(panel).toBeHidden();
    await expect(frame.getByText("次数：2", { exact: true })).toBeVisible();
    await button(page, "版本历史").click();
    await button(panel, "关闭版本历史").click();
    await expect(button(page, "版本历史")).toBeFocused();
    await button(page, "版本历史").click();
    await button(panel, "展开版本 0").click();
    await screenshot(page, testInfo, "html-history-panel");
    await button(panel, "预览版本").click();
    await expect(button(panel, "返回当前版本").first()).toBeVisible();
    await expect(pageName(page)).toHaveJSProperty("readOnly", true);
    await expect(heading(htmlPageFrame(page), "发布计数器")).toBeVisible();
    await screenshot(page, testInfo, "html-readonly-history");
    await page.keyboard.press("Escape");
    await expect(heading(htmlPageFrame(page), updatedTitle)).toBeVisible();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expectSavedPage(page, updatedTitle);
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
    await button(page, "查看未归入项目").click();
    await expect(button(page, "查看未归入项目")).toHaveAttribute("aria-current", "page");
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
    await button(page, "查看已固定").click();
    await expect(pageCard(page, folderPageTitle)).toBeVisible();
    await expect(button(page, "打开白板：未命名白板")).toHaveCount(0);

    await pageCard(page, folderPageTitle).hover();
    await runMenuAction(page, "管理作品：" + folderPageTitle, "移入回收站");
    await expect(pageCard(page, folderPageTitle)).toHaveCount(0);
    await button(page, "打开回收站").click();
    await expect(heading(page, "回收站")).toBeVisible();
    const restore = button(page, "恢复作品：" + folderPageTitle);
    await expect(restore).toBeEnabled();
    await screenshot(page, testInfo, "trashed-html-page");
    await restore.click();
    await expect(restore).toHaveCount(0);

    await button(page, studio.workbenchBackLabel).click();
    await button(page, "查看已固定").click();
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
  const clipboard = await enableCanvasClipboard(page, studio);
  await page.goto(studio.url);
  const creation = page.getByRole("region", { name: "新建作品", exact: true });
  await button(creation, "新建 HTML 页面").click();
  const url = await newPageAddress(page);
  await button(page, "复制生成指令").click();
  await expect(page.getByText("已复制指令，请粘贴到 Codex 对话。")).toBeVisible();
  expect(clipboard.contents()).toContain(new URL(url).searchParams.get("page"));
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
    await expectHtmlHeader(page, true);
    const titleField = pageName(page);
    await expect(titleField).toHaveValue(title);
    await titleField.fill("临时标题");
    await titleField.press("Escape");
    await expect(heading(page, title)).toBeVisible();
    await expect(titleField).toHaveValue(title);
    await expect(titleField).not.toBeFocused();
    await expect(button(page, "切换为暗色主题")).toHaveCount(0);
    await expect(button(page, "切换为明亮主题")).toHaveCount(0);
    const authored = htmlPageFrame(page);
    const run = button(authored, "运行预览");
    await expect(run).toBeInViewport({ ratio: 1 });
    await screenshot(page, testInfo, "narrow-long-html-title-" + colorScheme);
    await run.click();
    const active = button(authored, "已运行");
    await expect(active).toBeVisible();
    await button(page, "备注").click();
    const box = await active.boundingBox();
    await page.mouse.move(box.x + box.width - 3, box.y + box.height - 3);
    const hint = page.getByRole("tooltip");
    await expect(hint).toContainText("已运行");
    await expect(hint).toBeInViewport({ ratio: 1 });
    await pointAt(page, active);
    await expect(attachment(page)).toBeInViewport({ ratio: 1 });
    const bubble = await attachment(page).boundingBox();
    const preview = await selectionLayer(page).boundingBox();
    expect(bubble.y).toBeGreaterThanOrEqual(preview.y);
    expect(bubble.y + bubble.height).toBeLessThanOrEqual(box.y);
    await expect(button(attachment(page), "取消")).toBeInViewport({ ratio: 1 });
    await screenshot(page, testInfo, "html-edge-attachment-" + colorScheme);
    await button(attachment(page), "取消").click();
    await expect(attachment(page)).toBeHidden();
  }
});

function selectionLayer(page) {
  return page.getByRole("button", {
    name: "点击或拖动框选内容，按 Enter 选择整个画面",
    exact: true,
  });
}

function attachment(page) {
  return page.getByRole("dialog", { name: "附加页面内容", exact: true });
}

function editRequest(page) {
  return attachment(page).getByRole("textbox", { name: "修改要求", exact: true });
}

async function pointAt(page, target) {
  const box = await target.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function selectArea(page, x, y, width, height) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + width, y + height, { steps: 6 });
  } finally {
    await page.mouse.up();
  }
}

async function expectNoSavedNotes(page, studio, work) {
  await expect(button(page, "备注列表")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "所有备注", exact: true })).toHaveCount(0);
  await expect(page.getByText("我", { exact: true })).toHaveCount(0);
  expect(await studio.readHtmlPageNotes(work)).toHaveLength(0);
}

test("[WB-HTML-WORK-05] 缩放和滚动后框选动态内容，纯 Web 不会复制或假报成功", async ({
  page,
  studio,
}, testInfo) => {
  const registration = `<!doctype html>
<style>
  body { color: #213655; background: #eef3fc; font: 24px system-ui; }
  main { margin: 150vh auto 20px; padding: 32px; max-width: 620px; background: white; }
  button { font: inherit; padding: 8px 28px; }
</style>
<main>
  <h1>城市漫步报名</h1>
  <button onclick="this.hidden=true; document.querySelector('h2').hidden=false">提交报名</button>
  <h2 data-studio-id="result" hidden>报名成功</h2>
  <button onclick="document.querySelector('h2').remove()">清除成功提示</button>
  <aside style="position:fixed;top:16px;left:16px"><button onclick="this.nextElementSibling.value++">测试计数</button><output aria-label="测试计数结果">0</output></aside>
</main>`;
  const work = await studio.seedHtmlPage({ title: workTitle, source: registration });
  const clipboard = await enableCanvasClipboard(page, studio);
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(studio.url);
  await pageCard(page, workTitle).click();
  await button(page, "预览尺寸").click();
  await button(page, "桌面 · 1280 px").click();
  const frame = htmlPageFrame(page);

  await test.step("滚动并触发动态内容，悬停后拖动选区", async () => {
    await button(frame, "提交报名").click();
    const result = heading(frame, "报名成功");
    await result.scrollIntoViewIfNeeded();
    const select = button(page, "备注");
    await expect(select).toBeVisible();
    await select.click();
    await expect(selectionLayer(page)).toBeVisible();
    const area = await result.boundingBox();
    await page.mouse.move(area.x + 18, area.y + area.height / 2);
    await expect(page.getByRole("tooltip")).toContainText("报名成功");
    await screenshot(page, testInfo, "html-attach-region-hover");
    await selectArea(page, area.x + 6, area.y + 3, 99, area.height - 6);
    await expect(attachment(page)).toBeVisible();
    await expect(attachment(page)).toContainText("报名成功");
  });

  await test.step("纯 Web 保留修改要求，明确说明 Codex 附加不可用", async () => {
    const request = "改为报名已确认";
    await editRequest(page).fill(request);
    await expect(attachment(page)).toContainText(
      "当前窗口不支持附加到 Codex，请在 Codex 中打开此作品。",
    );
    await expect(button(attachment(page), "附加到草稿")).toBeDisabled();
    await editRequest(page).press("Escape");
    const trigger = button(page, "备注");
    await expect(attachment(page)).toHaveCount(0);
    await expect(selectionLayer(page)).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-pressed", "false");
    await button(frame, "测试计数").click();
    await expect(frame.getByLabel("测试计数结果")).toHaveText("1");
    await screenshot(page, testInfo, "html-draft-collapsed-preview-interactive");
    await trigger.click();
    await expect(editRequest(page)).toBeFocused();
    await expect(editRequest(page)).toHaveValue(request);
    await expect(attachment(page)).toContainText("报名成功");
    await expect(page.getByText("已附加到 Codex 草稿。", { exact: true })).toHaveCount(0);
    await expect(button(page, "复制修改指令")).toHaveCount(0);
    expect(clipboard.contents()).toBe("");
    await expectNoSavedNotes(page, studio, work);
    await screenshot(page, testInfo, "html-attach-region-web-unavailable");
  });
});

const reviewTitle = "发货申请";
const reviewSource = `<!doctype html>
<style>
  body { margin: 48px; min-height: 160vh; background: #f4f5f7; color: #233249; font: 20px system-ui; }
  form { background: white; padding: 24px; width: 350px; border-radius: 12px; }
  input, button { font: inherit; padding: 6px; }
</style>
<h1>发货申请</h1>
<form><label>收件人 <input name="recipient" aria-label="收件人"></label>
<p><button type="button" id="save">保存申请</button></p></form>`;

async function openReviewPage(page, studio) {
  const work = await studio.seedHtmlPage({ title: reviewTitle, source: reviewSource });
  await page.goto(studio.url);
  await pageCard(page, reviewTitle).click();
  await expect(heading(htmlPageFrame(page), reviewTitle)).toBeVisible();
  return work;
}

test("[WB-HTML-WORK-07] 点选具名输入框，选择信息不包含输入值", async ({
  page,
  studio,
}, testInfo) => {
  const work = await openReviewPage(page, studio);
  const input = htmlPageFrame(page).getByRole("textbox", { name: "收件人" });
  await input.fill("合成输入值");
  await button(page, "备注").click();
  await pointAt(page, input);
  await expect(attachment(page)).toBeVisible();
  await expect(attachment(page)).not.toContainText("合成输入值");
  await editRequest(page).fill("核对收件人字段");
  await screenshot(page, testInfo, "html-attach-named-input");
  await button(attachment(page), "取消").click();
  await expect(attachment(page)).toBeHidden();
  await expect(input).toHaveValue("合成输入值");
  await expectNoSavedNotes(page, studio, work);
});

test("[WB-HTML-WORK-08] 留白可以框选，取消后不留页面标记", async ({ page, studio }, testInfo) => {
  const work = await openReviewPage(page, studio);
  await button(page, "备注").click();
  const overlay = await selectionLayer(page).boundingBox();
  const x = overlay.x + overlay.width * 0.6;
  const y = overlay.y + overlay.height * 0.55;
  await selectArea(page, x, y, 48, 40);
  await expect(attachment(page)).toBeVisible();
  await expect(attachment(page)).toContainText("页面选区");
  await editRequest(page).fill("协调留白");
  await screenshot(page, testInfo, "html-attach-blank-area");
  await button(attachment(page), "取消").click();
  await expect(attachment(page)).toBeHidden();
  await expectNoSavedNotes(page, studio, work);
  await page.reload();
  await expect(heading(htmlPageFrame(page), reviewTitle)).toBeVisible();
  await expect(attachment(page)).toBeHidden();
  await expectNoSavedNotes(page, studio, work);
});

test("[WB-HTML-WORK-10] 在另一窗口恢复后原预览自动重新打开", async ({ page, studio }, testInfo) => {
  await openReviewPage(page, studio);
  const url = page.url();
  const peer = await page.context().newPage();
  try {
    await peer.goto(studio.url);
    await pageCard(peer, reviewTitle).hover();
    await runMenuAction(peer, "管理作品：" + reviewTitle, "移入回收站");
    await expect(page.getByRole("alert")).toContainText("找不到这个 HTML 页面");
    await button(peer, "打开回收站").click();
    const restore = button(peer, "恢复作品：" + reviewTitle);
    await restore.click();
    await expect(restore).toBeHidden();
    await expect(heading(htmlPageFrame(page), reviewTitle)).toBeVisible();
    await expect(page).toHaveURL(url);
    await screenshot(page, testInfo, "live-restored-prototype");
  } finally {
    await peer.close();
  }
});

test("[WB-HTML-WORK-12] 选择模式可切换，取消后不会残留上次修改要求", async ({
  page,
  studio,
}, testInfo) => {
  const work = await openReviewPage(page, studio);
  const select = button(page, "备注");
  const overlay = selectionLayer(page);
  const save = button(htmlPageFrame(page), "保存申请");
  await select.click();
  await expect(overlay).toBeVisible();
  await select.click();
  await expect(overlay).toBeHidden();
  await select.click();
  await pointAt(page, save);
  await expect(editRequest(page)).toBeFocused();
  await expect(button(attachment(page), "附加到草稿")).toBeDisabled();
  await editRequest(page).press("Escape");
  await expect(select).toBeFocused();
  await expect(overlay).toHaveCount(0);
  await select.click();
  await expect(overlay).toBeVisible();
  await expect(attachment(page)).toHaveCount(0);
  await pointAt(page, save);
  await editRequest(page).fill("112121");
  await editRequest(page).press("Escape");
  await expect(select).toBeFocused();
  await expect(attachment(page)).toHaveCount(0);
  await expect(overlay).toHaveCount(0);
  await select.click();
  await expect(editRequest(page)).toHaveValue("112121");
  await expect(editRequest(page)).toBeFocused();
  await expect(attachment(page)).toContainText("保存申请");
  await screenshot(page, testInfo, "html-draft-restored");
  await button(attachment(page), "取消").click();
  await expect(attachment(page)).toBeHidden();
  await expect(overlay).toBeHidden();
  await select.click();
  await pointAt(page, save);
  await expect(editRequest(page)).toHaveValue("");
  await expectNoSavedNotes(page, studio, work);
  await screenshot(page, testInfo, "html-attach-new-selection");
});

const accountPageTitle = "账号设置原型";
const accountSelect =
  '<select id="account"><option>个人账号</option><option>测试账号</option></select>';
const originalAccountPage = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; background: #eef2f8; color: #22314a; font: 20px system-ui; }
  header { background: #22314a; color: white; padding: 24px 48px; }
  main { margin: 115vh 48px 28px; padding: 24px; width: 350px; background: white; border-radius: 12px; }
  button, select, input { font: inherit; padding: 6px; }
</style>
<header><h1>账号设置</h1><button id="help" onclick="document.getElementById('help-content').hidden = false">打开账号帮助</button>
<p id="help-content" hidden>账号帮助内容</p></header>
<main><h2>账号资料</h2><label>账号 ${accountSelect}</label></main>`;

test("[WB-HTML-WORK-13] 选择内容跟随实际预览版本，旧版动态元素仍可点选", async ({
  page,
  studio,
}, testInfo) => {
  const work = await studio.seedHtmlPage({ title: accountPageTitle, source: originalAccountPage });
  await page.goto(studio.url);
  await pageCard(page, accountPageTitle).click();
  const frame = htmlPageFrame(page);
  const select = button(page, "备注");
  const account = frame.getByRole("combobox", { name: "账号" });

  await test.step("新版本已保存时仍从当前运行的旧版选择下拉", async () => {
    await studio.saveHtmlPage(work, originalAccountPage.replace(accountSelect, "账号控件已移除"));
    await expect(button(page, "查看新版")).toBeVisible();
    await account.scrollIntoViewIfNeeded();
    await select.click();
    await pointAt(page, account);
    await expect(attachment(page)).toBeVisible();
    await expect(button(page, "版本历史")).toHaveAccessibleDescription("当前版本 r0");
    await button(attachment(page), "取消").click();
    await button(page, "查看新版").click();
    await expect(account).toHaveCount(0);
    await expect(button(page, "版本历史")).toHaveAccessibleDescription("当前版本 r1");
  });

  await test.step("查看原版，运行页面脚本后点选实际生成的内容", async () => {
    await button(page, "版本历史").click();
    const history = page.getByRole("dialog", { name: "版本历史面板", exact: true });
    await button(history, "展开版本 0").click();
    await button(history, "预览版本").click();
    await expect(account).toHaveCount(1);
    await button(frame, "打开账号帮助").click();
    const help = frame.getByText("账号帮助内容", { exact: true });
    await expect(help).toBeVisible();
    await select.click();
    await pointAt(page, help);
    await expect(attachment(page)).toContainText("账号帮助内容");
    await expect(button(attachment(page), "附加到草稿")).toBeDisabled();
    await expectNoSavedNotes(page, studio, work);
    await screenshot(page, testInfo, "html-attach-original-preview");
  });
});
