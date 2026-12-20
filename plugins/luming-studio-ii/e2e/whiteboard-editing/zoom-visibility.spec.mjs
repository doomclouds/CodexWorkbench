import {
  holdNextCanvasMove,
  expect,
  observe,
  readCanvas,
  readZoomDetails,
  screenshot,
  test,
} from "../support/studio.mjs";

const shape = {
  id: "zoom-shape",
  kind: "shape",
  label: "缩放卡片",
  x: 135,
  y: 164,
  width: 152,
  height: 80,
};
const peer = { ...shape, id: "zoom-peer", label: "连接目标", x: 446, fontSize: 36 };
const section = {
  id: "zoom-section",
  kind: "section",
  label: "发布准备分区",
  x: 84,
  y: 108,
  width: 560,
  height: 258,
  transparent: true,
};
const connection = {
  id: "zoom-line",
  kind: "connector",
  label: "",
  x: 287,
  y: 204,
  width: 159,
  height: 1,
  start: { objectId: shape.id, port: "right" },
  end: { objectId: peer.id, port: "left" },
};
const document = {
  id: "zoom-document",
  kind: "document",
  label: "发布方案",
  x: 74,
  y: 430,
  width: 270,
  height: 180,
  document: {
    schemaVersion: 1,
    blocks: [{ id: "zoom-p1", type: "paragraph", content: "发布文档正文" }],
  },
};
const todo = {
  id: "zoom-todo",
  kind: "todo",
  label: "验收待办",
  x: 407,
  y: 430,
  width: 235,
  height: 180,
  items: [{ id: "zoom-todo-1", text: "核对缩放", checked: true }],
};
const svg = {
  id: "zoom-svg",
  kind: "svg",
  label: "发布进展图解",
  x: 708,
  y: 430,
  width: 242,
  height: 180,
  source:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 190"><rect width="320" height="190" fill="#23304d"/></svg>',
};
const image = {
  id: "zoom-image",
  kind: "image",
  label: "历史图像",
  x: 721,
  y: 136,
  width: 208,
  height: 146,
  mediaFixture: "pixel-image",
  naturalSize: { width: 2, height: 3 },
};
const video = {
  ...image,
  id: "zoom-video",
  kind: "video",
  label: "发布视频",
  y: 290,
  height: 110,
  mediaFixture: "blue-frame",
};
const mixed = [section, shape, peer, connection, document, todo, svg, image, video];
const profiles = [
  { name: "desktop-dark", viewport: { width: 1366, height: 820 }, colorScheme: "dark" },
  { name: "narrow-light", viewport: { width: 390, height: 620 }, colorScheme: "light" },
];

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

