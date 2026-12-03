import {
  downloadBoardExport,
  expect,
  inspectBoardExport,
  observe,
  readCanvas,
  screenshot,
  test,
} from "../support/studio.mjs";

const colors = {
  svg: [181, 68, 151],
  image: [33, 122, 119],
  video: [0, 0, 253],
};
const svg = (label, fill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 188 138"><title>${label}</title><rect width="188" height="138" fill="${fill}"/></svg>`;

const samples = [
  { kind: "shape", label: "流程节点", outline: "rounded", fill: "#e6eeff" },
  { kind: "text", label: "说明文字" },
  { kind: "note", label: "计划便签", fill: "#f9e56f" },
  { kind: "section", label: "透明分区", transparent: true },
  { kind: "connector", label: "进度连线", start: { x: 70, y: 240 }, end: { x: 210, y: 285 } },
  {
    kind: "ink",
    label: "画笔轨迹",
    points: [2, 2, 68, 18, 118, 65],
    stroke: "#2e638f",
    strokeWidth: 3,
  },
  { kind: "sticker", label: "爱心贴纸", stickerIconId: "heart" },
  { kind: "link", label: "查看计划", href: "https://example.test/plan" },
  {
    kind: "image",
    label: "配图素材",
    mediaFixture: "board-svg",
    naturalSize: { width: 120, height: 90 },
  },
  { kind: "video", label: "无海报视频", mediaFixture: "blue-frame" },
  { kind: "svg", label: "原生图解", source: svg("可读的图解布局", "#b54497") },
  {
    kind: "table",
    label: "交付表格",
    head: true,
    rows: [
      ["节点", "状态"],
      ["首个表格数据", "完成"],
    ],
    rowIds: ["r1", "r2"],
    columnIds: ["c1", "c2"],
  },
  {
    kind: "todo",
    label: "核对清单",
    items: [{ id: "to-check", text: "实际待办内容", checked: true }],
  },
  {
    kind: "document",
    label: "原生方案",
    document: {
      blocks: [
        { id: "doc-h", type: "heading", props: { level: 2 }, content: "实际文档标题" },
        { id: "doc-p", type: "paragraph", content: "实际文档正文" },
      ],
    },
  },
];
const objects = samples.map((object, index) => ({
  id: "fidelity-" + object.kind,
  x: 38 + (index % 4) * 224,
  y: 40 + Math.floor(index / 4) * 172,
  width: 188,
  height: 138,
  ...object,
}));

async function openMixedBoard(page, studio, sample = objects) {
  const board = await studio.seedBasicBoard({ title: "混合对象导出复验", objects: sample });
  await page.goto(board.url);
  await expect(page.getByRole("textbox", { name: "白板名称", exact: true })).toHaveValue(
    board.title,
  );

  return board;
}

async function openPanel(page) {
  await page.getByRole("button", { name: "分享", exact: true }).click();
  await page.getByRole("tab", { name: "导出", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "导出", exact: true });
  await expect(panel).toBeVisible();

  return panel;
}

async function exported(page, studio, panel, label, format, palette = colors) {
  const trigger = panel.getByRole("button", { name: label });
  await expect(trigger).toBeEnabled();
  const download = await downloadBoardExport(page, studio, trigger);

  return inspectBoardExport(page, download, format, palette);
}

function expectRealImages(result) {
  expect(result.width).toBeGreaterThan(450);
  expect(result.height).toBeGreaterThan(400);
  for (const [object, pixels] of Object.entries(result.counts)) {
    expect(
      pixels,
      "The downloaded image must paint the real " + object + " content",
    ).toBeGreaterThan(100);
  }
}

function paintedKinds(result) {
  return Object.keys(result.counts)
    .filter((kind) => result.counts[kind] > 100)
    .sort();
}

test("[TOPBAR-FID-01] 混合白板导出 PNG 和 SVG，解码核对媒体及图解像素", async ({
  page,
  studio,
}, testInfo) => {
  const sample = objects;
  const board = await openMixedBoard(page, studio, sample);
  const panel = await openPanel(page);
  const png = await exported(page, studio, panel, /^PNG 图片/u, "png");
  const svg = await exported(page, studio, panel, /^SVG 图片/u, "svg");
  expect(png.width).toBeGreaterThan(450);
  expect(svg.width).toBeGreaterThan(450);
  expectRealImages(png);
  expectRealImages(svg);
  for (const content of ["首个表格数据", "实际待办内容", "实际文档标题", "example.test/plan"]) {
    expect(svg.markup).toContain(content);
  }

  const json = await exported(page, studio, panel, /^白板文件/u, "json");
  expect(JSON.stringify(json)).toContain(board.title);
  expect(JSON.stringify(json)).toContain("首个表格数据");
  await observe(testInfo, "painted-shape-assets", {
    objects: sample.length,
    png: paintedKinds(png),
    svg: paintedKinds(svg),
  });
  await screenshot(page, testInfo, "full-board-formats");
});

test("[TOPBAR-FID-02] 打开实际导出的整板网页，并核对 SVG 图解和选区范围", async ({
  page,
  studio,
}, testInfo) => {
  await openMixedBoard(page, studio);
  const panel = await openPanel(page);
  const html = await exported(page, studio, panel, /^整板网页/u, "html");
  expect(html.text).toContain("实际文档正文");
  expect(html.text).toContain("实际待办内容");
  expect(html.videos).toBe(1);
  expect(html.rows).toBe(2);
  expect(html.embedded).toBe(0);
  expect(html.pictures).toBeGreaterThanOrEqual(2);

  await screenshot(page, testInfo, "html-export-finished");
  await page.keyboard.press("Escape");
  const canvas = await readCanvas(page, studio);
  const table = canvas.objects.find(({ id }) => id === "fidelity-table")?.box;
  expect(table).toBeDefined();
  await page.mouse.click(table.x + table.width / 2, table.y + table.height / 2);
  const selectionPanel = await openPanel(page);
  await selectionPanel.getByRole("combobox", { name: "导出范围" }).selectOption("selection");
  const selection = await exported(page, studio, selectionPanel, /^选区网页/u, "html");
  expect(selection.rows).toBe(2);
  expect(selection.text).toContain("首个表格数据");
  expect(selection.text).not.toContain("实际文档正文");
  expect(selection.embedded).toBe(0);

  await observe(testInfo, "offline-rendered-shapes", {
    tableRows: html.rows,
    videoPlayers: html.videos,
    imageNodes: html.pictures,
    embeddedRegions: html.embedded,
  });
});

const historyColors = {
  oldPlate: [211, 49, 111],
  currentPlate: [41, 129, 96],
  inlineAsset: [42, 173, 234],
  neighbor: [232, 130, 31],
};
const oldPlate = {
  id: "historical-fidelity-plate",
  kind: "svg",
  label: "版本图解",
  x: 90,
  y: 120,
  width: 260,
  height: 160,
  source: versionPlate("#d3316f"),
};

function versionPlate(color) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 160"><rect width="260" height="160" fill="' +
    color +
    '"/><rect x="12" y="12" width="82" height="42" fill="#2aadea"/></svg>'
  );
}

