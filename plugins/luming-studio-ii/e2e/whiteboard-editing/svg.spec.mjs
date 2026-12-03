import {
  countCanvasEmbeds,
  expect,
  holdObjectPayloads,
  htmlPageFrame,
  inspectEmbedPaint,
  observe,
  readCanvas,
  readSvgBodies,
  readSvgSourceDialog,
  screenshot,
  test,
} from "../support/studio.mjs";

const label = "SVG 图解";
const legacyId = "archived-html";
const legacyLabel = "早期发布图解";
const colors = { original: [197, 41, 64], updated: [40, 122, 200] };
const first =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#c52940"/></svg>';
const second = first.replace("#c52940", "#287ac8");
const legacySource = `<main>
  <h1>独立发布页面</h1><button id="increment">运行按钮</button><p id="status">等待运行</p>
  <script>document.getElementById('increment').addEventListener('click', () => {
    document.getElementById('status').textContent = '脚本已执行';
  });</script>
</main>`;
const legacyBoard = {
  title: "历史 HTML 白板",
  objects: [
    {
      id: legacyId,
      kind: "html",
      label: legacyLabel,
      html: legacySource,
      x: 130,
      y: 110,
      width: 640,
      height: 360,
    },
  ],
};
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
    .poll(async () => (await inspectEmbedPaint(page, studio, id, colors)).counts[color])
    .toBeGreaterThan(100);
  await expect.poll(() => countCanvasEmbeds(page)).toBe(0);
}

async function svgReadiness(page) {
  return (await readSvgBodies(page)).map(({ ready }) => ready);
}

async function originalSource(page, studio, board) {
  await page.goto(board.url);
  await expect(page.getByText("旧 HTML 图解", { exact: true })).toBeVisible();
  await expect.poll(() => countCanvasEmbeds(page)).toBe(0);
  await selectObject(page, studio, legacyId);
  await button(page, "查看原始 HTML").click();
  const opened = dialog(page, "原始 HTML");
  await expect(opened.getByLabel("原始 HTML 源码", { exact: true })).toHaveText(legacySource);
  await expect.poll(() => countCanvasEmbeds(page)).toBe(0);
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

test("[EDIT-SVG-02] 旧 HTML 打开后保持静态，可查看原文并原位转换成 SVG", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard(legacyBoard);
  await test.step("从真实历史归档打开并读取静态旧图解的原文", async () => {
    await originalSource(page, studio, board);
    await expect
      .poll(() => objectByLabel(studio, board, legacyLabel))
      .toMatchObject({ kind: "html", html: legacySource });
    await screenshot(page, testInfo, "archived-html-source-readonly");
  });
  const original = await objectByLabel(studio, board, legacyLabel);

  await test.step("选择转换并读回原对象的坐标和新源码", async () => {
    await button(dialog(page, "原始 HTML"), "转为 SVG").click();
    const opened = dialog(page, "SVG 源码");
    await sourceField(opened).fill(second);
    await button(opened, "保存").click();
    await expect(opened).toBeHidden();
    await page.reload();
    await visibleSvg(page, studio, legacyId, legacyLabel, "updated");
    await expect
      .poll(() => objectByLabel(studio, board, legacyLabel))
      .toMatchObject({
        id: original.id,
        x: original.x,
        y: original.y,
        width: original.width,
        height: original.height,
        kind: "svg",
        source: second,
      });
    await expect
      .poll(() => studio.readConvertedEmbedSource(board, legacyId))
      .toMatchObject({
        objectId: legacyId,
        embed: { html: legacySource },
      });
    await screenshot(page, testInfo, "archived-html-converted-to-svg");
  });
});

test("[EDIT-SVG-03] 旧 HTML 可另存为独立页面，旧白板仍保持静态", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard(legacyBoard);
  await originalSource(page, studio, board);

  await test.step("从原文对话框将 HTML 另存为独立作品并验证运行", async () => {
    await button(dialog(page, "原始 HTML"), "另存为 HTML 页面").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBeTruthy();
    const frame = htmlPageFrame(page);
    await expect(frame.getByRole("heading", { name: "独立发布页面", exact: true })).toBeVisible();
    await button(frame, "运行按钮").click();
    await expect(frame.getByText("脚本已执行", { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "legacy-html-runs-as-page");
  });

  await test.step("重新打开原白板并核对旧对象未执行", async () => {
    await page.goto(board.url);
    await expect(page.getByText("旧 HTML 图解", { exact: true })).toBeVisible();
    await expect.poll(() => countCanvasEmbeds(page)).toBe(0);
    await expect
      .poll(() => objectByLabel(studio, board, legacyLabel))
      .toMatchObject({ id: legacyId, kind: "html", html: legacySource });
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
        ).toEqual(Array(2).fill(["rgb(245, 245, 245)", "rgb(45, 49, 66)"]));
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
      diagrams.map(({ id }) => inspectEmbedPaint(page, studio, id, { bottom: [255, 222, 176] })),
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