function center(box) {
  expect(box).toBeTruthy();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function item(objects, id) {
  return objects.find((object) => object.id === id);
}

function viewportContains(outer, inner) {
  return (
    inner.x >= outer.x - 1 &&
    inner.y >= outer.y - 1 &&
    inner.x + inner.width <= outer.x + outer.width + 1 &&
    inner.y + inner.height <= outer.y + outer.height + 1
  );
}

function zoomButton(page) {
  return button(page, "缩放菜单");
}

function zoomMenu(page) {
  return page.getByRole("menu", { name: "缩放与视图", exact: true });
}

async function zoomAction(page, name) {
  await zoomButton(page).click();
  const menu = zoomMenu(page);
  await menu.getByRole("menuitem", { name, exact: true }).click();
  await expect(menu).toHaveCount(0);
}

async function zoomByWheel(page, studio, delta, count = 1) {
  const before = await readCanvas(page, studio);
  const anchor = center(before.bounds);
  await page.mouse.move(anchor.x, anchor.y);
  await page.keyboard.down("Control");
  try {
    for (let index = 0; index < count; index++) {
      await page.mouse.wheel(0, delta);
    }
  } finally {
    await page.keyboard.up("Control");
  }

  return { before, anchor };
}

async function setPercent(page, studio, percent) {
  const preset =
    new Map([
      [5, 25],
      [10, 25],
      [13, 25],
      [35, 25],
      [18, 25],
      [59, 50],
      [60, 50],
    ]).get(percent) ?? percent;
  await zoomAction(page, `${preset}%`);
  await expect(zoomButton(page)).toHaveText(`${preset}%`);
  let wheel;
  if (percent === 5) {
    wheel = await zoomByWheel(page, studio, 120, 13);
  }
  if (percent === 10) {
    wheel = await zoomByWheel(page, studio, 120, 5);
  }
  if (percent === 13) {
    await zoomByWheel(page, studio, 120, 3);
    await expect(zoomButton(page)).toHaveText("15%");
    wheel = await zoomByWheel(page, studio, 76);
  }
  if (percent === 35) {
    wheel = await zoomByWheel(page, studio, -112, 2);
  }
  if (percent === 18) {
    wheel = await zoomByWheel(page, studio, 110, 2);
  }
  if (percent === 59) {
    wheel = await zoomByWheel(page, studio, -110);
  }
  if (percent === 60) {
    wheel = await zoomByWheel(page, studio, -120);
  }
  await expect(zoomButton(page)).toHaveText(`${percent}%`);
  const actual = await readCanvas(page, studio);
  expect(Math.abs(actual.zoom - percent / 100)).toBeLessThan(0.002);
  if (wheel) {
    for (const axis of ["x", "y"]) {
      const { anchor, before } = wheel;
      const boardCoordinate = (anchor[axis] - before.bounds[axis] - before.pan[axis]) / before.zoom;
      const screenCoordinate =
        actual.bounds[axis] + actual.pan[axis] + boardCoordinate * actual.zoom;
      expect(screenCoordinate).toBeCloseTo(anchor[axis], 0);
    }
  }
}

async function openBoard(page, board) {
  await page.goto(board.url);
  await expect(page.getByRole("textbox", { name: "白板名称" })).toHaveValue(board.title);
  await expect(zoomButton(page)).toBeVisible();
  await zoomAction(page, "适应白板");
}

async function objectBox(page, studio, id) {
  await expect
    .poll(async () => Boolean(item((await readCanvas(page, studio)).objects, id)))
    .toBe(true);

  return item((await readCanvas(page, studio)).objects, id).box;
}

function checkProjectedSize(details, frame, saved) {
  for (const recorded of saved.objects) {
    const rendered = item(details, recorded.id);
    if (!rendered || recorded.kind === "connector") {
      continue;
    }

    expect(rendered.object.width).toBeCloseTo(recorded.width * frame.zoom, 0);
    expect(rendered.object.height).toBeCloseTo(recorded.height * frame.zoom, 0);
  }
}

function visibleCenter(frame, box) {
  const { x, y } = center(box);

  return viewportContains(frame.bounds, { x, y, width: 0, height: 0 });
}

function displaysCaption(details, frame, id, expected) {
  const rendered = item(details, id);

  return (
    !rendered ||
    !visibleCenter(frame, rendered.object) ||
    (rendered.label?.text ?? null) === expected
  );
}

function settledDetails(details, frame, percent, sectionFont) {
  const sectionDetails = item(details, section.id);
  const videoDetails = item(details, video.id)?.video;
  const expectedShape = percent === 5 ? null : shape.label;
  const expectedPeer = percent === 5 ? null : peer.label;
  const sectionCaption = sectionDetails?.section;
  const sectionFits = sectionCaption && sectionCaption.box.width <= sectionDetails.object.width + 1;
  const measuredSection = Math.round(sectionCaption?.screenFont ?? 0);
  const overview = [25, 60].includes(percent);

  return {
    shapeCaption: displaysCaption(details, frame, shape.id, expectedShape),
    largeShapeCaption: displaysCaption(details, frame, peer.id, expectedPeer),
    sectionCaption: !overview || (sectionFits === true && measuredSection === sectionFont),
    smallestSectionHidden: percent !== 5 || !sectionCaption,
    videoControls:
      !videoDetails ||
      ![25, 60, 100].includes(percent) ||
      videoDetails.controls === (percent === 100),
    videoReady: percent !== 100 || videoDetails?.loaded === true,
  };
}

test("[EDIT-ZOOM-01] 5% 到 200% 的标签可读性和富内容呈现随视口变化但不写入白板", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard({ title: "混合内容缩放样板", objects: mixed });
  const saved = await studio.readBoard(board);
  const measurements = [];
  const sectionFont = 14;
  for (const { name, viewport, colorScheme } of profiles) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme });
    await openBoard(page, board);
    for (const percent of [5, 25, 60, 100, 200]) {
      await setPercent(page, studio, percent);
      const frame = await readCanvas(page, studio);
      await expect(zoomButton(page)).toBeVisible();
      await expect(page.getByRole("toolbar", { name: "白板工具", exact: true })).toBeVisible();
      if (percent === 25) {
        await expect
          .poll(async () => {
            const details = await readZoomDetails(page);
            return {
              document: item(details, document.id)?.document?.width > 0,
              todo: item(details, todo.id)?.todo?.width > 0,
              svg: item(details, svg.id)?.renderedImage?.width > 0,
              image: item(details, image.id)?.renderedImage?.width > 0,
              video: item(details, video.id)?.video?.bounds.width > 0,
            };
          })
          .toEqual({ document: true, todo: true, svg: true, image: true, video: true });
      }
      const checks = expect.configure({ soft: true });
      const expected = {
        shapeCaption: true,
        largeShapeCaption: true,
        sectionCaption: true,
        smallestSectionHidden: true,
        videoControls: true,
        videoReady: true,
      };
      await checks
        .poll(
          async () => settledDetails(await readZoomDetails(page), frame, percent, sectionFont),
          {
            timeout: 1600,
          },
        )
        .toEqual(expected);
      const details = await readZoomDetails(page);
      measurements.push({
        profile: name,
        percent,
        zoom: Math.round(frame.zoom * 100),
        ...settledDetails(details, frame, percent, sectionFont),
      });
      await screenshot(page, testInfo, `${name}-${percent}`);
      checkProjectedSize(details, frame, saved);
      if (percent <= 60) {
        const arrow = item(frame.objects, connection.id);
        expect(arrow?.pathPoints).toHaveLength(5);
        expect(arrow.pathPaint.width).toBeGreaterThan(0);
      }
    }
  }
  await observe(testInfo, "zoom-visibility-matrix", measurements);
  expect(await studio.readBoard(board)).toEqual(saved);
});

