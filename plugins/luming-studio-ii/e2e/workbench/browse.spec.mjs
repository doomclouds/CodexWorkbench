import { expect, failNextWorkbenchRead, observe, screenshot, test } from "../support/studio.mjs";

const alpha = "Alpha 项目工作台";
const beta = "Beta 项目工作台";

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function workbench(page) {
  return page.getByRole("region", { name: "作品管理", exact: true });
}

function works(page) {
  return page.getByRole("article");
}

function board(page, title) {
  return button(page, "打开白板：" + title);
}

function titleOfBoard(page) {
  return page.getByRole("textbox", { name: "白板名称", exact: true });
}

function searchInput(page) {
  return page.getByRole("textbox", { name: "搜索作品名称", exact: true });
}

async function openSearch(page) {
  await button(page, "搜索作品").click();
  const input = searchInput(page);
  await expect(input).toBeFocused();
  return input;
}

async function displayedTitles(page) {
  return works(page).getByRole("heading", { level: 3 }).allTextContents();
}

async function expectHome(page, studio) {
  await expect(
    page.getByRole("heading", { level: 1, name: studio.workbenchTitle, exact: true }),
  ).toBeVisible();
}

async function expectAllWorks(page) {
  await expect(button(page, "全部作品视图")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "全部作品")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "全部作品", exact: true })).toBeVisible();
  await expect(button(page, "查看未归入项目")).not.toHaveAttribute("aria-current", "page");
}

async function visibleDirectoryState(page, studio) {
  const input = searchInput(page);
  const expanded = await input.isVisible();
  const heading = await page.getByRole("heading", { level: 1 }).textContent();
  expect([studio.workbenchTitle, "已固定"]).toContain(heading);
  return {
    scope: heading === studio.workbenchTitle ? "recent" : "pinned",
    expanded,
    query: expanded ? await input.inputValue() : "",
    visibleTitles: await displayedTitles(page),
  };
}

