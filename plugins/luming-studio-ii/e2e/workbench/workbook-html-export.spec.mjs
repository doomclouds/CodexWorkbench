import {
  expect,
  ledgerSheetPresentation,
  ledgerSheets,
  observe,
  openOfflineHtml,
  screenshot,
  test,
} from "../support/studio.mjs";

const title = "项目收支明细离线版";
const longText = "已完成现场交付。反馈涉及收款、设备和后续联调安排。".repeat(8);
const literal = '<img src="https://invalid.test/image" onerror="alert(1)">';

test("[WB-WORKBOOK-26] 工作簿从分享下载的 HTML 可离线切换完整工作表", async ({
  page,
  studio,
}, testInfo) => {
  const sheets = ledgerSheets();
  const nativeSheets = ledgerSheetPresentation();
  sheets[0].rows.push({ values: [longText, literal] });
  nativeSheets[0].config.rowlen = { 2: 46 };
  nativeSheets[0].celldata.find(({ r, c }) => r === 2 && c === 4).v.ct.fa = '"¥"#,##0.00';
  const saved = await studio.seedWorkbook({ title, sheets, nativeSheets });
  await page.goto(studio.url);
  await page.getByRole("button", { name: "打开表格工作簿：" + title, exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "分享", exact: true }).click();

  const share = page.getByRole("dialog", { name: "分享与导出", exact: true });
  const downloadHtml = share.getByRole("button", { name: "下载离线 HTML", exact: true });
  await expect(downloadHtml).toBeEnabled();
  await screenshot(page, testInfo, "workbook-html-export-share");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    downloadHtml.click(),
  ]);
  const { offline, close, requests } = await openOfflineHtml(
    page,
    download,
    testInfo,
    title + ".html",
  );

  try {
    await expect(offline.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(offline.getByText("保存版本 r" + saved.revision, { exact: true })).toBeVisible();
    const tabs = offline.getByRole("navigation", { name: "工作表" }).getByRole("link");
    await expect(tabs).toHaveText(["收支明细", "月度汇总"]);
    await expect(offline.getByRole("heading", { name: "收支明细", exact: true })).toBeVisible();
    const header = offline.getByRole("columnheader", { name: "摘要", exact: true });
    await expect(header).toHaveCSS("background-color", "rgb(43, 83, 82)");
    await expect(header).toHaveCSS("width", "235px");
    const rent = offline.getByRole("row").filter({ hasText: "设备租赁" });
    await expect(rent).toHaveCSS("height", "46px");
    await expect(rent.getByRole("cell", { name: "¥6,800.00", exact: true })).toBeVisible();
    const description = offline.getByRole("cell", { name: longText, exact: true });
    await expect(description).toHaveCSS("white-space", "pre-wrap");
    expect((await description.boundingBox()).height).toBeGreaterThan(100);
    await expect(offline.getByRole("cell", { name: literal, exact: true })).toBeVisible();
    await expect(offline.getByRole("img")).toHaveCount(0);
    await screenshot(offline, testInfo, "workbook-html-offline-detail");

    await offline.getByRole("link", { name: "月度汇总", exact: true }).press("Enter");
    await expect(offline.getByRole("heading", { name: "收支明细", exact: true })).toBeHidden();
    await expect(offline.getByRole("heading", { name: "月度汇总", exact: true })).toBeVisible();
    await expect(offline.getByRole("cell", { name: "¥10,400.00", exact: true })).toBeVisible();
    await screenshot(offline, testInfo, "workbook-html-offline-summary");
    expect(requests).toEqual([]);
  } finally {
    await close();
  }

  await observe(testInfo, "workbook-html-offline", {
    revision: String(saved.revision),
    sheets: ["收支明细", "月度汇总"],
    openedVia: "file:",
    disconnected: true,
    externalRequests: requests.length,
  });
});