test("[EDIT-ZOOM-06] 小比例下的流程图保留可读标签和极小节点提示，放大后恢复原字号", async ({
  page,
  studio,
}, testInfo) => {
  const objects = ["登记缺货", "通知采购", "到货后提醒客户"].map((label, index) => ({
    ...shape,
    id: `flow-${index}`,
    label,
    x: index * 330,
    width: 288,
    height: 144,
    fontSize: 30,
    fill: "#EFEFEF",
    stroke: "transparent",
  }));
  const board = await studio.seedBasicBoard({ title: "流程图概览", objects });
  const saved = await studio.readBoard(board);
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.emulateMedia({ colorScheme: "light" });
  await openBoard(page, board);
  const measurements = [];
  for (const percent of [25, 10, 5, 50, 100]) {
    await setPercent(page, studio, percent);
    const frame = await readCanvas(page, studio);
    const details = await readZoomDetails(page);
    checkProjectedSize(details, frame, saved);
    for (const object of objects) {
      const rendered = item(details, object.id);
      expect(viewportContains(frame.bounds, rendered.object)).toBe(true);
      if (percent === 5) {
        expect(rendered.label).toBeNull();
        expect(rendered.hoverTitle).toBe(object.label);
        continue;
      }
      expect(rendered.label?.text).toBe(object.label);
      if (percent === 10) {
        expect(rendered.label.screenFont).toBeGreaterThanOrEqual(8);
      } else {
        expect(rendered.label.screenFont).toBeCloseTo(Math.max(10, 30 * frame.zoom), 1);
      }
    }
    measurements.push({ percent, details });
    await screenshot(page, testInfo, `flow-${percent}`);
  }
  await observe(testInfo, "flow-labels", measurements);
  expect(await studio.readBoard(board)).toEqual(saved);
});

