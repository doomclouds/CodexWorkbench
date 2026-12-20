import {
  expect,
  handbookHtml,
  htmlPageFrame,
  imageLoaded,
  observe,
  openOfflineHtml,
  screenshot,
  test,
} from "../support/studio.mjs";

const title = "通讯协议手册";
const newHeading = "尚未切换的新版";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

test("[WB-HTML-EXPORT-01] HTML 分享下载使用正在看的保存版本，离线保留交互和素材", async ({
  page,
  studio,
}, testInfo) => {
  const asset = await studio.uploadHtmlFixtureImage();
  const source = handbookHtml(title, asset);
  const work = await studio.seedHtmlPage({ title, source });
  await page.goto(studio.url);
  await button(page, "打开 HTML 页面：" + title).click();
  await expect(
    htmlPageFrame(page).getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await studio.saveHtmlPage(work, handbookHtml(newHeading, asset));

  await test.step("从分享弹窗下载原画面的保存版本", async () => {
    await expect(button(page, "查看新版")).toBeVisible();
    await screenshot(page, testInfo, "html-saved-preview");
    const share = button(page, "分享");
    await expect(share).toBeVisible();
    await share.click();
    const popover = page.getByRole("dialog", { name: "分享与导出", exact: true });
    await expect(
      popover.getByText("正在查看 r0，已有更新版本。下载后可在浏览器中离线打开。", {
        exact: true,
      }),
    ).toBeVisible();
    const downloadHtml = button(page, "下载 HTML");
    await expect(downloadHtml).toBeEnabled();
    await screenshot(page, testInfo, "html-download-popover");

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 15_000 }),
      downloadHtml.click(),
    ]);
    await studio.restart();
    const exported = await openOfflineHtml(page, download, testInfo, title + "-r0.html");
    try {
      await expect(exported.frame.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(
        exported.frame.getByRole("heading", { name: newHeading, exact: true }),
      ).toHaveCount(0);
      await expectOfflineWorkbook(exported.frame);
      await screenshot(exported.offline, testInfo, "html-handbook-offline");
    } finally {
      await exported.close();
    }
    await observe(testInfo, "offline-html-export", {
      extension: ".html",
      openedVia: "file:",
      disconnected: true,
      fromRevision: String(work.revision),
      preserved: ["工作表切换", "字段搜索", "填写方筛选", "Studio 托管素材"],
    });
  });
});

test("[WB-HTML-EXPORT-02] 自包含页面只需下载一个文件也能离线使用", async ({
  page,
  studio,
}, testInfo) => {
  const localName = "自包含协议手册";
  await studio.seedHtmlPage({ title: localName, source: handbookHtml(localName) });
  await page.goto(studio.url);
  await button(page, "打开 HTML 页面：" + localName).click();
  await button(page, "分享").click();
  const trigger = button(page, "下载 HTML");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    trigger.click(),
  ]);
  const exported = await openOfflineHtml(page, download, testInfo, localName + "-r0.html");
  try {
    await expect(
      exported.frame.getByRole("heading", { name: localName, exact: true }),
    ).toBeVisible();
    await button(exported.frame, "指令应用").click();
    await expect(exported.frame.getByRole("cell", { name: "0005", exact: true })).toBeVisible();
  } finally {
    await exported.close();
  }
});

test("[WB-HTML-EXPORT-03] 分享弹窗在焦点移出时关闭并保留正文的第一次点击", async ({
  page,
  studio,
}, testInfo) => {
  await studio.seedHtmlPage({ title, source: handbookHtml(title) });
  await page.goto(studio.url);
  await button(page, "打开 HTML 页面：" + title).click();
  const frame = htmlPageFrame(page);
  const share = button(page, "分享");
  const popover = page.getByRole("dialog", { name: "分享与导出" });
  await page.getByRole("textbox", { name: "HTML 页面名称", exact: true }).focus();
  for (const label of ["预览尺寸", "缩小网页", "重置预览缩放", "放大网页", "版本历史"]) {
    await page.keyboard.press("Tab");
    await expect(button(page, label)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(button(page, "备注")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(share).toBeFocused();
  await share.click();
  await button(frame, "指令应用").click();
  await expect(frame.getByRole("heading", { name: "指令应用", exact: true })).toBeVisible();
  await expect(popover).toBeHidden();
  await share.click();
  await expect(button(popover, "下载 HTML")).toBeFocused();
  await expect(button(popover, "关闭分享")).toHaveCount(0);
  await screenshot(page, testInfo, "html-share-download-focused");
  await page.keyboard.press("Tab");
  await expect(popover).toBeHidden();
  await share.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(button(page, "备注")).toBeFocused();
  await share.click();
  await page.keyboard.press("Escape");
  await expect(share).toBeFocused();
  await expect(popover).toBeHidden();
  await share.click();
  await share.click();
  await expect(popover).toBeHidden();
});

async function expectOfflineWorkbook(frame) {
  const image = frame.getByRole("img", { name: "本地协议示例图", exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => imageLoaded(image)).toBe(true);
  for (const sheet of ["协议框架", "指令字段", "指令应用", "用例字段"]) {
    await button(frame, sheet).click();
    await expect(frame.getByRole("heading", { name: sheet, exact: true })).toBeVisible();
  }

  await frame.getByRole("combobox", { name: "填写方", exact: true }).selectOption("设备端");
  await expect(frame.getByRole("cell", { name: "03", exact: true })).toBeVisible();
  await expect(frame.getByRole("cell", { name: "12", exact: true })).toBeVisible();
  await expect(frame.getByRole("cell", { name: "25", exact: true })).toHaveCount(0);
  await frame.getByRole("searchbox", { name: "搜索字段", exact: true }).fill("状态码");
  await expect(frame.getByRole("cell", { name: "07", exact: true })).toBeVisible();
  await expect(frame.getByRole("cell", { name: "03", exact: true })).toHaveCount(0);
}
