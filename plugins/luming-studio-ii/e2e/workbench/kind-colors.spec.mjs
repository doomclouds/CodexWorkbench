import {
  expect,
  observe,
  readCreateWorkState,
  readPressedWorkKind,
  readWorkKindPalette,
  screenshot,
  test,
} from "../support/studio.mjs";

const titles = ["协作白板", "交互原型", "验收记录", "方案文档"];
const openLabels = [
  "打开白板：协作白板",
  "打开 HTML 页面：交互原型",
  "打开表格工作簿：验收记录",
  "打开文档：方案文档",
];

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function assertPalette(palette, property = "color") {
  expect(Object.keys(palette).sort()).toEqual(["board", "document", "htmlPage", "workbook"]);
  const colors = Object.values(palette);
  expect(new Set(colors.map((item) => item[property])).size).toBe(4);
  for (const { alpha, contrast } of colors) {
    expect(alpha).toBe(255);
    expect(contrast).toBeGreaterThanOrEqual(3);
  }
}

async function paletteAt(page, surface, theme, info) {
  const palette = await readWorkKindPalette(page, surface);
  await observe(info, `${theme}-${surface}-palette`, palette);
  assertPalette(palette);

  return palette;
}

async function checkCreateInteractions(page, theme, info) {
  const region = page.getByRole("region", { name: "新建作品", exact: true });
  const states = [];
  for (const control of await region.getByRole("button").all()) {
    await button(page, "筛选作品").hover();
    const idle = await readCreateWorkState(control);
    await control.hover();
    await expect.poll(async () => (await readCreateWorkState(control)).art).not.toEqual(idle.art);
    const hovered = await readCreateWorkState(control);
    assertPalette(await readWorkKindPalette(page, "create"));
    const pressed = await readPressedWorkKind(page, control);
    expect(pressed.state.art.background).not.toBe(hovered.art.background);
    assertPalette(pressed.palette);
    await control.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(control).toBeFocused();
    const focused = await readCreateWorkState(control);
    expect(focused).toMatchObject({ focused: true, focusRing: true });
    states.push({ idle, hovered, pressed, focused });
  }

  await screenshot(page, info, `${theme}-creation-focus`);
  await observe(info, `${theme}-creation-states`, states);
}

async function verifyMenuIcons(page, label, library, theme, info) {
  await button(page, label).click();
  const menu = page.getByRole("menu", { name: label, exact: true });
  await expect(menu).toBeVisible();
  const palette = await readWorkKindPalette(menu, "menu");
  assertPalette(palette, "ink");
  for (const [kind, { ink }] of Object.entries(palette)) {
    expect(ink).toBe(library[kind].ink);
  }

  await screenshot(page, info, theme + (label === "新建作品" ? "-create-menu" : "-filter-menu"));
  await observe(info, theme + (label === "新建作品" ? "-create-menu" : "-filter-menu"), palette);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
}

async function recycleWorks(page) {
  for (const title of titles) {
    const manage = button(page, "管理作品：" + title);
    await manage.click();
    await page.getByRole("menuitem", { name: "移入回收站", exact: true }).click();
    await expect(manage).toHaveCount(0);
  }
}

test("[WB-COLORS-01] 四类作品在明暗主题可凭颜色和图标分辨，卡片与列表一致", async ({
  page,
  studio,
}, info) => {
  await studio.seedBoards([{ title: titles[0] }]);
  await studio.seedHtmlPage({ title: titles[1], source: "<!doctype html><h1>交互原型</h1>" });
  await studio.seedWorkbook({
    title: titles[2],
    sheets: [{ name: "用例", columnNames: ["编号"] }],
  });
  await studio.seedDocumentWork({ title: titles[3], blocks: [] });
  await page.setViewportSize({ width: 1366, height: 920 });
  await page.goto(studio.url);
  for (const label of openLabels) {
    await expect(button(page, label)).toBeVisible();
  }

  const library = {};
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(
      button(page, theme === "light" ? "切换为暗色主题" : "切换为明亮主题"),
    ).toBeVisible();
    const toCards = button(page, "切换为卡片视图");
    if (await toCards.isVisible()) {
      await toCards.click();
    }
    await screenshot(page, info, `${theme}-creation-and-cards`);
    await paletteAt(page, "create", theme, info);
    library[theme] = await paletteAt(page, "library", theme, info);
    await checkCreateInteractions(page, theme, info);
    await verifyMenuIcons(page, "新建作品", library[theme], theme, info);
    await verifyMenuIcons(page, "筛选作品", library[theme], theme, info);

    await button(page, "切换为列表视图").click();
    await screenshot(page, info, `${theme}-list`);
    expect(await readWorkKindPalette(page, "library")).toEqual(library[theme]);
  }

  await recycleWorks(page);
  await button(page, "筛选作品").click();
  await page.getByRole("menuitemradio", { name: "回收站", exact: true }).click();
  for (const title of titles) {
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await screenshot(page, info, `${theme}-recycle`);
    expect(await paletteAt(page, "recycle", theme, info)).toEqual(library[theme]);
  }
});