async function checkSelectionToolbar(page, studio) {
  const items = page.getByRole("toolbar", { name: "选区格式", exact: true });
  await expect(items).toBeVisible();
  const horizontalOverflow = (await readCanvas(page, studio)).toolbarHorizontalOverflow;
  expect(horizontalOverflow).not.toBeNull();
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
  for (const action of await items.getByRole("button").all()) {
    await expect(action).toBeInViewport({ ratio: 1 });
    if (await action.isEnabled()) {
      await action.click({ trial: true });
    }
  }
  return { items, horizontalOverflow };
}

test("[EDIT-ZOOM-02] 60% 窄短窗口选中 SVG 时菜单界限与入口可用，低倍率手柄保持可操作大小", async ({
  page,
  studio,
}, testInfo) => {
  const longTitle = "发布进展图解、里程碑与交付风险的长期架构验收记录";
  const objects = [
    { ...svg, label: longTitle, x: 399, y: 246 },
    { ...shape, x: 90, y: 360 },
    { ...peer, x: 730, y: 360 },
    { ...connection, x: 242, y: 400, width: 488 },
  ];
  const board = await studio.seedBasicBoard({ title: "短窗口缩放与选择", objects });
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.emulateMedia({ colorScheme: "light" });
  await openBoard(page, board);
  await setPercent(page, studio, 60);
  const caption = page.getByText(longTitle, { exact: true });
  await expect(caption).toBeInViewport({ ratio: 1 });
  await caption.click();
  const desktop = await checkSelectionToolbar(page, studio);
  await expect(button(desktop.items, "编辑 SVG 源码")).toBeEnabled();
  await screenshot(page, testInfo, "svg-selection-actions-desktop-60");
  await page.reload();
  const viewport = { width: 420, height: 345 };
  await page.setViewportSize(viewport);
  await openBoard(page, board);
  await setPercent(page, studio, 60);
  await caption.click();
  await expect.poll(async () => Boolean((await readCanvas(page, studio)).selection)).toBe(true);
  const beforeFit = await readCanvas(page, studio);
  expect(Math.abs(beforeFit.selection.width - svg.width * beforeFit.zoom)).toBeLessThan(4);
  const { items, horizontalOverflow } = await checkSelectionToolbar(page, studio);
  await expect(button(items, "编辑 SVG 源码")).toBeEnabled();
  const more = button(items, "更多操作");
  await expect(more).toBeVisible();
  await expect(more).toBeInViewport({ ratio: 1 });
  expect(viewportContains(await items.boundingBox(), await more.boundingBox())).toBe(true);
  await more.click();
  const fitItem = page.getByRole("menuitem", { name: /^适应选区/u });
  const menu = page.getByRole("menu").filter({ has: fitItem });
  await expect(menu).toBeVisible();
  const toolbarBox = await items.boundingBox();
  const menuBox = await menu.boundingBox();
  const screen = { x: 0, y: 0, ...viewport };
  const toolbarFits = viewportContains(screen, toolbarBox);
  const menuFits = viewportContains(screen, menuBox);
  await observe(testInfo, "short-window-zoom-actions", {
    toolbarFits,
    menuFits,
    desktopHorizontalOverflow: desktop.horizontalOverflow,
    narrowHorizontalOverflow: horizontalOverflow,
    viewport,
  });
  await screenshot(page, testInfo, "svg-selection-actions-60");
  expect.soft(toolbarFits).toBe(true);
  expect.soft(menuFits).toBe(true);
  await fitItem.scrollIntoViewIfNeeded();
  await expect(fitItem).toBeInViewport({ ratio: 1 });
  await screenshot(page, testInfo, "svg-selection-actions-60-scrolled");
  await fitItem.click();
  await expect(menu).toBeHidden();
  const focus = center(await objectBox(page, studio, svg.id));
  const centerOfCanvas = center(beforeFit.bounds);
  expect(focus.x).toBeCloseTo(centerOfCanvas.x, 0);
  expect(focus.y).toBeCloseTo(centerOfCanvas.y, 0);
  await zoomAction(page, "适应白板");
  const fittedBoard = await readCanvas(page, studio);
  for (const id of [svg.id, shape.id, peer.id]) {
    expect(viewportContains(fittedBoard.bounds, item(fittedBoard.objects, id).box)).toBe(true);
  }
  await setPercent(page, studio, 25);
  const { bounds } = await readCanvas(page, studio);
  await page.mouse.click(bounds.x + 16, bounds.y + 75);
  await expect.poll(async () => (await readCanvas(page, studio)).selection).toBeNull();
  const frame = await readCanvas(page, studio);
  const path = item(frame.objects, connection.id).pathPoints;
  const [start, , midpoint] = path;
  await page.mouse.click((start.x + midpoint.x) / 2, start.y);
  const handleName = "连线终点";
  const handle = button(page, handleName);
  await expect(handle).toBeVisible();
  const handleBox = await handle.boundingBox();
  expect(handleBox.width).toBeGreaterThanOrEqual(6);
  expect(handleBox.height).toBeGreaterThanOrEqual(6);
  await observe(testInfo, "connector-handle-size", {
    handlePointerTarget: handleBox.width >= 6 && handleBox.height >= 6,
  });
  await screenshot(page, testInfo, "connector-handles-25");
});

