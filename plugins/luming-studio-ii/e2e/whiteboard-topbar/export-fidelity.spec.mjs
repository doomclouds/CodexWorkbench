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
  html: [209, 44, 100],
  diagram: [181, 68, 151],
  chart: [30, 114, 226],
  image: [33, 122, 119],
  video: [0, 0, 253],
};
const embed = (label, fill) =>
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
  { kind: "html", label: "网页图解", html: embed("可读的 HTML 布局", "#d12c64") },
  { kind: "diagram", label: "原生图解", html: embed("可读的图解布局", "#b54497") },
  { kind: "chart", label: "数据图表", html: embed("可读的图表布局", "#1e72e2") },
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
const legacyRasterKinds = new Set(["html", "diagram", "chart", "image", "video"]);
const legacyVectorObjects = objects.filter(({ kind }) => !legacyRasterKinds.has(kind));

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
  const sample = studio.edition === "initial" ? legacyVectorObjects : objects;
  const board = await openMixedBoard(page, studio, sample);
  const panel = await openPanel(page);
  const png = await exported(page, studio, panel, /^PNG 图片/u, "png");
  const svg = await exported(page, studio, panel, /^SVG 图片/u, "svg");
  expect(png.width).toBeGreaterThan(450);
  expect(svg.width).toBeGreaterThan(450);
  if (studio.edition === "ii") {
    expectRealImages(png);
    expectRealImages(svg);
    for (const content of ["首个表格数据", "实际待办内容", "实际文档标题", "example.test/plan"]) {
      expect(svg.markup).toContain(content);
    }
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

test("[TOPBAR-FID-02] 打开实际导出的整板网页，并核对静态图解和选区范围", async ({
  page,
  studio,
}, testInfo) => {
  await openMixedBoard(page, studio);
  const panel = await openPanel(page);
  const html = await exported(page, studio, panel, /^整板网页/u, "html");
  expect(html.text).toContain("实际文档正文");
  expect(html.text).toContain("实际待办内容");
  expect(html.pictures).toBeGreaterThan(0);
  expect(html.videos).toBe(1);
  if (studio.edition === "ii") {
    expect(html.rows).toBe(2);
    expect(html.embedded).toBe(0);
    expect(html.pictures).toBeGreaterThanOrEqual(4);
  }

  await screenshot(page, testInfo, "html-export-finished");
  if (studio.edition === "ii") {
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
  }

  await observe(testInfo, "offline-rendered-shapes", {
    tableRows: html.rows,
    videoPlayers: html.videos,
    imageNodes: html.pictures,
    embeddedRegions: html.embedded,
  });
});

const staticCssColors = {
  rootPaper: [29, 61, 94],
  legendMarker: [235, 68, 132],
  svgHtmlNode: [16, 168, 109],
  ordinarySvg: [244, 160, 37],
};
const staticCssEmbed = {
  id: "static-css-fidelity",
  kind: "html",
  label: "静态图解导出边界",
  x: 100,
  y: 110,
  width: 440,
  height: 340,
  html: `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
html { background: #1d3d5e; color: white; }
body { margin: 0; }
.legend { margin: 12px; }
.legend::before { content: ""; display: inline-block; width: 56px; height: 27px; background: #eb4484; margin-right: 8px; }
svg { display: block; margin: 12px; }
</style></head><body><main>
<p class="legend">分层图例</p>
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="86">
  <rect x="10" y="10" width="55" height="55" fill="#f4a025" />
  <foreignObject x="82" y="9" width="105" height="52">
    <div xmlns="http://www.w3.org/1999/xhtml" style="height:52px;background:#10a86d">HTML 节点</div>
  </foreignObject>
</svg>
</main></body></html>`,
};

test("[TOPBAR-FID-03] 历史复杂 HTML 的导出不执行浏览器布局或脚本", async ({
  page,
  studio,
}, testInfo) => {
  await openMixedBoard(page, studio, [staticCssEmbed]);
  const panel = await openPanel(page);
  const offline = await exported(page, studio, panel, /^整板网页/u, "html");
  if (studio.edition === "ii") {
    expect(offline.embedded).toBe(0);
    expect(offline.text).toContain(staticCssEmbed.label);
    const png = await exported(page, studio, panel, /^PNG 图片/u, "png", staticCssColors);
    const svg = await exported(page, studio, panel, /^SVG 图片/u, "svg", staticCssColors);
    await observe(testInfo, "static-embed-exported-pixels", { png: png.counts, svg: svg.counts });
    for (const { counts } of [png, svg]) {
      expect(Object.values(counts)).toEqual([0, 0, 0, 0]);
    }
    expect(svg.markup).toContain(staticCssEmbed.label);
    expect(svg.markup).not.toContain("foreignObject");
  } else {
    expect(offline.rendered).toEqual(expect.arrayContaining([expect.stringContaining("分层图例")]));
    expect(offline.rendered).toEqual(
      expect.arrayContaining([expect.stringContaining("HTML 节点")]),
    );
  }

  await page.keyboard.press("Escape");
  await screenshot(page, testInfo, "static-embed-source-appearance");
});

const historyColors = {
  oldPlate: [211, 49, 111],
  currentPlate: [41, 129, 96],
  inlineAsset: [42, 173, 234],
  neighbor: [232, 130, 31],
};
const historyBadge =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="82" height="42"><rect width="82" height="42" fill="#2aadea" /></svg>',
  );
