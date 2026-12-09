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
const commentCursor = /M4%2028V16a12.*4 28, pointer/i;
const source = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 24px; color: #213655; background: #eef3fc; font: 18px system-ui; }
  main { padding: 24px; background: white; border-top: 8px solid #2863ac; }
  input, button { font: inherit; padding: 8px; max-width: 90%; }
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
  await expect(page.getByLabel("当前版本 r0", { exact: true })).toBeVisible();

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
    await expect(button(page, "编辑源码")).toHaveCount(0);
    await expect(button(page, "版本历史")).toBeVisible();
    await expect(button(page, "导入 HTML")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "HTML 源码", exact: true })).toHaveCount(0);
    await expectSavedPage(page, "发布计数器");
    await screenshot(page, testInfo, "html-page-viewer-isolated");
  });

  const frame = htmlPageFrame(page);
  const name = frame.getByRole("textbox", { name: "姓名" });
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
    await expect(button(page, "更多操作")).toHaveCount(0);
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
  });

  const updatedTitle = "新版发布计数器";
  await test.step("保存后旧版继续运行，点查看新版才重置", async () => {
    await studio.saveHtmlPage(work, source.replace("发布计数器", updatedTitle));
    await expect(button(page, "查看新版")).toBeVisible();
    await expect(name).toHaveValue("测试访客");
    await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "html-revision-pending");
    await button(page, "查看新版").click();
    await expect(page.getByLabel("当前版本 r1", { exact: true })).toBeVisible();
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
    await expect(panel).toHaveCSS("content", '""', { pseudo: "before" });
    await button(frame, "增加次数").click();
    await expect(panel).toBeHidden();
    await button(page, "版本历史").click();
    await button(panel, "关闭版本历史").click();
    await expect(button(page, "版本历史")).toBeFocused();
    await button(page, "版本历史").click();
    await button(panel, "展开版本 0").click();
    await screenshot(page, testInfo, "html-history-panel");
    await button(panel, "预览版本").click();
    await expect(button(panel, "返回当前版本").first()).toBeVisible();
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
    for (const label of ["预览尺寸", "版本历史", "备注", "备注列表"]) {
      await expect(button(page, label)).toBeInViewport({ ratio: 1 });
    }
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
    const x = box.x + box.width - 3;
    const y = box.y + box.height - 3;
    await page.mouse.move(x, y);
    const hint = page.getByRole("tooltip");
    await expect(hint).toContainText("已运行");
    await expect(hint).toHaveCSS("cursor", commentCursor);
    await expect(hint).toBeInViewport({ ratio: 1 });
    await screenshot(page, testInfo, "html-edge-hover-" + colorScheme);
    await page.mouse.click(x, y);
    const editor = page.getByRole("dialog", { name: "原型备注" });
    await expect(editor).toHaveCSS(
      "background-color",
      colorScheme === "light" ? "rgb(255, 253, 249)" : "rgb(45, 38, 33)",
    );
    await expect(button(page, "保存备注")).toBeVisible();
    const text = page.getByRole("textbox", { name: "备注内容" });
    await text.fill("将丢弃");
    await button(page, "取消").click();
    await expect(page.getByRole("button", { name: /框选备注位置/ })).toBeVisible();
    await page.mouse.click(x, y);
    await expect(text).toHaveValue("");
    await button(page, "取消").click();
    await expect(active).toBeVisible();
  }
});