function architectureCaptionFonts({ section, document, todo }, percent) {
  return {
    percent,
    section: section?.section?.screenFont,
    document: document?.documentTitle?.screenFont ?? null,
    todo: todo?.todoTitle?.screenFont ?? null,
  };
}

function checkArchitectureCaptions({ document, todo }, expected, percent) {
  if (percent >= 18) {
    expect(document?.documentTitle?.screenFont).toBeGreaterThanOrEqual(11.75);
    expect(todo?.todoTitle?.screenFont).toBeGreaterThanOrEqual(11.75);
  } else {
    expect(document?.hoverTitle).toBe(expected.designDoc.label);
    expect(todo?.hoverTitle).toBe(expected.releaseTodo.label);
  }
}

test("[EDIT-ZOOM-04] 架构白板中图解、文档、待办和分区标题在低倍率下可辨认", async ({
  page,
  studio,
}, testInfo) => {
  const enclosing = {
    ...section,
    id: "architecture-frame",
    label: "架构设计全景",
    x: -80,
    y: -600,
    width: 2580,
    height: 2300,
  };
  const nested = {
    ...section,
    id: "architecture-section",
    parentId: enclosing.id,
    label: "业务架构设计、应用服务和模块依赖关系概览",
    x: 0,
    y: 500,
    width: 2480,
    height: 950,
  };
  const diagram = {
    ...svg,
    id: "architecture-diagram",
    label: "系统边界和部署层级",
    parentId: enclosing.id,
    x: 1020,
    y: -300,
    width: 1440,
    height: 760,
    locked: true,
  };
  const nextDiagram = {
    ...diagram,
    id: "architecture-diagram-next",
    parentId: nested.id,
    label: "部署检查和上线顺序",
    y: 520,
  };
  const designDoc = { ...document, x: 0, y: -500, width: 980, height: 505 };
  const releaseTodo = { ...todo, x: 0, y: 550, width: 940, height: 700 };
  const board = await studio.seedBasicBoard({
    title: "架构白板概览标题",
    objects: [enclosing, nested, diagram, nextDiagram, designDoc, releaseTodo],
  });
  const saved = await studio.readBoard(board);
  const titles = [];
  await openBoard(page, board);
  const diagrams = [diagram, nextDiagram];

  for (const percent of [5, 18, 25, 50]) {
    await setPercent(page, studio, percent);
    await expect
      .poll(async () => {
        const details = await readZoomDetails(page);
        const frame = item(details, nested.id);
        const title = frame?.section;
        const neighbor = item(details, diagram.id)?.object;
        return (
          title &&
          neighbor &&
          Math.round(title.screenFont) === 14 &&
          title.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          title.box.y < frame.object.y &&
          title.box.y + title.box.height > frame.object.y &&
          title.box.x + title.box.width <= neighbor.x
        );
      })
      .toBe(true);
    const view = await readZoomDetails(page);
    const object = item(view, diagram.id);
    for (const { label } of diagrams) {
      await expect(page.getByRole("img", { name: label, exact: true })).toBeVisible();
    }
    const rendered = {
      section: item(view, nested.id),
      document: item(view, designDoc.id),
      todo: item(view, releaseTodo.id),
    };
    titles.push(architectureCaptionFonts(rendered, percent));
    await screenshot(page, testInfo, `architecture-overview-${percent}`);
    checkArchitectureCaptions(rendered, { designDoc, releaseTodo }, percent);
    const pick = center(object.object);
    await page.mouse.move(pick.x, pick.y);
    await page.mouse.click(pick.x, pick.y);
    const toolbar = page.getByRole("toolbar", { name: "选区格式", exact: true });
    const sourceAction = button(toolbar, "编辑 SVG 源码");
    await expect(sourceAction).toBeInViewport({ ratio: 1 });
    await expect(sourceAction).toBeDisabled();
    await expect(button(toolbar, "解锁元素")).toBeEnabled();
    const selected = center((await readCanvas(page, studio)).selection);
    expect(selected.x).toBeCloseTo(pick.x, 0);
    expect(selected.y).toBeCloseTo(pick.y, 0);
    await screenshot(page, testInfo, `architecture-caption-${percent}`);
    const { bounds } = await readCanvas(page, studio);
    await page.mouse.click(bounds.x + 16, bounds.y + bounds.height - 50);
    await expect.poll(async () => (await readCanvas(page, studio)).selection).toBeNull();
  }

  await observe(testInfo, "architecture-caption-fonts", titles);
  expect(await studio.readBoard(board)).toEqual(saved);
});