test.describe("工作台浏览与导航", () => {
  test("[WB-BROWSE-01] 从根入口查看空目录和固定范围空状态", async ({ page, studio }, testInfo) => {
    await page.goto(studio.url);
    await expectHome(page, studio);
    await expectAllWorks(page);
    await expect(works(page)).toHaveCount(0);
    await expect(button(page.getByRole("region", { name: "新建作品" }), "新建白板")).toBeEnabled();
    await screenshot(page, testInfo, "workbench-empty");

    const root = button(page, "查看未归入项目");
    await root.click();
    await expect(root).toHaveAttribute("aria-current", "page");
    const results = page.getByRole("region", { name: "当前文件夹作品", exact: true });
    await expect(results.getByText("此文件夹为空", { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "workbench-empty-unassigned");

    await button(page, "查看已固定").click();
    await expect(
      page.getByRole("heading", { level: 1, name: "已固定", exact: true }),
    ).toBeVisible();
    await expect(workbench(page).getByRole("heading", { name: "还没有固定作品" })).toBeVisible();
    await expect(button(workbench(page), "新建白板")).toHaveCount(0);
    await screenshot(page, testInfo, "workbench-empty-pinned");

    await button(page, studio.workbenchBackLabel).click();
    await expectHome(page, studio);
    await expectAllWorks(page);
    await expect(works(page)).toHaveCount(0);
  });

  test("[WB-BROWSE-02] 标题搜索忽略大小写与外侧空白，清除和 Esc 恢复列表", async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedBoards([{ title: alpha }, { title: beta }]);
    await page.goto(studio.url);
    await expect(board(page, alpha)).toBeVisible();
    await expect(board(page, beta)).toBeVisible();

    const input = await openSearch(page);
    const search = page.getByRole("search", { name: "作品搜索", exact: true });
    await expect(search).toHaveCSS("outline-style", "solid");
    await expect(search).toHaveCSS("outline-width", "2px");
    await expect(input).toHaveCSS("outline-style", "none");
    await input.fill("  ALPHA  ");
    await expect(board(page, alpha)).toBeVisible();
    await expect(board(page, beta)).toHaveCount(0);
    await screenshot(page, testInfo, "workbench-search-match");

    await input.fill("没有匹配的合成板");
    await expect(
      workbench(page).getByRole("heading", { name: "没有找到匹配的作品" }),
    ).toBeVisible();
    await expect(workbench(page).getByText("试试其他名称。")).toBeVisible();
    await expect(works(page)).toHaveCount(0);
    await screenshot(page, testInfo, "workbench-search-empty");

    await input.press("Escape");
    await expect(input).toHaveCount(0);
    await expect(button(page, "搜索作品")).toBeFocused();
    await expect(board(page, alpha)).toBeVisible();
    await expect(board(page, beta)).toBeVisible();

    await openSearch(page);
    await input.fill("Beta");
    await expect(board(page, alpha)).toHaveCount(0);
    await button(page, "清除搜索").click();
    await expect(input).toHaveCount(0);
    await expect(button(page, "搜索作品")).toBeFocused();
    await expect(board(page, alpha)).toBeVisible();
  });

  test("[WB-BROWSE-03] 最近与固定范围可切换，固定页左上返回清空查询", async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedBoards([{ title: alpha, pinned: true }, { title: beta }]);
    await page.goto(studio.url);
    await expect(board(page, beta)).toBeVisible();
    await button(page, "查看已固定").click();
    await expect(
      page.getByRole("heading", { level: 1, name: "已固定", exact: true }),
    ).toBeVisible();
    await expect(board(page, alpha)).toBeVisible();
    await expect(board(page, beta)).toHaveCount(0);
    await screenshot(page, testInfo, "workbench-pinned");

    const input = await openSearch(page);
    await input.fill("Alpha");
    await button(page, "首页").click();
    await expectHome(page, studio);
    await expect(button(page, "首页")).toHaveAttribute("aria-current", "page");
    await expect(input).toHaveValue("");
    await expect(board(page, beta)).toBeVisible();

    await input.fill("Beta");
    await expect(board(page, alpha)).toHaveCount(0);
    await button(page, "查看已固定").click();
    await expect(input).toHaveValue("");
    await expect(board(page, alpha)).toBeVisible();
    await input.fill("Alpha");
    await button(page, studio.workbenchBackLabel).click();
    await expectHome(page, studio);
    await expectAllWorks(page);
    await expect(button(page, "清除搜索")).toHaveCount(0);
    await expect(board(page, beta)).toBeVisible();
    await observe(testInfo, "browse-pinned-return", {
      expanded: await input.isVisible(),
      query: (await input.isVisible()) ? await input.inputValue() : "",
      visibleTitles: await displayedTitles(page),
    });
    await screenshot(page, testInfo, "workbench-pinned-return");

    await button(page, "查看已固定").click();
    await expect(board(page, beta)).toHaveCount(0);
    await page.reload();
    await expectAllWorks(page);
    const librarySearch = await openSearch(page);
    await librarySearch.fill("Beta");
    await expect(board(page, beta)).toBeVisible();
    await expect(board(page, alpha)).toHaveCount(0);
  });

  test("[WB-BROWSE-04] 最近列表先展示固定作品，再按更新顺序展示普通作品", async ({
    page,
    studio,
  }, testInfo) => {
    const pinned = "早期固定板";
    const old = "早期普通板";
    const newest = "最新普通板";
    await studio.seedBoards([{ title: pinned, pinned: true }, { title: old }]);
    await page.goto(studio.url);
    await button(page, "首页").click();
    await expect(board(page, pinned)).toBeVisible();
    await expect(board(page, old)).toBeVisible();
    await studio.seedBoards([{ title: newest }]);
    await page.reload();
    await button(page, "首页").click();
    await expect(board(page, newest)).toBeVisible();
    await expect(works(page)).toHaveCount(3);
    await expect(works(page).getByRole("heading", { level: 3 })).toHaveText([pinned, newest, old]);
    await screenshot(page, testInfo, "workbench-recent-order");
  });

  test("[WB-BROWSE-05] 目录满页后读取下一页，最终作品不重不漏", async ({
    page,
    studio,
  }, testInfo) => {
    const titles = Array.from({ length: 62 }, (_, index) => `分页工作板 ${index + 1}`);
    await studio.seedBoards(titles.map((title) => ({ title })));
    await page.goto(studio.url);
    await button(page, "首页").click();

    const rows = works(page);
    const more = button(workbench(page), "加载更多");
    await expect(rows.first()).toBeVisible();
    await expect(more).toBeVisible();
    const first = await displayedTitles(page);
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThan(titles.length);
    expect(new Set(first).size).toBe(first.length);
    await screenshot(page, testInfo, "workbench-first-page");

    const pageTotals = [first.length];
    for (let count = first.length; count < titles.length; count = await rows.count()) {
      await more.click();
      await expect.poll(() => rows.count()).toBeGreaterThan(count);
      pageTotals.push(await rows.count());
    }

    await expect(rows).toHaveCount(titles.length);
    await expect(more).toHaveCount(0);
    const all = await displayedTitles(page);
    expect(all.slice(0, first.length)).toEqual(first);
    expect([...all].sort()).toEqual([...titles].sort());
    await observe(testInfo, "browse-page-totals", { pageTotals });
    await screenshot(page, testInfo, "workbench-all-pages");
  });

  test("[WB-BROWSE-06] 从卡片和列表打开白板，浏览器前进后退和顶栏返回可用", async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedBoards([{ title: alpha }, { title: beta }]);
    await page.goto(studio.url);
    await expectHome(page, studio);
    await button(page, "切换为卡片视图").click();
    await expect(button(page, "切换为列表视图")).toBeVisible();

    await board(page, alpha).click();
    await expect(titleOfBoard(page)).toHaveValue(alpha);
    await screenshot(page, testInfo, "workbench-open-from-grid");

    await page.goBack();
    await expectHome(page, studio);
    await expect(board(page, alpha)).toBeVisible();
    await page.goForward();
    await expect(titleOfBoard(page)).toHaveValue(alpha);

    await button(page, studio.workbenchBackLabel).click();
    await expectHome(page, studio);
    await button(page, "切换为列表视图").click();
    await expect(button(page, "切换为卡片视图")).toBeVisible();
    await board(page, beta).press("Enter");
    await expect(titleOfBoard(page)).toHaveValue(beta);
    await button(page, studio.workbenchBackLabel).click();
    await expectHome(page, studio);
    await expect(board(page, beta)).toBeVisible();
    await expect(button(page, "切换为卡片视图")).toBeVisible();
    await screenshot(page, testInfo, "workbench-return-to-list");
  });

  test("[WB-BROWSE-07] 从已固定的搜索结果开板，浏览器和白板返回都保留原查询", async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedBoards([{ title: alpha, pinned: true }, { title: beta }]);
    await page.goto(studio.url);
    await button(page, "查看已固定").click();
    const input = await openSearch(page);
    await input.fill("Alpha");
    await board(page, alpha).click();
    await expect(titleOfBoard(page)).toHaveValue(alpha);

    await page.goBack();
    await expect(board(page, alpha)).toBeVisible();
    await expect(button(page, "查看已固定")).toHaveAttribute("aria-current", "page");
    await expect(input).toHaveValue("Alpha");
    const browserBack = await visibleDirectoryState(page, studio);
    await screenshot(page, testInfo, "workbench-search-history-back");
    await page.goForward();
    await expect(titleOfBoard(page)).toHaveValue(alpha);

    await button(page, studio.workbenchBackLabel).click();
    await expect(board(page, alpha)).toBeVisible();
    await expect(button(page, "查看已固定")).toHaveAttribute("aria-current", "page");
    await expect(input).toHaveValue("Alpha");
    const boardBack = await visibleDirectoryState(page, studio);
    await observe(testInfo, "browse-board-return", { browserBack, boardBack });
    expect(browserBack).toEqual({
      scope: "pinned",
      expanded: true,
      query: "Alpha",
      visibleTitles: [alpha],
    });
    expect(boardBack).toEqual(browserBack);
    await screenshot(page, testInfo, "workbench-search-return");
  });

  test("[WB-BROWSE-08] 续页读取失败保留已加载作品，重试能接回缺失页", async ({
    page,
    studio,
  }, testInfo) => {
    const titles = Array.from({ length: 62 }, (_, index) => `续页重试样板 ${index + 1}`);
    await studio.seedBoards(titles.map((title) => ({ title })));
    await page.goto(studio.url);
    await button(page, "首页").click();
    const more = button(workbench(page), "加载更多");
    const retry = button(page, "重试");
    await expect(more).toBeVisible();
    const first = await displayedTitles(page);

    await failNextWorkbenchRead(page, studio);
    await more.click();
    await expect(retry).toBeVisible();
    expect(await displayedTitles(page)).toEqual(first);
    await screenshot(page, testInfo, "workbench-append-failed");

    await retry.click();
    await expect(works(page)).toHaveCount(titles.length);
    await expect(retry).toHaveCount(0);
    await expect(more).toHaveCount(0);
    const all = await displayedTitles(page);
    expect(all.slice(0, first.length)).toEqual(first);
    expect([...all].sort()).toEqual([...titles].sort());
    await screenshot(page, testInfo, "workbench-append-retried");
  });

  test("[WB-BROWSE-09] 用小写重音字母搜索大写重音标题", async ({ page, studio }, testInfo) => {
    const accent = "Élodie 需求板";
    await studio.seedBoards([{ title: accent }, { title: beta }]);
    await page.goto(studio.url);
    await expect(board(page, accent)).toBeVisible();
    const input = await openSearch(page);
    await input.fill("élodie");
    await expect(board(page, beta)).toHaveCount(0);
    const missing = workbench(page).getByRole("heading", { name: "没有找到匹配的作品" });
    await expect
      .poll(async () => (await board(page, accent).isVisible()) || (await missing.isVisible()))
      .toBe(true);
    await observe(testInfo, "browse-unicode-search", {
      visibleTitles: await displayedTitles(page),
    });
    await screenshot(page, testInfo, "workbench-accent-search");
  });

  test("[WB-BROWSE-10] 外部更新后后台读取短暂失败时目录自动恢复", async ({
    page,
    studio,
  }, testInfo) => {
    const existing = "后台更新前的已加载白板";
    await studio.seedBoards([{ title: existing }]);
    await page.goto(studio.url);
    await expect(board(page, existing)).toBeVisible();

    await button(page, "首页").click();
    await failNextWorkbenchRead(page, studio);
    const peer = await page.context().newPage();
    try {
      await peer.goto(studio.url);
      await button(peer, "新建白板").click();
      await expect(titleOfBoard(peer)).toHaveValue("未命名白板");
      await button(peer, studio.workbenchBackLabel).click();
      await expect(board(peer, "未命名白板")).toBeVisible();
      await expect(board(page, existing)).toBeVisible();
      await screenshot(peer, testInfo, "workbench-external-board-saved");
      try {
        await expect(board(page, "未命名白板")).toBeVisible({ timeout: 5_000 });
      } finally {
        await screenshot(page, testInfo, "workbench-after-one-refresh-failure");
      }
    } finally {
      await peer.close();
    }
  });

  test("[WB-BROWSE-11] 从作品库切换首页和已固定，再回到原目录打开白板", async ({
    page,
    studio,
  }, testInfo) => {
    await studio.seedBoards([{ title: alpha, pinned: true }, { title: beta }]);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(studio.url);
    const library = button(page, "查看未归入项目");
    const home = button(page, "首页");
    const pinned = button(page, "查看已固定");
    const titles = works(page).getByRole("heading", { level: 3 });
    await expectAllWorks(page);
    await library.click();
    await expect(library).toHaveAttribute("aria-current", "page");
    await expect(titles).toHaveText([alpha, beta]);
    await button(page, "切换为卡片视图").click();
    await screenshot(page, testInfo, "library-grid");

    await home.click();
    await expect(home).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("继续你的创作", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "最近作品", exact: true })).toBeVisible();
    const create = page.getByRole("region", { name: "新建作品", exact: true });
    await expect(create.getByRole("button")).toHaveCount(4);
    await expect(button(create, "新建白板")).toBeEnabled();
    await expect(titles).toHaveText([alpha, beta]);
    await screenshot(page, testInfo, "home-recent");

    await pinned.click();
    await expect(pinned).toHaveAttribute("aria-current", "page");
    await expect(titles).toHaveText([alpha]);
    await expect(create).toHaveCount(0);
    await library.click();
    await expect(library).toHaveAttribute("aria-current", "page");
    await expect(titles).toHaveText([alpha, beta]);
    await expect(button(page, "切换为列表视图")).toBeVisible();
    await board(page, beta).click();
    await expect(titleOfBoard(page)).toHaveValue(beta);
  });
});