const historicalNeighbor = {
  id: "historical-fidelity-neighbor",
  kind: "shape",
  label: "历史整板中的旁支",
  outline: "rect",
  fill: "#e8821f",
  x: 425,
  y: 128,
  width: 210,
  height: 130,
};

async function openHistoricalExport(page, format, scope) {
  const preview = page.getByLabel("历史版本预览", { exact: true });
  const trigger = preview.getByRole("button", { name: "导出历史版本", exact: true });
  await trigger.click();
  const menu = page.getByRole("dialog", { name: "导出历史版本", exact: true });
  await menu.getByRole("combobox", { name: "导出范围", exact: true }).selectOption(scope);
  const label = format === "html" ? "导出整板 HTML" : "导出 " + format.toUpperCase();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    menu.getByRole("button", { name: label, exact: true }).click(),
  ]);
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  return inspectBoardExport(page, download, format, historyColors);
}

async function selectPlate(page, studio, surface = page) {
  const canvas = await readCanvas(surface, studio);
  const object = canvas.objects.find(({ id }) => id === oldPlate.id);
  expect(object).toBeDefined();
  const hit = object.titleBox || object.box;
  await page.mouse.click(hit.x + Math.min(hit.width / 2, 24), hit.y + Math.min(hit.height / 2, 9));
}

test("[TOPBAR-FID-04] 历史下载按旧版内容保留图解像素并裁到实际选区", async ({
  page,
  studio,
}, testInfo) => {
  const board = await openMixedBoard(page, studio, [oldPlate, historicalNeighbor]);
  const baseline = await studio.readBoard(board);
  await selectPlate(page, studio);
  await page.getByRole("button", { name: "编辑 SVG 源码", exact: true }).click();
  const source = page.getByRole("dialog", { name: "SVG 源码", exact: true });
  await source
    .getByRole("textbox", { name: "SVG 源码", exact: true })
    .fill(versionPlate("#298160"));
  await source.getByRole("button", { name: "保存", exact: true }).click();
  await expect(source).toBeHidden();
  await expect
    .poll(async () => (await studio.readBoard(board)).revision)
    .toBeGreaterThan(baseline.revision);
  const saved = await studio.readBoard(board);
  await page.getByRole("button", { name: "版本历史", exact: true }).click();
  await page.getByRole("button", { name: "展开版本 " + baseline.revision, exact: true }).click();
  await page.getByRole("button", { name: "预览版本", exact: true }).click();
  const exit = page.getByRole("button", { name: "退出预览", exact: true });
  await expect(exit).toBeVisible();

  const wholePng = await openHistoricalExport(page, "png", "whole");
  const preview = page.getByLabel("历史版本预览", { exact: true });
  await selectPlate(page, studio, preview);
  const selectionPng = await openHistoricalExport(page, "png", "selection");
  const selectionSvg = await openHistoricalExport(page, "svg", "selection");
  const selectionJson = await openHistoricalExport(page, "json", "selection");
  const historicalHtml = await openHistoricalExport(page, "html", "selection");
  await observe(testInfo, "history-export-pixels", {
    whole: wholePng.counts,
    selectedPng: selectionPng.counts,
    selectedSvg: selectionSvg.counts,
    currentRevision: saved.revision,
    exportedRevision: selectionJson.board.revision,
  });

  for (const result of [wholePng, selectionPng, selectionSvg]) {
    expect(result.counts.oldPlate).toBeGreaterThan(2000);
    expect(result.counts.currentPlate).toBe(0);
    expect(result.counts.inlineAsset).toBeGreaterThan(1000);
  }

  expect(wholePng.counts.neighbor).toBeGreaterThan(2000);
  expect(selectionPng.counts.neighbor).toBe(0);
  expect(selectionSvg.counts.neighbor).toBe(0);
  expect(selectionPng.width).toBeLessThan(wholePng.width);
  expect(selectionJson.board.revision).toBe(String(baseline.revision));
  expect(selectionJson.objects.map(({ objectId }) => objectId)).toEqual([oldPlate.id]);
  expect(historicalHtml.embedded).toBe(0);
  expect(historicalHtml.pictures).toBeGreaterThanOrEqual(1);
  expect(historicalHtml.text).toContain(historicalNeighbor.label);

  await screenshot(page, testInfo, "historical-export-preview");
  await exit.click();
  expect((await studio.readBoard(board)).revision).toBe(saved.revision);
});
