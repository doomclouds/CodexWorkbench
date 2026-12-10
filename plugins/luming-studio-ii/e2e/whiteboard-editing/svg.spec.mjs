import {
  expect,
  holdObjectPayloads,
  inspectCanvasObjectPaint,
  inspectSvgRightEdge,
  missingSvgPreviews,
  observe,
  observeSvgPayloadReads,
  readCanvas,
  readSvgBodies,
  readSvgSourceDialog,
  rejectDetachedSvgDecode,
  screenshot,
  test,
} from "../support/studio.mjs";

const label = "SVG 图解";
const colors = { original: [197, 41, 64], updated: [40, 122, 200] };
const first =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#c52940"/></svg>';
const second = first.replace("#c52940", "#287ac8");
const diagrams = ["页面内容线框", "指令内容线框"].map((name, index) => ({
  id: "outline-" + index,
  label: name,
  x: 60 + index * 748,
  y: 150,
  width: 708,
  height: 430,
  source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 425">
    <rect width="700" height="425" fill="#f5f5f5"/>
    <path d="M32 41h46" stroke="#eb6c36" stroke-width="4"/>
    <text x="32" y="83" fill="#2d3142" font-family="sans-serif" font-size="30" font-weight="bold">${name}</text>
    <g fill="white" stroke="#bfc0c0">
      <rect x="32" y="108" width="636" height="56" rx="8"/>
      <rect x="32" y="184" width="636" height="92" rx="8"/>
      <rect x="32" y="296" width="636" height="66" rx="8"/>
    </g>
    <g fill="#2d3142" font-family="sans-serif" font-size="19">
      <text x="52" y="143">顶部导航</text>
      <text x="52" y="218">主要内容</text>
      <text x="52" y="329">操作区域</text>
    </g>
    <rect x="32" y="379" width="636" height="33" rx="6" fill="#ffdeb0" stroke="#eb6c36"/>
    <text x="52" y="402" fill="#2d3142" font-family="sans-serif" font-size="18">下一层 · 保留最后一行和底部留白</text>
  </svg>`,
}));
const overviewDiagrams = diagrams.map((item, index) => ({ ...item, x: index * 6600 }));

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function dialog(page, name) {
  return page.getByRole("dialog", { name, exact: true });
}

function sourceField(scope) {
  return scope.getByRole("textbox", { name: "SVG 源码", exact: true });
}

async function objectByLabel(studio, board, title) {
  const saved = await studio.readBoard(board);
  return saved.objects.find((object) => object.label === title);
}

async function selectObject(page, studio, id) {
  await expect
    .poll(async () => (await readCanvas(page, studio)).objects.some((object) => object.id === id))
    .toBe(true);
  const { objects } = await readCanvas(page, studio);
  const object = objects.find((entry) => entry.id === id);
  const hit = object.titleBox ?? object.box;
  await page.mouse.click(hit.x + Math.min(hit.width / 2, 24), hit.y + Math.min(hit.height / 2, 9));
  await expect(page.getByRole("toolbar", { name: "选区格式", exact: true })).toBeVisible();
}

async function visibleSvg(page, studio, id, name, color) {
  await expect(page.getByRole("img", { name, exact: true })).toBeVisible();
  await expect
    .poll(async () => (await inspectCanvasObjectPaint(page, studio, id, colors)).counts[color])
    .toBeGreaterThan(100);
}

async function svgReadiness(page) {
  return (await readSvgBodies(page)).map(({ ready }) => ready);
}

test("[EDIT-SVG-01] 白板新建并编辑 SVG 源码，重开仍渲染而且保留位置", async ({
  page,
  studio,
}, testInfo) => {
  const [board] = await studio.seedBoards([{ title: "SVG 源码画板" }]);
  await page.goto(board.url);
  const opened = dialog(page, "SVG 源码");

  await test.step("从白板工具栏保存实际 SVG 源码", async () => {
    await button(page, "形状").click();
    await button(page, "新建 SVG 图解").click();
    await expect(sourceField(opened)).toBeVisible();
    await screenshot(page, testInfo, "svg-source-dialog");
    await expect(opened.getByRole("textbox")).toHaveCount(1);
    await expect(sourceField(opened)).toHaveValue("");
    await expect(sourceField(opened)).toBeFocused();
    await expect(button(opened, "保存")).toBeDisabled();
    expect(await readSvgSourceDialog(opened)).toEqual({
      visibleTitleCount: 1,
      placeholder: "",
    });
    await sourceField(opened).fill(first);
    await screenshot(page, testInfo, "svg-source-before-create");
    await button(opened, "保存").click();
    await expect(opened).toBeHidden();
    await expect
      .poll(() => objectByLabel(studio, board, label))
      .toMatchObject({ kind: "svg", source: first });
  });
  const saved = await objectByLabel(studio, board, label);
  await visibleSvg(page, studio, saved.id, label, "original");

  await test.step("修改已保存对象的源码并核对重开", async () => {
    await selectObject(page, studio, saved.id);
    await button(page, "编辑 SVG 源码").click();
    await expect(sourceField(opened)).toHaveValue(first);
    await sourceField(opened).fill(second);
    await button(opened, "保存").click();
    await expect(opened).toBeHidden();
    await expect
      .poll(() => objectByLabel(studio, board, label))
      .toMatchObject({
        id: saved.id,
        kind: "svg",
        x: saved.x,
        y: saved.y,
        width: saved.width,
        height: saved.height,
        source: second,
      });
    await page.reload();
    await visibleSvg(page, studio, saved.id, label, "updated");
    await screenshot(page, testInfo, "svg-source-edited-and-reopened");
    await button(page, "缩放菜单").click();
    await page.getByRole("menuitem", { name: "25%", exact: true }).click();
    await visibleSvg(page, studio, saved.id, label, "updated");
    await screenshot(page, testInfo, "svg-source-at-25-percent");
  });
});

for (const { id, theme } of [
  { id: "04", theme: "dark" },
  { id: "05", theme: "light" },
]) {
  test(`[EDIT-SVG-${id}] 多张 SVG 等待正文时显示可读的浅色纸面 ${theme}`, async ({
    page,
    studio,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    const board = await studio.seedSvgBoard("SVG 纸面加载检查", diagrams);
    await missingSvgPreviews(page, studio);
    const payloads = await holdObjectPayloads(page, studio);
    await page.goto(board.url);
    try {
      await test.step("扣留正文请求并核对两张卡片的占位", async () => {
        await payloads.requested;
        await expect(page.getByText("正在读取 SVG 源码。", { exact: true })).toHaveCount(2);
        await screenshot(page, testInfo, "svg-paper-waiting-" + theme);
        const waiting = await readSvgBodies(page);
        await observe(testInfo, "svg-paper-waiting-" + theme, waiting);
        expect(
          waiting.map(({ backgroundColor, statusColor }) => [backgroundColor, statusColor]),
        ).toEqual(Array(2).fill(["rgb(255, 253, 249)", "rgb(44, 38, 34)"]));
      });
      await test.step("放行请求并确认图解接替占位", async () => {
        payloads.release();
        await expect(page.getByText("正在读取 SVG 源码。", { exact: true })).toHaveCount(0);
        await expect.poll(() => svgReadiness(page)).toEqual([true, true]);
        await screenshot(page, testInfo, "svg-paper-ready-" + theme);
      });
    } finally {
      payloads.release();
    }
  });
}

test("[EDIT-SVG-06] 正常倍率和低于 25% 时保留 SVG 图解底部", async ({ page, studio }, testInfo) => {
  const board = await studio.seedSvgBoard("SVG 图解适配检查", diagrams);
  await page.goto(board.url);
  const zoom = button(page, "缩放菜单");
  await expect.poll(() => svgReadiness(page)).toEqual([true, true]);

  async function capture(mode) {
    const bodies = await readSvgBodies(page);
    const paint = await Promise.all(
      diagrams.map(({ id }) =>
        inspectCanvasObjectPaint(page, studio, id, { bottom: [255, 222, 176] }),
      ),
    );
    await screenshot(page, testInfo, "svg-fit-" + mode);
    await observe(testInfo, "svg-fit-" + mode, { bodies, paint });
    return { bodies, paint };
  }

  const normal = await test.step("正常倍率记录正文与末行像素", async () => {
    await expect.poll(async () => (await readCanvas(page, studio)).zoom).toBeGreaterThan(0.7);
    return capture("normal");
  });
  const overview = await test.step("连续缩小到低于 25% 检查同一末行", async () => {
    await zoom.click();
    await page.getByRole("menuitem", { name: "25%", exact: true }).click();
    const { bounds } = await readCanvas(page, studio);
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.keyboard.down("Control");
    try {
      await page.mouse.wheel(0, 260);
    } finally {
      await page.keyboard.up("Control");
    }
    await expect.poll(async () => (await readCanvas(page, studio)).zoom).toBeLessThan(0.24);
    return capture("overview");
  });

  for (const { bodies, paint } of [normal, overview]) {
    expect(bodies.map(({ fits }) => fits)).toEqual([true, true]);
    for (const { counts } of paint) {
      expect(counts.bottom).toBeGreaterThan(100);
    }
  }
});

async function previewFormats(page) {
  return (await readSvgBodies(page)).map(({ format, ready }) => (ready ? format : null));
}

async function waitForOverviewPreviews(studio, board) {
  const ids = overviewDiagrams.map(({ id }) => id);
  await expect
    .poll(() => studio.readPreparedSvgPreviews(board, ids, 256), { timeout: 15000 })
    .toBe(overviewDiagrams.length);
}

test("[EDIT-SVG-07] 概览显示已生成的预览，选中后读取真实 SVG 源码", async ({
  page,
  studio,
}, testInfo) => {
  const [figure] = overviewDiagrams;
  const board = await studio.seedSvgBoard("SVG 预览概览", overviewDiagrams);
  await waitForOverviewPreviews(studio, board);
  const reads = observeSvgPayloadReads(page, studio);

  await page.goto(board.url);
  await expect.poll(() => previewFormats(page)).toEqual(["preview", "preview"]);
  expect(reads()).toEqual([]);
  await screenshot(page, testInfo, "svg-overview-preview");

  await selectObject(page, studio, figure.id);
  await expect.poll(reads).toContain(figure.id);
  await button(page, "编辑 SVG 源码").click();
  const opened = dialog(page, "SVG 源码");
  await expect(sourceField(opened)).toHaveValue(figure.source);
  expect(new Set(reads())).toEqual(new Set([figure.id]));
  await screenshot(page, testInfo, "svg-original-source-from-preview");
});

test("[EDIT-SVG-08] 25% 缩放时未选中的图解使用原 SVG 显示小字和细线", async ({
  page,
  studio,
}, testInfo) => {
  const [figure] = diagrams;
  const board = await studio.seedSvgBoard("SVG 低倍率清晰度", [figure]);
  await expect
    .poll(() => studio.readPreparedSvgPreviews(board, [figure.id], 256), { timeout: 15000 })
    .toBe(1);

  await page.goto(board.url);
  const zoom = button(page, "缩放菜单");
  await zoom.click();
  await page.getByRole("menuitem", { name: "25%", exact: true }).click();
  await expect(zoom).toHaveText("25%");
  await expect.poll(() => previewFormats(page)).toEqual(["svg"]);
  await screenshot(page, testInfo, "svg-source-clear-at-25-percent");
});

test("[EDIT-SVG-09] 连续放大后恢复原 SVG，缩回概览时重新显示缓存", async ({
  page,
  studio,
}, testInfo) => {
  const [figure] = overviewDiagrams;
  const board = await studio.seedSvgBoard("SVG 连续缩放", overviewDiagrams);
  await waitForOverviewPreviews(studio, board);
  await page.goto(board.url);
  await expect.poll(() => previewFormats(page)).toEqual(["preview", "preview"]);
  const image = page.getByRole("img", { name: figure.label, exact: true });
  const bounds = await image.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.keyboard.down("Control");
  try {
    for (let step = 0; step < 7; step += 1) {
      await page.mouse.wheel(0, -90);
    }
  } finally {
    await page.keyboard.up("Control");
  }
  await expect.poll(async () => (await readCanvas(page, studio)).zoom).toBeGreaterThan(0.24);
  await expect(image).toHaveAttribute("src", /^data:image\/svg\+xml/u);
  await screenshot(page, testInfo, "svg-wheel-zoom-restored-source");

  await button(page, "缩放菜单").click();
  await page.getByRole("menuitem", { name: "适应白板", exact: true }).click();
  await expect.poll(() => previewFormats(page)).toEqual(["preview", "preview"]);
});

test("[EDIT-SVG-10] 离屏预解码失败后，全屏仍可从缓存切到原 SVG", async ({
  page,
  studio,
}, testInfo) => {
  const [figure] = overviewDiagrams;
  const board = await studio.seedSvgBoard("SVG 全屏加载", overviewDiagrams);
  await waitForOverviewPreviews(studio, board);
  await rejectDetachedSvgDecode(page);
  await page.goto(board.url);
  await expect.poll(() => previewFormats(page)).toEqual(["preview", "preview"]);

  await selectObject(page, studio, figure.id);
  await button(page, "全屏观看选区").click();
  const ratio = page.getByRole("textbox", { name: "全屏缩放比例", exact: true });
  await ratio.fill("180");
  await ratio.press("Enter");
  await expect(ratio).toHaveValue("180");
  const image = page.getByRole("img", { name: figure.label, exact: true });
  await expect(image).toHaveAttribute("src", /^data:image\/svg\+xml/u);
  await expect(image).toHaveJSProperty("complete", true);
  await screenshot(page, testInfo, "svg-fullscreen-after-detached-decode-failure");
});

test("[EDIT-SVG-11] 全屏观看远隔的多张图解时显示原 SVG", async ({ page, studio }, testInfo) => {
  const board = await studio.seedSvgBoard("SVG 多选全屏", overviewDiagrams);
  await waitForOverviewPreviews(studio, board);
  await page.goto(board.url);
  await expect.poll(() => previewFormats(page)).toEqual(["preview", "preview"]);

  await page.getByRole("region", { name: board.title, exact: true }).press("ControlOrMeta+a");
  await button(page, "全屏观看选区").click();
  const ratio = page.getByRole("textbox", { name: "全屏缩放比例", exact: true });
  await expect(ratio).toHaveValue(/^1[5-9](?:\.\d+)?$/u);
  await expect.poll(() => previewFormats(page)).toEqual(["svg", "svg"]);
  await screenshot(page, testInfo, "svg-multiple-originals-in-fullscreen");
});

test("[EDIT-SVG-12] 暗色白板以 49% 重开时 SVG 纸面边缘没有滚动条", async ({
  page,
  studio,
}, testInfo) => {
  const figures = [
    ...diagrams,
    ...diagrams.map((item) => ({
      ...item,
      id: item.id + "-below",
      label: item.label + " · 下排",
      y: item.y + 475,
    })),
  ];
  const board = await studio.seedSvgBoard("SVG 重开边缘检查", figures);
  await page.goto(board.url);

  async function readAt49Percent(checkpoint) {
    const zoom = button(page, "缩放菜单");
    await zoom.click();
    await page.getByRole("menuitem", { name: "50%", exact: true }).click();
    const { bounds } = await readCanvas(page, studio);
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.keyboard.down("Control");
    try {
      await page.mouse.wheel(0, 13);
    } finally {
      await page.keyboard.up("Control");
    }
    await expect(zoom).toHaveText("49%");
    await expect.poll(() => svgReadiness(page)).toEqual([true, true, true, true]);
    const bodies = await readSvgBodies(page);
    const paint = await Promise.all(
      figures.map(({ id }) =>
        inspectCanvasObjectPaint(page, studio, id, {
          paper: [245, 245, 245],
        }),
      ),
    );
    const rightEdges = await Promise.all(
      figures.map(({ id }) => inspectSvgRightEdge(page, id, [109, 104, 99])),
    );
    await screenshot(page, testInfo, checkpoint);
    await observe(testInfo, checkpoint, { bodies, paint, rightEdges });
    return { bodies, paint, rightEdges };
  }

  const before = await readAt49Percent("svg-edges-before-reopen");
  await page.reload();
  const after = await readAt49Percent("svg-edges-after-reopen");
  for (const { bodies, paint, rightEdges } of [before, after]) {
    expect(bodies.map(({ fits, viewportOverflow }) => ({ fits, viewportOverflow }))).toEqual(
      Array(4).fill({ fits: true, viewportOverflow: "clip" }),
    );

    for (const { counts } of paint) {
      expect(counts.paper).toBeGreaterThan(1200);
    }
    for (const { counts } of rightEdges) {
      expect(counts.seam).toBeLessThan(100);
    }
  }
});