const oldPlate = {
  id: "historical-fidelity-plate",
  kind: "html",
  label: "版本图解",
  x: 90,
  y: 120,
  width: 260,
  height: 160,
  html: `<style>body{margin:0}.paper{box-sizing:border-box;width:100%;height:160px;background:#d3316f;padding:12px}</style>
<main class="paper"><h2>旧版源图解</h2><img alt="合法内联素材" src="${historyBadge}" /></main>`,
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

async function updatePlate(page, modern) {
  if (modern) {
    await page.getByRole("button", { name: "查看原始 HTML", exact: true }).click();
    const original = page.getByRole("dialog", { name: "原始 HTML", exact: true });
    await original.getByRole("button", { name: "转为 SVG", exact: true }).click();
    const source = page.getByRole("dialog", { name: "SVG 源码", exact: true });
    await source
      .getByRole("textbox", { name: "SVG 源码", exact: true })
      .fill(versionPlate("#298160"));
    await source.getByRole("button", { name: "保存 SVG", exact: true }).click();
    await expect(source).toBeHidden();
    return;
  }

  await page.getByRole("button", { name: "编辑 HTML 源码", exact: true }).click();
  const source = page.getByRole("dialog", { name: "编辑 HTML 源码", exact: true });
  const current = oldPlate.html.replace("#d3316f", "#298160").replace("旧版源图解", "新版源图解");
  await source.getByRole("textbox", { name: "HTML 源码", exact: true }).fill(current);
  await source.getByRole("button", { name: "保存源码", exact: true }).click();
  await expect(source).toBeHidden();
}

test("[TOPBAR-FID-04] 历史下载按旧版内容保留图解像素并裁到实际选区", async ({
  page,
  studio,
}, testInfo) => {
  const modern = studio.edition === "ii";
  const original = modern ? { ...oldPlate, html: versionPlate("#d3316f") } : oldPlate;
  const board = await openMixedBoard(page, studio, [original, historicalNeighbor]);
  const baseline = await studio.readBoard(board);
  await selectPlate(page, studio);
  await updatePlate(page, modern);
  await expect
    .poll(async () => (await studio.readBoard(board)).revision)
    .toBeGreaterThan(baseline.revision);
  const saved = await studio.readBoard(board);
  await page.getByRole("button", { name: "版本历史", exact: true }).click();
  await page.getByRole("button", { name: "展开版本 " + baseline.revision, exact: true }).click();
  await page.getByRole("button", { name: "预览版本", exact: true }).click();
  const exit = page.getByRole("button", { name: "退出预览", exact: true });
  await expect(exit).toBeVisible();

  if (modern) {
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
  }

  await screenshot(page, testInfo, "historical-export-preview");
  await exit.click();
  expect((await studio.readBoard(board)).revision).toBe(saved.revision);
});