test("[EDIT-ZOOM-05] 低倍下分区标题输入可见且可确认保存", async ({ page, studio }, testInfo) => {
  const wide = {
    ...section,
    id: "renamed-section",
    label: "规划与交付阶段的完整分区名称",
    x: 200,
    y: 380,
    width: 660,
    height: 440,
    transparent: false,
    fill: "#deebff",
  };
  const member = {
    ...shape,
    id: "section-member",
    label: "子对象",
    parentId: wide.id,
    x: 300,
    y: 465,
    fontSize: 32,
  };
  const occluder = {
    ...svg,
    id: "neighboring-diagram",
    label: "相邻图解",
    x: 342,
    y: 260,
    width: 420,
    height: 118,
  };
  const small = {
    ...wide,
    id: "small-section",
    label: "小分区",
    x: 1120,
    y: 450,
    width: 360,
    height: 280,
    transparent: true,
  };
  const board = await studio.seedBasicBoard({
    title: "分区标题编辑缩放",
    objects: [wide, member, occluder, small],
  });
  await page.setViewportSize({ width: 1440, height: 820 });
  await openBoard(page, board);

  for (const [percent, target, confirmation, scheme] of [
    [35, wide, "Enter", "dark"],
    [5, small, "Escape", "light"],
    [100, wide, "Escape", "light"],
  ]) {
    await page.emulateMedia({ colorScheme: scheme });
    await setPercent(page, studio, percent);
    await expect
      .poll(async () => {
        const data = item(await readZoomDetails(page), target.id);
        if (percent === 5) {
          return data?.section === null;
        }

        const title = data?.section;
        return Boolean(title && (percent !== 35 || title.box.width < data.object.width));
      })
      .toBe(true);
    const box = await objectBox(page, studio, target.id);
    await page.mouse.click(box.x + 1, box.y + box.height / 2);
    await expect.poll(async () => Boolean((await readCanvas(page, studio)).selection)).toBe(true);
    await page.keyboard.press("F2");

    const editor = page.getByRole("textbox", { name: "编辑文字", exact: true });
    await expect(editor).toBeFocused();
    await editor.fill("");
    await expect(editor).toBeFocused();
    const blank = item(await readZoomDetails(page), target.id)?.sectionEditor;
    expect(blank).toBeTruthy();
    await screenshot(page, testInfo, `section-editor-empty-${percent}`);
    const name = `分区编辑已确认 ${percent}`;
    await editor.fill(name);
    await expect(editor).toBeFocused();
    await screenshot(page, testInfo, `section-editor-text-${percent}`);
    await observe(testInfo, `section-editor-${percent}`, blank);
    expect(blank.screenFont).toBeGreaterThanOrEqual(13.9);
    expect(blank.box.width).toBeGreaterThanOrEqual(143.9);
    expect(blank.hit).toBe(true);
    expect(blank.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(blank.background).not.toBe(blank.foreground);

    if (target === wide) {
      await page.getByText(member.label, { exact: true }).click({ trial: true });
    }
    await expect(editor).toBeFocused();
    await editor.press(confirmation);
    await expect(editor).toBeHidden();
    await expect
      .poll(async () => item((await studio.readBoard(board)).objects, target.id)?.label)
      .toBe(name);
    await page.reload();
    await expect(zoomButton(page)).toBeVisible();
    expect(item((await studio.readBoard(board)).objects, target.id)?.label).toBe(name);
  }
});

async function moveObject(page, point, delta) {
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + delta.x, point.y + delta.y, { steps: 8 });
  await page.mouse.up();
}