test("[WB-HTML-WORK-05] 缩放和滚动后框选成功提示，换版仍可回读备注并复制准确的指令", async ({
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
  await button(frame, "提交报名").click();
  const result = heading(frame, "报名成功");
  await result.scrollIntoViewIfNeeded();

  await test.step("在缩放后的原型里悬停和框选动态提示", async () => {
    await button(page, "备注").click();
    const overlay = page.getByRole("button", { name: /框选备注位置/ });
    const area = await result.boundingBox();
    await page.mouse.move(area.x + 18, area.y + area.height / 2);
    const hint = page.getByRole("tooltip");
    await expect(hint).toContainText("报名成功");
    await expect(overlay).toHaveCSS("cursor", commentCursor);
    await expect(hint).toHaveCSS("cursor", commentCursor);
    await screenshot(page, testInfo, "html-note-hover");
    await page.mouse.move(area.x + 6, area.y + 3);
    await page.mouse.down();
    await page.mouse.move(area.x + 105, area.y + area.height - 3, { steps: 5 });
    await page.mouse.up();
    await page.getByRole("textbox", { name: "备注内容" }).fill("改为报名已确认");
    await page.getByText("复现步骤（可选）", { exact: true }).first().click();
    await page.getByRole("textbox", { name: /复现步骤/ }).fill("滚动到底部并提交");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("textbox", { name: "备注内容" })).toBeHidden();
    await page.mouse.click(area.x + 18, area.y + area.height / 2);
    await expect(page.getByRole("textbox", { name: "备注内容" })).toHaveValue("改为报名已确认");
    await expect(page.getByText("报名成功", { exact: false }).first()).toBeVisible();
    const attach = page.getByRole("checkbox", { name: "复制修改指令" });
    await expect(attach).not.toBeChecked();
    await attach.check();
    await screenshot(page, testInfo, "html-note-selection");
    await button(page, "保存备注").click();
    await expect(page.getByText("已复制修改指令", { exact: true })).toBeVisible();
    expect(clipboard.contents()).toContain(work.id);
    await button(page, "关闭备注").click();
    await expect(result).toBeVisible();
  });

  const notes = await studio.readHtmlPageNotes(work);
  expect(notes).toHaveLength(1);
  const [note] = notes;
  expect(note).toMatchObject({ pageId: work.id, revision: work.revision, viewportWidth: 1280 });
  expect(note.targets).toContainEqual(
    expect.objectContaining({
      nodeId: "result",
      selector: '[data-studio-id="result"]',
      excerpt: "报名成功",
    }),
  );
  await test.step("从针点打开备注，目标消失后拒绝错位定位", async () => {
    const pin = button(page, "备注 · 改为报名已确认");
    await expect(pin).toBeInViewport();
    await pin.click();
    await expect(page.getByRole("dialog", { name: "原型备注" })).toContainText("改为报名已确认");
    const pinDetail = page.getByRole("dialog", { name: "原型备注" });
    await screenshot(page, testInfo, "html-pin-detail");
    await button(pinDetail, "备注操作").click();
    const actions = page.getByRole("menu", { name: "备注操作" });
    await expect(actions).toBeVisible();
    await pinDetail.getByText("改为报名已确认", { exact: true }).click();
    await expect(actions).toBeHidden();
    await expect(pinDetail).toBeVisible();
    await button(pinDetail, "备注操作").click();
    await expect(actions).toBeVisible();
    const left = await button(page, "返回工作台").boundingBox();
    const right = await button(page, "备注列表").boundingBox();
    await page.mouse.click((left.x + right.x) / 2, left.y);
    await expect(actions).toBeHidden();
    await expect(pinDetail).toBeHidden();
    await pin.click();
    await button(pinDetail, "备注操作").click();
    await button(frame, "测试计数").click();
    await expect(frame.getByLabel("测试计数结果")).toHaveText("1");
    await expect(actions).toBeHidden();
    await expect(pinDetail).toBeHidden();
    await screenshot(page, testInfo, "html-dismiss-pin");
    const hit = await result.boundingBox();
    await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
    await page.mouse.wheel(0, -2400);
    await expect(result).not.toBeInViewport();
    await expect(pin).toBeHidden();
    await button(page, "备注列表").click();
    const currentList = page.getByRole("dialog", { name: "所有备注" });
    await button(currentList, "展开备注 · 改为报名已确认").click();
    await button(currentList, "备注操作").click();
    await page.getByRole("menuitem", { name: "定位备注" }).click();
    await expect(result).toBeInViewport();
    await expect(pin).toBeInViewport();
    await button(currentList, "关闭所有备注").click();
    await button(page, "备注").click();
    const target = await result.boundingBox();
    await page.mouse.click(target.x + 24, target.y + target.height / 2);
    await page.getByRole("textbox", { name: "备注内容" }).fill("复核同一标题的字重");
    await button(page, "保存备注").click();
    await expect(page.getByText("备注已保存", { exact: true })).toBeVisible();
    await button(page, "关闭备注").click();
    await button(page, "2 条备注").click();
    const cluster = page.getByRole("menu", { name: "此处的备注" });
    await button(frame, "测试计数").click();
    await expect(frame.getByLabel("测试计数结果")).toHaveText("2");
    await expect(cluster).toBeHidden();
    await screenshot(page, testInfo, "html-dismiss-cluster");
    await button(page, "2 条备注").click();
    await cluster.getByRole("menuitem", { name: /复核同一标题的字重/ }).click();
    await expect(page.getByRole("dialog", { name: "原型备注" })).toContainText(
      "复核同一标题的字重",
    );
    await button(page, "关闭备注").click();
    await button(frame, "清除成功提示").click();
    await expect(result).toBeHidden();
    await expect(pin).toBeHidden();
    await button(page, "备注列表").click();
    const list = page.getByRole("dialog", { name: "所有备注" });
    await button(list, "展开备注 · 改为报名已确认").click();
    await expect(page.getByText(/当前画面没有匹配的元素/)).toBeVisible();
    await screenshot(page, testInfo, "html-missing-target");
    await button(list, "关闭所有备注").click();
    await page.reload();
    const group = button(page, "2 条备注");
    await expect(group).toBeHidden();
    await button(frame, "提交报名").click();
    await expect(group).toBeInViewport();
  });
  await test.step("从聚合针点删除一条，另一条仍可定位", async () => {
    await button(page, "2 条备注").click();
    const cluster = page.getByRole("menu", { name: "此处的备注" });
    await cluster.getByRole("menuitem", { name: /复核同一标题的字重/ }).click();
    const detail = page.getByRole("dialog", { name: "原型备注" });
    await runMenuAction(detail, "备注操作", "删除");
    const confirm = detail.getByRole("group", { name: "删除备注确认" });
    await button(frame, "测试计数").click();
    await expect(frame.getByLabel("测试计数结果")).toHaveText("1");
    expect(await studio.readHtmlPageNotes(work)).toHaveLength(2);
    await expect(detail).toBeHidden();
    await button(page, "2 条备注").click();
    await cluster.getByRole("menuitem", { name: /复核同一标题的字重/ }).click();
    await runMenuAction(detail, "备注操作", "删除");
    await button(confirm, "取消").click();
    await expect(confirm).toBeHidden();
    expect(await studio.readHtmlPageNotes(work)).toHaveLength(2);
    await runMenuAction(detail, "备注操作", "删除");
    await screenshot(page, testInfo, "html-note-delete-confirm");
    await button(confirm, "确认删除").click();
    await expect(detail).toBeHidden();
    await expect(button(page, "2 条备注")).toBeHidden();
    await expect(button(page, "备注 · 改为报名已确认")).toBeInViewport();
    expect(await studio.readHtmlPageNotes(work)).toEqual([note]);
  });
  await studio.saveHtmlPage(work, registration.replace("报名成功", "报名已确认"));
  await button(page, "查看新版").click();
  await expect(page.getByLabel("当前版本 r1", { exact: true })).toBeVisible();

  await test.step("从新版回看原备注并复制引用", async () => {
    await button(page, "备注列表").click();
    const list = page.getByRole("dialog", { name: "所有备注" });
    await expect(list).toHaveCSS("background-color", "rgb(45, 38, 33)");
    await expect(list).toHaveCSS("content", '""', { pseudo: "before" });
    const filter = list.getByRole("checkbox", { name: "显示已解决" });
    await filter.check();
    await expect(list).toBeVisible();
    await filter.uncheck();
    await page.getByLabel("当前版本 r1", { exact: true }).click();
    await expect(list).toBeHidden();
    await button(page, "备注列表").click();
    await button(frame, "提交报名").click();
    await expect(heading(frame, "报名已确认")).toBeVisible();
    await expect(list).toBeHidden();
    await screenshot(page, testInfo, "html-dismiss-list");
    await button(page, "备注列表").click();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(button(page, "备注列表")).toBeFocused();
    await button(page, "备注列表").click();
    await button(list, "展开备注 · 改为报名已确认").click();
    await expect(list.getByText("来自 r0", { exact: true })).toBeVisible();
    await expect(button(list, "查看原版")).toBeVisible();
    await screenshot(page, testInfo, "html-notes-panel");
    await list.getByText("元素上下文", { exact: true }).click();
    await button(list, "备注操作").click();
    await page.keyboard.press("Escape");
    await expect(list).toBeVisible();
    await expect(button(list, "备注操作")).toBeFocused();
    await button(list, "备注操作").click();
    await expect(page.getByText(/滚动到底部并提交/)).toBeVisible();
    await expect(list.getByText("报名成功", { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "html-note-delete-menu");
    await page.getByRole("menuitem", { name: "复制修改指令" }).click();
    await expect(page.getByText("已复制修改指令")).toBeVisible();
    expect(clipboard.contents()).toContain(work.id);
    expect(clipboard.contents()).toContain(note.noteId);
    await screenshot(page, testInfo, "html-historical-note");
  });

  await button(page, "解决").click();
  await button(page, "关闭所有备注").click();
  await button(page, "备注列表").click();
  const reopened = page.getByRole("dialog", { name: "所有备注" });
  await expect(button(reopened, "展开备注 · 改为报名已确认")).toBeHidden();
  await reopened.getByRole("checkbox", { name: "显示已解决" }).check();
  await expect(button(reopened, "展开备注 · 改为报名已确认")).toBeVisible();
  await test.step("从列表删除已解决备注，重开后核对", async () => {
    await button(reopened, "展开备注 · 改为报名已确认").click();
    await runMenuAction(reopened, "备注操作", "删除");
    await button(reopened.getByRole("group", { name: "删除备注确认" }), "确认删除").click();
    await expect(reopened).toBeVisible();
    await expect(reopened.getByText("还没有备注")).toBeVisible();
    await expect(button(page, "备注列表")).not.toHaveAttribute("aria-description", "有未解决备注");
    await page.reload();
    await button(page, "备注列表").click();
    await expect(reopened.getByText("还没有备注")).toBeVisible();
    expect(await studio.readHtmlPageNotes(work)).toHaveLength(0);
    await screenshot(page, testInfo, "html-note-delete-empty");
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

async function saveReviewNote(page, text) {
  await page.getByRole("textbox", { name: "备注内容" }).fill(text);
  await button(page, "保存备注").click();
  await expect(page.getByText("备注已保存", { exact: true })).toBeVisible();
}

async function markReviewControl(page, target, text) {
  const box = await target.boundingBox();
  await button(page, "备注").click();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await saveReviewNote(page, text);
}

test("[WB-HTML-WORK-12] Esc 取消空备注后重进不留草稿气泡，已保存备注仍可见", async ({
  page,
  studio,
}, testInfo) => {
  const work = await openReviewPage(page, studio);
  const save = button(htmlPageFrame(page), "保存申请");
  const annotation = button(page, "备注");
  const overlay = page.getByRole("button", { name: /框选备注位置/ });
  const draft = page.getByRole("textbox", { name: "备注内容" });
  const marker = page.getByText("我", { exact: true });
  const list = page.getByRole("dialog", { name: "所有备注" });

  await test.step("取消空备注，重新进入并对照空列表", async () => {
    await annotation.click();
    const area = await save.boundingBox();
    await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2);
    await expect(draft).toHaveValue("");
    await expect(marker).toBeVisible();
    await draft.press("Escape");
    await expect(draft).toBeHidden();
    await expect(overlay).toBeFocused();
    await annotation.click();
    await expect(overlay).toBeHidden();
    await annotation.click();
    await expect(overlay).toBeVisible();
    const leftoverMarker = await marker.isVisible();
    await screenshot(page, testInfo, "html-empty-note-reentered");
    await button(page, "备注列表").click();
    await expect(list.getByText("还没有备注", { exact: true })).toBeVisible();
    expect(await studio.readHtmlPageNotes(work)).toHaveLength(0);
    await screenshot(page, testInfo, "html-empty-note-list");
    expect(leftoverMarker).toBe(false);
    await button(list, "关闭所有备注").click();
  });

  await test.step("保存正常备注并对照页面针点和备注列表", async () => {
    const text = "核对保存按钮";
    await markReviewControl(page, save, text);
    await button(page, "关闭备注").click();
    await expect(button(page, "备注 · " + text)).toBeInViewport();
    await button(page, "备注列表").click();
    await expect(button(list, "展开备注 · " + text)).toBeVisible();
    expect(await studio.readHtmlPageNotes(work)).toMatchObject([{ text }]);
    await screenshot(page, testInfo, "html-submitted-note-survives");
  });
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

test("[WB-HTML-WORK-13] 历史备注按实际预览区分版本并回原版定位", async ({
  page,
  studio,
}, testInfo) => {
  const work = await studio.seedHtmlPage({ title: accountPageTitle, source: originalAccountPage });
  const originalNote = "账号列表补充说明";
  const helpNote = "账号帮助需要链接";
  const currentNote = "补充账号帮助标题";
  const steps = "点击「打开账号帮助」，查看帮助内容";
  const frame = htmlPageFrame(page);
  const account = frame.getByRole("combobox", { name: "账号" });
  const help = frame.getByText("账号帮助内容", { exact: true });
  const list = page.getByRole("dialog", { name: "所有备注" });
  const row = (text) => button(list, "展开备注 · " + text);
  const originalVersion = (text) =>
    button(list.getByRole("listitem").filter({ hasText: text }), "查看原版");
  const originalPin = button(page, "备注 · " + originalNote);
  await page.goto(studio.url);
  await pageCard(page, accountPageTitle).click();

  await test.step("在原版的下拉框和动态帮助内容写下备注", async () => {
    await button(frame, "打开账号帮助").click();
    await button(page, "备注").click();
    const area = await help.boundingBox();
    await page.mouse.click(area.x + area.width / 4, area.y + area.height / 2);
    await page.getByText("复现步骤（可选）", { exact: true }).first().click();
    await page.getByRole("textbox", { name: /复现步骤/ }).fill(steps);
    await saveReviewNote(page, helpNote);
    await button(page, "关闭备注").click();
    await account.scrollIntoViewIfNeeded();
    await markReviewControl(page, account, originalNote);
    await button(page, "关闭备注").click();
    await expect(originalPin).toBeInViewport();
    const notes = await studio.readHtmlPageNotes(work);
    expect(notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          revision: work.revision,
          text: originalNote,
          targets: expect.arrayContaining([
            expect.objectContaining({ selector: "#account", tag: "select" }),
          ]),
        }),
        expect.objectContaining({ revision: work.revision, text: helpNote, steps }),
      ]),
    );
  });

  await test.step("更换同 ID 的元素时旧备注仍在，针点不附到输入框", async () => {
    await studio.saveHtmlPage(
      work,
      originalAccountPage.replace(accountSelect, '<input id="account">'),
    );
    await button(page, "查看新版").click();
    const input = frame.getByRole("textbox", { name: "账号" });
    await input.scrollIntoViewIfNeeded();
    await expect(input).toHaveAttribute("id", "account");
    await expect(originalPin).toHaveCount(0);
    await button(page, "备注列表").click();
    await expect(row(originalNote)).toBeVisible();
    await button(list, "关闭所有备注").click();
  });

  await test.step("新版已保存时，备注的当前版以实际运行画面为准", async () => {
    const restored = originalAccountPage.replace("账号资料", "账号资料复核");
    await studio.saveHtmlPage({ ...work, revision: work.revision + 1n }, restored);
    await button(page, "查看新版").click();
    await expect(page.getByLabel("当前版本 r2", { exact: true })).toBeVisible();
    await markReviewControl(page, button(frame, "打开账号帮助"), currentNote);
    await button(page, "关闭备注").click();
    await studio.saveHtmlPage(
      { ...work, revision: work.revision + 2n },
      restored.replace(accountSelect, "账号控件已移除"),
    );
    await expect(button(page, "查看新版")).toBeVisible();
    await account.scrollIntoViewIfNeeded();
    await expect(account).toBeInViewport();
    await expect(originalPin).toHaveCount(0);
    await button(page, "备注列表").click();
    await expect(row(originalNote)).toBeVisible();
    await expect(row(currentNote)).toBeVisible();
    await screenshot(page, testInfo, "html-note-history-version-pending");
    await expect(list.getByText("当前预览 · r2", { exact: true })).toBeVisible({ timeout: 2000 });
    await expect(list.getByText("来自 r0", { exact: true })).toHaveCount(2);
  });

  await test.step("在删除控件的最新版点击原版入口，滚到下拉框并高亮", async () => {
    await button(list, "关闭所有备注").click();
    await button(page, "查看新版").click();
    await expect(page.getByLabel("当前版本 r3", { exact: true })).toBeVisible();
    await expect(account).toHaveCount(0);
    await expect(originalPin).toHaveCount(0);
    await button(page, "备注列表").click();
    await row(originalNote).click();
    await expect(list).toContainText(originalNote);
    await expect(page.getByLabel("当前版本 r3", { exact: true })).toBeVisible();
    await button(list, "收起备注").click();
    await originalVersion(originalNote).click();
    await expect(page.getByLabel("当前版本 r0", { exact: true })).toBeVisible();
    await expect(account).toBeInViewport();
    await expect(originalPin).toBeInViewport();
    const pin = await originalPin.boundingBox();
    const target = await account.boundingBox();
    expect(Math.abs(pin.x - target.x)).toBeLessThan(4);
    expect(Math.abs(pin.y + pin.height * 0.45 - target.y)).toBeLessThan(4);
    await expect(page.getByText(originalNote, { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "html-note-history-original-location");
  });

  await test.step("打开原版时动态目标尚未出现，仍可阅读复现步骤", async () => {
    await button(page, "返回最新版").click();
    await expect(page.getByLabel("当前版本 r3", { exact: true })).toBeVisible();
    await button(page, "备注列表").click();
    await originalVersion(helpNote).click();
    await expect(page.getByLabel("当前版本 r0", { exact: true })).toBeVisible();
    await expect(help).toBeHidden();
    await expect(button(page, "备注 · " + helpNote)).toHaveCount(0);
    const notice = page.getByRole("status").filter({ hasText: "当前画面没有匹配的元素" });
    await expect(notice).toContainText(steps);
    await screenshot(page, testInfo, "html-note-history-original-steps");
  });
});

test("[WB-HTML-WORK-06] 同一页面连续新建并解决两条备注", async ({ page, studio }, testInfo) => {
  const work = await openReviewPage(page, studio);
  const save = button(htmlPageFrame(page), "保存申请");
  for (const text of ["确认保存按钮文案", "核对按钮对齐"]) {
    await test.step(text, async () => {
      await markReviewControl(page, save, text);
      await button(page, "解决").click();
      await expect(page.getByText("已解决", { exact: true })).toBeVisible();
      await screenshot(
        page,
        testInfo,
        text === "核对按钮对齐" ? "second-note-resolved" : "first-note-resolved",
      );
      await button(page, "关闭备注").click();
    });
  }
  const notes = await studio.readHtmlPageNotes(work);
  expect(notes.map((note) => [note.text, note.resolved])).toEqual([
    ["确认保存按钮文案", true],
    ["核对按钮对齐", true],
  ]);
});

test("[WB-HTML-WORK-07] 从针点重开具名输入框的备注", async ({ page, studio }, testInfo) => {
  const work = await openReviewPage(page, studio);
  const input = htmlPageFrame(page).getByRole("textbox", { name: "收件人" });
  await input.fill("合成输入值");
  await markReviewControl(page, input, "核对收件人字段");
  const [note] = await studio.readHtmlPageNotes(work);
  expect(note.targets).toHaveLength(1);
  expect(note.targets[0].tag).toBe("input");
  expect(JSON.stringify(note.targets)).not.toContain("合成输入值");
  await button(page, "关闭备注").click();
  await page.reload();
  const pin = button(page, "备注 · 核对收件人字段");
  await expect(pin).toBeInViewport();
  await pin.click();
  await expect(page.getByRole("dialog", { name: "原型备注" })).toContainText("核对收件人字段");
  await screenshot(page, testInfo, "named-input-note");
});

test("[WB-HTML-WORK-08] 同版次同画面可定位保存的留白区域", async ({ page, studio }, testInfo) => {
  const work = await openReviewPage(page, studio);
  await button(page, "备注").click();
  const overlay = await page.getByRole("button", { name: /框选备注位置/ }).boundingBox();
  const x = overlay.x + overlay.width * 0.6;
  const y = overlay.y + overlay.height * 0.55;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48, y + 40, { steps: 4 });
  await page.mouse.up();
  await saveReviewNote(page, "协调留白");
  await button(page, "关闭备注").click();
  const [note] = await studio.readHtmlPageNotes(work);
  expect(note.targets).toHaveLength(0);
  expect(note.width * note.viewportWidth).toBeCloseTo(48, 0);
  expect(note.height * note.viewportHeight).toBeCloseTo(40, 0);
  await page.reload();
  await button(page, "备注列表").click();
  const list = page.getByRole("dialog", { name: "所有备注" });
  await button(list, "展开备注 · 协调留白").click();
  await runMenuAction(list, "备注操作", "定位备注");
  const pin = button(page, "备注 · 协调留白");
  await expect(pin).toBeInViewport();
  const box = await pin.boundingBox();
  expect(Math.abs(box.x - x)).toBeLessThan(40);
  expect(Math.abs(box.y - y)).toBeLessThan(40);
  await screenshot(page, testInfo, "blank-area-location");
  await button(list, "关闭所有备注").click();
  await page.mouse.move(x - 120, y);
  await page.mouse.wheel(0, 380);
  await expect(pin).toBeHidden();
  await button(page, "备注列表").click();
  await button(list, "展开备注 · 协调留白").click();
  await expect(pin).toBeInViewport();
  const restored = await pin.boundingBox();
  expect(Math.abs(restored.y - box.y)).toBeLessThan(2);
  await button(list, "关闭所有备注").click();
  await page.setViewportSize({ width: 750, height: 650 });
  await expect(pin).toBeHidden();
});

test("[WB-HTML-WORK-09] 跨窗口删除后旧详情不能复制失效备注", async ({ page, studio }, testInfo) => {
  const clipboard = await enableCanvasClipboard(page, studio);
  const work = await openReviewPage(page, studio);
  const text = "核对按钮文案";
  await markReviewControl(page, button(htmlPageFrame(page), "保存申请"), text);
  await button(page, "关闭备注").click();
  const pin = button(page, "备注 · " + text);
  await pin.click();
  const peer = await page.context().newPage();
  try {
    await peer.goto(studio.url);
    await pageCard(peer, reviewTitle).click();
    await button(peer, "备注 · " + text).click();
    const otherDetail = peer.getByRole("dialog", { name: "原型备注" });
    await runMenuAction(otherDetail, "备注操作", "删除");
    await button(otherDetail, "确认删除").click();
    await expect(otherDetail).toBeHidden();
    expect(await studio.readHtmlPageNotes(work)).toHaveLength(0);
  } finally {
    await peer.close();
  }
  const detail = page.getByRole("dialog", { name: "原型备注" });
  await runMenuAction(detail, "备注操作", "复制修改指令");
  await expect(page.getByRole("status")).toContainText("这条备注已删除。");
  await expect(pin).toBeHidden();
  expect(clipboard.contents()).toBe("");
  await screenshot(page, testInfo, "removed-note-copy");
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
    await chooseScope(peer, "回收站");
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

test("[WB-HTML-WORK-11] 删除前页末条后仍能读齐剩余备注", async ({ page, studio }, testInfo) => {
  const texts = Array.from({ length: 22 }, (_, index) => "核对字段 " + String(index + 1));
  await studio.seedHtmlPage({ title: reviewTitle, source: reviewSource, noteTexts: texts });
  await page.goto(studio.url);
  await pageCard(page, reviewTitle).click();
  await button(page, "备注列表").click();
  const list = page.getByRole("dialog", { name: "所有备注" });
  const rows = list.getByText(/^核对字段 \d+$/);
  await expect(rows).toHaveCount(20);
  const firstPage = await rows.allTextContents();
  const lastOnPage = firstPage.at(-1);
  const unread = texts.filter((text) => !firstPage.includes(text));
  expect(unread).toHaveLength(2);
  const row = (panel, text) => button(panel, "展开备注 · " + text);

  const peer = await page.context().newPage();
  try {
    await peer.goto(studio.url);
    await pageCard(peer, reviewTitle).click();
    await button(peer, "备注列表").click();
    const peerList = peer.getByRole("dialog", { name: "所有备注" });
    await row(peerList, lastOnPage).click();
    await runMenuAction(peerList, "备注操作", "删除");
    await button(peerList, "确认删除").click();
    await expect(peerList.getByText("备注已删除", { exact: true })).toBeVisible();
  } finally {
    await peer.close();
  }

  await button(list, "加载更多").click();
  for (const text of unread) {
    await expect(row(list, text)).toBeVisible();
  }
  await expect(button(list, "加载更多")).toHaveCount(0);
  await row(list, unread[1]).scrollIntoViewIfNeeded();
  await screenshot(page, testInfo, "paged-notes-after-delete");
});