test("[EDIT-ZOOM-03] 待确认保存时缩放不使对象跳动，确认后刷新保留世界坐标", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard({
    title: "缩放中的保存回执",
    objects: [shape, peer, connection],
  });
  await openBoard(page, board);
  await setPercent(page, studio, 60);
  const initial = await readCanvas(page, studio);
  const before = await studio.readBoard(board);
  const save = await holdNextCanvasMove(page, studio, board.id);
  try {
    await moveObject(page, center(await objectBox(page, studio, shape.id)), { x: 30, y: 36 });
    await save.observed;
    const persisted = await studio.readBoard(board);
    const oldShape = item(before.objects, shape.id);
    const newShape = item(persisted.objects, shape.id);
    expect((newShape.x - oldShape.x) * initial.zoom).toBeCloseTo(30, 0);
    expect((newShape.y - oldShape.y) * initial.zoom).toBeCloseTo(36, 0);
    await setPercent(page, studio, 25);
    const waiting = await readCanvas(page, studio);
    const waitingBox = await objectBox(page, studio, shape.id);
    expect(waitingBox.x).toBeCloseTo(
      waiting.bounds.x + waiting.pan.x + newShape.x * waiting.zoom,
      0,
    );
    expect(waitingBox.y).toBeCloseTo(
      waiting.bounds.y + waiting.pan.y + newShape.y * waiting.zoom,
      0,
    );
    await screenshot(page, testInfo, "move-pending-at-25");
    save.release();
    await save.finished;
    const savedNotice = page.getByText("已保存", { exact: true }).first();
    await expect(savedNotice).toBeVisible();
    const settled = await readCanvas(page, studio);
    const settledBox = await objectBox(page, studio, shape.id);
    expect(await studio.readBoard(board)).toEqual(persisted);
    expect(settled.zoom).toBeCloseTo(waiting.zoom, 4);
    expect(settled.pan).toEqual(waiting.pan);
    expect(settledBox).toEqual(waitingBox);
    await screenshot(page, testInfo, "move-saved-at-25");
    await page.reload();
    await expect(zoomButton(page)).toBeVisible();
    expect(await studio.readBoard(board)).toEqual(persisted);
    await observe(testInfo, "zoom-save-stability", {
      stable: true,
      zoom: Math.round(settled.zoom * 100),
    });
  } finally {
    save.release();
  }
});
