import {
  dragDocumentSource,
  expect,
  hoverDocumentContextBlock,
  imageLoaded,
  observe,
  openOfflineHtml,
  openWorkbenchMcpHost,
  readControlPresentation,
  readDocumentCover,
  readDocumentContextFeedback,
  readDocumentLinkStyle,
  readDocumentWorkDownload,
  screenshot,
  test,
  writeAndSelectDocumentParagraph,
} from "../support/studio.mjs";

const title = "通讯协议手册";
const rule = "校验失败时丢弃当前帧，继续解析下一帧。";
const extraRule = "坏帧需要记录校验错误。";
const privateText = "本行不属于气泡选区。";
const taskTitle = "实现校验失败处理";
const request = "按所选规则处理，并核对下一帧。";
const selected = "丢弃当前帧";
const chart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 112" width="640" height="112">
  <rect x="2" y="2" width="636" height="108" rx="8" fill="#f5f5f5"/>
  <rect x="32" y="30" width="132" height="48" rx="8" fill="#fff" stroke="#2d3142" stroke-width="2"/>
  <path d="M164 54h90m-12-6 12 6-12 6" fill="none" stroke="#2d3142" stroke-width="2"/>
  <rect x="254" y="30" width="132" height="48" rx="8" fill="#fff" stroke="#2d3142" stroke-width="2"/>
  <path d="M386 54h64m-12-6 12 6-12 6" fill="none" stroke="#eb6c36" stroke-width="2"/>
  <rect x="450" y="30" width="158" height="48" rx="8" fill="#fff" stroke="#eb6c36" stroke-width="2"/>
  <text x="98" y="61" text-anchor="middle" font-size="18" fill="#2d3142">接收帧</text>
  <text x="320" y="61" text-anchor="middle" font-size="18" fill="#2d3142">校验</text>
  <text x="529" y="61" text-anchor="middle" font-size="18" fill="#2d3142">丢弃当前帧</text>
</svg>`;
const blocks = [
  { id: "receiver", kind: "heading", level: 1, text: "接收流程" },
  { id: "errors", kind: "heading", level: 2, text: "异常处理" },
  { id: "checksum", kind: "heading", level: 3, text: "校验失败" },
  { id: "rule", kind: "text", markdown: rule },
  { id: "rule-tail", kind: "text", markdown: extraRule },
  { id: "diagram", kind: "figure", caption: "图 3 接收端校验流程", svg: chart },
  {
    id: "vectors",
    kind: "table",
    headers: ["用例", "输入", "预期结果"],
    rows: [
      ["V07", "校验错误", "丢弃当前帧"],
      ["V08", "后续有效帧", "输出数据"],
    ],
  },
  { id: "T-07", kind: "task", title: taskTitle, markdown: "连续输入 V07 和 V08，只输出后者。" },
  { id: "timeout", kind: "heading", level: 3, text: "超时处理" },
  { id: "timeout-rule", kind: "text", markdown: "接收窗口超时后清理缓冲区。" },
  { id: "other", kind: "heading", level: 1, text: "记录" },
  { id: "other-rule", kind: "text", markdown: privateText },
];

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function outline(scope) {
  return scope.getByRole("navigation", { name: "文档目录", exact: true });
}

function composer(scope) {
  return scope.getByRole("dialog", { name: "附加文档上下文", exact: true });
}

function attachment(attempt) {
  expect(attempt.params).toMatchObject({
    role: "user",
    _meta: { "openai/message": { target: "active", send: false } },
    content: [{ type: "text" }],
  });
  expect(attempt.params.content).toHaveLength(1);
  const [label, payload, instruction] = attempt.params.content[0].text.split("\n");
  expect(label).toBe("鹿鸣文档选区");
  expect(instruction).toContain("artifact_context");
  return JSON.parse(payload);
}

function exactMarkdown(result) {
  expect(result.isError).not.toBe(true);
  expect(result.content).toHaveLength(1);
  expect(result.content[0].type).toBe("text");
  return result.content[0].text;
}

async function createWork(scope, name, template) {
  await button(scope, "新建作品").click();
  await scope.getByRole("menuitem", { name: "文档", exact: true }).click();
  const creation = scope.getByRole("dialog", { name: "新建文档", exact: true });
  await creation.getByRole("textbox", { name: "作品名称", exact: true }).fill(name);
  await creation.getByRole("combobox", { name: "模板", exact: true }).selectOption(template);
  await button(creation, "创建").click();
  await expect(scope.getByRole("textbox", { name: "文档名称", exact: true })).toHaveValue(name);
}

test("[WB-DOCUMENT-11] 两段正文分别撤销和重做，重开后仍保留各自的编辑", async ({
  page,
  studio,
}, info) => {
  const name = "修订计划";
  const first = "核对设计范围";
  const second = "提交验收记录";
  await studio.seedDocumentWork({
    title: name,
    blocks: [
      { id: "scope", kind: "text", markdown: first },
      { id: "delivery", kind: "text", markdown: second },
    ],
  });
  await page.goto(studio.url);
  const card = button(page, "打开文档：" + name);
  await card.click();
  const paper = page.getByRole("article", { name: "文档正文", exact: true });
  const paragraph = (value) => paper.getByText(value, { exact: true });
  async function append(original, suffix) {
    await paragraph(original).click();
    await page.keyboard.press("End");
    await page.keyboard.insertText(suffix);
    await expect(paragraph(original + suffix)).toBeVisible();
  }

  const revisedFirst = first + "与边界";
  const revisedSecond = second + "与截图";
  await append(first, "与边界");
  await append(second, "与截图");
  await button(page, "撤销正文编辑").click();
  await expect(paragraph(second)).toBeVisible();
  await expect(paragraph(revisedFirst)).toBeVisible();
  await button(page, "重做正文编辑").click();
  await expect(paragraph(revisedSecond)).toBeVisible();
  await paragraph(revisedFirst).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(paragraph(first)).toBeVisible();
  await expect(paragraph(revisedSecond)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(paragraph(revisedFirst)).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await button(page, "返回工作台").click();
  await card.click();
  await expect(paragraph(revisedFirst)).toBeVisible();
  await expect(paragraph(revisedSecond)).toBeVisible();
  await screenshot(page, info, "independent-undo-reopened");
});

test("[WB-DOCUMENT-15] 删除正文块后撤销和重做只作用于该块，保存重开保留另一段", async ({
  page,
  studio,
}, info) => {
  const name = "交付排期";
  await page.goto(studio.url);
  await createWork(page, name, "blank");
  const paper = page.getByRole("article", { name: "文档正文", exact: true });
  const edit = paper.getByRole("textbox");
  await button(page, "开始写正文").click();
  await expect(edit).toBeFocused();
  await page.keyboard.insertText("Monday");
  await button(page, "插入").click();
  await page.getByRole("menuitem", { name: "正文", exact: true }).click();
  await expect(edit.nth(1)).toBeFocused();
  await page.keyboard.insertText("Thursday");
  await edit.first().click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" 5pm");
  await expect(paper.getByText("Monday 5pm", { exact: true })).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();

  await paper.getByRole("button", { name: /^删除 Monday 5pm/u }).click();
  await expect(edit).toHaveCount(1);
  await expect(edit).toContainText("Thursday");
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await screenshot(page, info, "document-deletion");

  await edit.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(edit).toHaveCount(2);
  await expect(edit.first()).toContainText("Monday 5pm");
  await expect(edit.last()).toContainText("Thursday");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(edit.first()).toContainText("Monday 5pm");
  await expect(edit.last()).toContainText("Thursday");
  await button(page, "重做删除").click();
  await expect(edit).toHaveCount(1);
  await expect(edit).toContainText("Thursday");
  await button(page, "撤销删除").click();
  await expect(edit).toHaveCount(2);
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await button(page, "返回工作台").click();
  await page.reload();
  await button(page, "打开文档：" + name).click();
  await expect(edit.first()).toContainText("Monday 5pm");
  await expect(edit.last()).toContainText("Thursday");
  await screenshot(page, info, "document-delete-undo-reopened");
});

test("[WB-DOCUMENT-14] 长正文跨段修改，撤销和重做后重开仍保留各段内容", async ({
  page,
  studio,
}, info) => {
  const name = "验收条目";
  const lines = Array.from({ length: 96 }, (_, index) => "核对条目 " + (index + 1));
  await studio.seedDocumentWork({
    title: name,
    blocks: [{ id: "checks", kind: "text", markdown: lines.join("\n\n") }],
  });
  await page.goto(studio.url);
  const card = button(page, "打开文档：" + name);
  await card.click();
  const paper = page.getByRole("article", { name: "文档正文", exact: true });
  const paragraph = (value) => paper.getByText(value, { exact: true });
  for (const index of [31, 32, 95]) {
    await paragraph(lines[index]).click();
    await page.keyboard.press("End");
    await page.keyboard.insertText(" 已核实");
    lines[index] += " 已核实";
    await expect(paragraph(lines[index])).toBeVisible();
  }
  await button(page, "撤销正文编辑").click();
  await expect(paragraph("核对条目 96")).toBeVisible();
  await button(page, "重做正文编辑").click();
  await expect(paragraph(lines[95])).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await button(page, "返回工作台").click();
  await card.click();
  await expect(paper).toContainText(lines.join(" "), { useInnerText: true });
  await paragraph(lines[32]).click();
  await screenshot(page, info, "long-document-reopened");
});

test("[WB-DOCUMENT-13] 大表格滚动到末行后跨行编辑，窄窗保持列对齐并能重开", async ({
  page,
  studio,
}, info) => {
  const name = "联调数据表";
  const headers = Array.from({ length: 15 }, (_, column) => "字段 " + (column + 1));
  const rows = Array.from({ length: 350 }, (_, row) =>
    headers.map((_, column) => String(row + column)),
  );
  await studio.seedDocumentWork({
    title: name,
    blocks: [{ id: "records", kind: "table", headers, rows }],
  });
  await page.goto(studio.url);
  const card = button(page, "打开文档：" + name);
  await card.click();
  const table = page.getByRole("table");
  const field = (label) => table.getByLabel(label, { exact: true });
  const previous = field("第 349 行第 15 列");
  const last = field("第 350 行第 1 列");
  async function expectAligned(column, input) {
    const header = await field("第 " + column + " 列标题").boundingBox();
    const cell = await input.boundingBox();
    expect(cell.x).toBeCloseTo(header.x, 0);
    expect(cell.width).toBeCloseTo(header.width, 0);
  }
  await test.step("滚动到最下方，按 Tab 从上一行末列移到末行首列", async () => {
    const first = field("第 1 行第 1 列");
    await expect(first).toBeInViewport();
    await expectAligned(1, first);
    await first.hover();
    await page.mouse.wheel(0, 20000);
    await expect(last).toBeInViewport();
    await previous.click();
    await expectAligned(15, previous);
    await page.keyboard.press("Tab");
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport();
    await screenshot(page, info, "document-table-last-row");
  });
  await test.step("缩窄窗口，Shift+Tab 横向回到上行，再向末行追加长文本", async () => {
    await page.setViewportSize({ width: 390, height: 720 });
    await expect(last).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(previous).toBeFocused();
    await expect(previous).toBeInViewport();
    await expectAligned(15, previous);
    await page.keyboard.press("Tab");
    await expect(last).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.insertText(" 已核对最后一组采集记录");
    await expect(last).toHaveValue("349 已核对最后一组采集记录");
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport();
    await expectAligned(1, last);
    await screenshot(page, info, "document-table-narrow-saved");
  });
  await button(page, "返回工作台").click();
  await card.click();
  await expect(last).toHaveValue("349 已核对最后一组采集记录");
  await expect(previous).toHaveValue("362");
});

test("[WB-DOCUMENT-12] 明暗主题下列表链接的占位文字、网址和光标清晰", async ({
  page,
  studio,
}, info) => {
  const name = "文档链接样例";
  await studio.seedDocumentWork({
    title: name,
    blocks: [{ id: "items", kind: "text", markdown: "- V07 校验失败\n- V08 输出数据" }],
  });
  await page.goto(studio.url);
  await button(page, "打开文档：" + name).click();
  for (const theme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: theme });
    const row = page.getByText("V07", { exact: false }).last();
    await row.click();
    await row.selectText();
    await button(page, "添加链接").click();
    const field = page.getByRole("textbox", { name: "编辑链接地址", exact: true });
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ ratio: 0.99 });
    const appearance = await readDocumentLinkStyle(field);
    expect(appearance.placeholder).toBe(
      theme === "dark" ? "rgb(184, 184, 182)" : "rgb(100, 99, 93)",
    );
    expect(appearance.opacity).toBe("1");
    expect(appearance.text).toBe(theme === "dark" ? "rgb(241, 241, 239)" : "rgb(25, 24, 18)");
    expect(appearance.caret).toBe(appearance.text);
    expect(appearance.shadow).toBe("none");
    expect(appearance.gap).toBeGreaterThanOrEqual(3);
    await screenshot(page, info, "document-link-empty-" + theme);
    await field.fill("https://example.com/review/07");
    await screenshot(page, info, "document-link-url-" + theme);
    await field.press("Escape");
    await expect(field).toBeHidden();
  }
  const revised = "V08 输出数据 已复核";
  const savedLink = "https://example.com/review/08";
  await page.getByText("V08 输出数据", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" 已复核");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+y");
  await expect(page.getByText(revised, { exact: true })).toBeVisible();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("ControlOrMeta+k");
  const field = page.getByRole("textbox", { name: "编辑链接地址", exact: true });
  await expect(field).toBeFocused();
  await field.fill(savedLink);
  await field.press("Enter");
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await button(page, "返回工作台").click();
  await page.reload();
  await button(page, "打开文档：" + name).click();
  await expect(page.getByRole("link", { name: revised, exact: true })).toHaveAttribute(
    "href",
    savedLink,
  );
});

async function insertFirstHeading(page, info) {
  const toolbar = page.getByRole("toolbar", { name: "文档编辑", exact: true });
  const insert = button(toolbar, "插入");
  const menu = page.getByRole("menu", { name: "插入内容", exact: true });
  const item = (name) => menu.getByRole("menuitem", { name, exact: true });
  await expect(toolbar.getByRole("combobox")).toHaveCount(0);
  await expect(button(toolbar, "表格")).toHaveCount(0);
  await expect(button(toolbar, "插图")).toHaveCount(0);
  await insert.click();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "正文",
    "一级标题",
    "二级标题",
    "三级标题",
    "表格",
    "SVG 插图",
    "截图",
    "来源引用",
    "实施任务",
  ]);
  await expect(item("正文")).toBeFocused();
  await screenshot(page, info, "document-insert-menu");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(insert).toBeFocused();
  await insert.press("ArrowDown");
  await expect(item("正文")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item("一级标题")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
}

test("[WB-DOCUMENT-01] 从新建作品创建独立文档并从目录重开", async ({ page, studio }, info) => {
  await page.goto(studio.url);
  const name = "接收端联调记录";
  await createWork(page, name, "blank");
  await expect.poll(() => new URL(page.url()).searchParams.get("document")).toBeTruthy();
  const url = page.url();
  await insertFirstHeading(page, info);
  const heading = page.getByRole("textbox", { name: "标题内容", exact: true });
  await heading.fill("接收端验收");
  await heading.press("Tab");
  await expect(button(outline(page), "接收端验收")).toBeVisible();
  const documentId = new URL(url).searchParams.get("document");
  await expect
    .poll(async () => exactMarkdown(await studio.readDocumentContext({ documentId })))
    .toContain("接收端验收");
  await button(page, "插入").click();
  await page.getByRole("menuitem", { name: "正文", exact: true }).click();
  await writeAndSelectDocumentParagraph(page, "先验证校验码");
  await button(page, "粗体").click();
  const body = page.getByRole("article", { name: "文档正文", exact: true });
  await expect(body.getByText("先验证校验码", { exact: true })).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await screenshot(page, info, "new-document-editor");
  await button(page, "返回工作台").click();
  await button(page, "打开文档：" + name).click();
  await expect(page).toHaveURL(url);
  await expect(button(outline(page), "接收端验收")).toBeVisible();
  await button(page, "返回工作台").click();
  const directoryDocument = button(page, "打开目录中的文档：" + name);
  await button(page, "查看未归入项目").click();
  await expect(directoryDocument).toBeVisible();
  await button(page, "折叠文件夹：作品库").click();
  await expect(directoryDocument).toBeHidden();
  await expect(button(page, "打开文档：" + name)).toBeVisible();
  await button(page, "展开文件夹：作品库").click();
  await expect(button(page, "折叠文件夹：作品库")).toHaveAttribute("aria-expanded", "true");
  await directoryDocument.click();
  await expect(page).toHaveURL(url);
  await expect(button(outline(page), "接收端验收")).toBeVisible();
  const share = page.getByRole("dialog", { name: "分享与导出", exact: true });
  const download = await exportDocument(page, share, "下载 Markdown");
  const plain = await readDocumentWorkDownload(download, info, name + ".md");
  expect(plain.markdown).toContain("# 接收端验收");
  expect(plain.markdown).toContain("**先验证校验码**");
  const host = await openWorkbenchMcpHost(page, studio, "light");
  await createWork(host.frame, "接收端实施方案", "plan");
  await expect(button(outline(host.frame), "目标与范围")).toBeVisible();
  await expect(button(outline(host.frame), "实施任务与验收")).toBeVisible();
  await expect(host.frame.getByRole("main")).toHaveAttribute("data-document-theme", "light");
  await screenshot(page, info, "document-plan-template");
});

test("[WB-DOCUMENT-02] 多级目录支持独立分支折叠与整栏关闭重开", async ({ page, studio }, info) => {
  await studio.seedDocumentWork({ title, blocks });
  await page.setViewportSize({ width: 1140, height: 820 });
  await page.goto(studio.url);
  await button(page, "打开文档：" + title).click();
  const nav = outline(page);
  const heading = button(nav, "校验失败");
  await expect(nav).toBeVisible();
  await expect(page.getByRole("main")).toHaveAttribute("data-document-theme", "dark");
  await shellOutline(page, nav, heading, info);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.getByRole("main")).toHaveAttribute("data-document-theme", "light");
  await expect(heading).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("toolbar", { name: "文档编辑" })).toBeVisible();
  await screenshot(page, info, "document-outline-light");
});

async function shellOutline(page, nav, heading, info) {
  await test.step("展开三级标题并跳转到正文", async () => {
    await expect(heading).toBeVisible();
    await button(nav, "收起 异常处理").click();
    await expect(heading).toBeHidden();
    await expect(button(nav, "异常处理")).toBeVisible();
    await button(nav, "展开 异常处理").click();
    await heading.click();
    await expect(heading).toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("heading", { name: "校验失败", exact: true })).toBeInViewport();
    await screenshot(page, info, "document-outline-three-levels");
  });

  await test.step("收起导航栏后释放正文空间，重开仍定位所选章节", async () => {
    const paper = page.getByRole("article", { name: "文档正文", exact: true });
    const initial = await paper.boundingBox();
    await button(page, "收起目录").press("Enter");
    await expect(nav.getByRole("heading", { name: "目录", exact: true })).toBeHidden();
    await expect(heading).toBeHidden();
    await expect.poll(async () => (await paper.boundingBox()).width).toBeGreaterThan(initial.width);
    await screenshot(page, info, "document-outline-closed");
    await button(page, "展开目录").press("Enter");
    await expect(nav).toBeVisible();
    await expect(heading).toHaveAttribute("aria-current", "location");
  });
}

test("[WB-DOCUMENT-03] 气泡选中文字按版次回读 Markdown，并将指令附加到当前草稿", async ({
  page,
  studio,
}, info) => {
  const vectors = await seedVectors(studio);
  const work = await studio.seedDocumentWork({
    title,
    blocks: [
      ...blocks.map((block) =>
        block.kind === "task" ? { ...block, relatedBlockIds: ["rule", vectors.id] } : block,
      ),
      vectors,
    ],
  });
  await page.setViewportSize({ width: 1366, height: 820 });
  const host = await openWorkbenchMcpHost(page, studio);
  const { frame } = host;
  const draft = composer(frame);
  await button(frame, "打开文档：" + title).click();
  await expect(frame.getByRole("article", { name: "文档正文", exact: true })).toBeVisible();
  await expectDocumentContextHover(page, frame, draft, info);
  const start = rule.indexOf(selected);
  const release = await dragDocumentSource(
    page,
    frame,
    { blockId: "rule", offset: start },
    { blockId: "rule", offset: start + selected.length },
  );
  await expect(draft).toContainText(selected);
  const input = draft.getByRole("textbox", { name: "修改指令", exact: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("placeholder", "输入修改要求…");
  await expect(draft).toBeInViewport({ ratio: 1 });
  const bubble = await draft.boundingBox();
  expect(bubble.height).toBeLessThanOrEqual(48);
  expect(Math.abs(bubble.x + bubble.width / 2 - release.x)).toBeLessThanOrEqual(8);
  expect(
    Math.min(Math.abs(bubble.y - release.y), Math.abs(bubble.y + bubble.height - release.y)),
  ).toBeLessThanOrEqual(32);
  await input.fill(request);
  await test.step("Esc 收起已填写的备注后，再次打开恢复选区和指令", async () => {
    const trigger = button(frame, "备注");
    await input.press("Escape");
    await expect(draft).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-pressed", "false");
    await expect(trigger).toHaveAttribute("title", "继续填写备注");
    await trigger.click();
    await expect(draft).toContainText(selected);
    await expect(input).toHaveValue(request);
    await expect(input).toBeFocused();
  });
  await expect.poll(async () => (await host.inspect()).attempts).toHaveLength(0);
  await screenshot(page, info, "document-context-anchored-composer");
  const attached = await attachWithRetry(host, draft, input, info);
  const selection = {
    documentId: work.documentId,
    revision: work.revision,
    startBlockId: "rule",
    endBlockId: "rule",
    startOffset: start,
    endOffset: start + selected.length,
  };
  expect(attached).toMatchObject({ excerpt: selected, text: request, read: selection });
  const result = await readSelectedMarkdown(studio, attached.read);
  await observe(info, "document-context-draft-and-markdown", { attached, result });
  await attachTask(page, studio, host, draft, work, info);
  await attachAcrossBlocks(page, studio, host, draft, work, info);
  const reference = button(frame, "查看来源");
  await button(frame, "备注").hover();
  await reference.scrollIntoViewIfNeeded();
  await expect(reference).toBeInViewport();
  await captureSourceButton(page, info, reference, "document-workbook-reference-panel");
  await reference.click();
  const savedCells = frame.getByRole("table", { name: "保存版单元格", exact: true });
  await expect(savedCells.getByRole("cell", { name: "BAD-CRC", exact: true })).toBeVisible();
  await expect(savedCells.getByRole("cell", { name: "VALID", exact: true })).toBeVisible();
  await expect(savedCells.getByText("TIMEOUT-OUTSIDE-RANGE")).toHaveCount(0);
  await screenshot(page, info, "document-workbook-source");
});

async function expectDocumentContextHover(page, frame, draft, info) {
  const feedback = (id) => readDocumentContextFeedback(frame, id);
  const trigger = button(frame, "备注");
  const hint = frame
    .getByRole("status")
    .filter({ hasText: /点击或拖动选择文档内容.*按 Esc 退出/u });
  await test.step("悬停反馈只在选取模式出现，跟随鼠标移动到另一个块", async () => {
    await hoverDocumentContextBlock(frame, "rule", rule);
    const normal = await feedback("rule");
    expect(normal).toMatchObject({ label: "", outlined: false });
    expect(normal.cursor).not.toMatch(/url\(/u);

    await expect(trigger).toHaveAttribute("title", "添加备注");
    await expect(hint).toBeHidden();
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-pressed", "true");
    await expect(trigger).toHaveAttribute("title", "退出备注模式");
    await expect(hint).toBeInViewport({ ratio: 1 });
    expect((await hint.boundingBox()).y).toBeGreaterThan(page.viewportSize().height * 0.8);
    await screenshot(page, info, "document-note-hint");
    await expect(draft).toBeHidden();
    await hoverDocumentContextBlock(frame, "rule", rule);
    await screenshot(page, info, "document-context-hover-paragraph");
    await expect
      .poll(() => feedback("rule"))
      .toMatchObject({
        cursor: expect.stringMatching(/url\(/u),
        label: expect.stringContaining("正文"),
        outlined: true,
        chosen: false,
      });
    await hoverDocumentContextBlock(frame, "T-07", taskTitle);
    await expect
      .poll(() => feedback("T-07"))
      .toMatchObject({
        cursor: expect.stringMatching(/url\(/u),
        label: expect.stringContaining("T-07"),
        outlined: true,
        chosen: false,
      });
    await expect(draft).toBeHidden();
    await expect.poll(() => feedback("rule")).toMatchObject({ label: "", outlined: false });
    await screenshot(page, info, "document-context-hover-task");
  });
  await test.step("选取后取消会关闭浮层，恢复正文的光标", async () => {
    await frame.getByText(taskTitle, { exact: true }).click();
    await expect(draft).toContainText("T-07");
    await expect(draft.getByRole("textbox", { name: "修改指令", exact: true })).toBeFocused();
    await expect(hint).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(draft).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(hint).toBeVisible();
    await frame.getByText(taskTitle, { exact: true }).click();
    await draft.getByRole("textbox", { name: "修改指令", exact: true }).fill("临时指令");
    await button(draft, "取消").click();
    await expect(draft).toBeHidden();
    await expect(trigger).toHaveAttribute("title", "添加备注");
    await hoverDocumentContextBlock(frame, "rule", rule);
    const restored = await feedback("rule");
    expect(restored).toMatchObject({ label: "", outlined: false, chosen: false });
    expect(restored.cursor).not.toMatch(/url\(/u);
  });
  await trigger.click();
}

async function attachTask(page, studio, host, draft, work, info) {
  await button(host.frame, "备注").click();
  await host.frame.getByText(taskTitle, { exact: true }).click();
  await expect(draft).toContainText("T-07");
  await expect(draft).toContainText(taskTitle);
  await hoverDocumentContextBlock(host.frame, "rule", rule);
  await expect
    .poll(() => readDocumentContextFeedback(host.frame, "T-07"))
    .toMatchObject({
      chosen: true,
      outlined: true,
    });
  await expect
    .poll(() => readDocumentContextFeedback(host.frame, "rule"))
    .toMatchObject({
      label: "",
      outlined: false,
    });
  const input = draft.getByRole("textbox", { name: "修改指令", exact: true });
  await expect(input).toBeFocused();
  await input.fill("实现这一项，并验证连续输入 V07 和 V08。");
  await screenshot(page, info, "document-context-task-composer");
  await button(draft, "附加到草稿").click();
  await expect(draft).toBeHidden();
  const { attempts } = await host.inspect();
  expect(attempts).toHaveLength(3);
  const task = attachment(attempts[2]);
  expect(task.read).toMatchObject({
    documentId: work.documentId,
    revision: work.revision,
    taskId: "T-07",
  });
  const markdown = exactMarkdown(await studio.readDocumentContext(task.read));
  expect(markdown).toContain(taskTitle);
  expect(markdown).toContain("连续输入 V07 和 V08，只输出后者。");
  expect(markdown).toContain(rule);
  expect(markdown).toContain("V07,BAD-CRC,丢弃");
  expect(markdown).toContain("V08,VALID,输出");
  expect(markdown).not.toContain("TIMEOUT-OUTSIDE-RANGE");
  expect(markdown).not.toContain(privateText);
  await observe(info, "document-context-task-markdown", { task, markdown });
}

async function attachAcrossBlocks(page, studio, host, draft, work, info) {
  const start = rule.indexOf("继续");
  const end = extraRule.indexOf("校验");
  await button(host.frame, "备注").click();
  await dragDocumentSource(
    page,
    host.frame,
    { blockId: "rule", offset: start },
    { blockId: "rule-tail", offset: end },
  );
  await expect(draft).toContainText("跨段落选区");
  await draft.getByRole("textbox", { name: "修改指令", exact: true }).fill("核对这两段文字。");
  await screenshot(page, info, "document-context-cross-blocks");
  await button(draft, "附加到草稿").click();
  await expect(draft).toBeHidden();
  const { attempts } = await host.inspect();
  expect(attempts).toHaveLength(4);
  const { read, excerpt } = attachment(attempts[3]);
  expect(read).toEqual({
    documentId: work.documentId,
    revision: work.revision,
    startBlockId: "rule",
    endBlockId: "rule-tail",
    startOffset: start,
    endOffset: end,
  });
  expect(excerpt).not.toContain("选取");
  const markdown = exactMarkdown(await studio.readDocumentContext(read));
  expect(markdown).toBe(rule.slice(start) + "\n\n" + extraRule.slice(0, end));
  await observe(info, "document-context-cross-blocks", { read, excerpt, markdown });
}

async function attachWithRetry(host, draft, input, info) {
  const submit = button(draft, "附加到草稿");
  await expect(submit).toHaveText("");
  await expect(submit).toHaveAttribute("title", "附加到草稿");
  await host.rejectNext();
  await submit.click();
  await expect(input).toHaveValue(request);
  await expect(draft.getByRole("alert")).toBeVisible();
  await submit.click();
  await expect(draft).toBeHidden();
  const { attempts, contexts } = await host.inspect();
  expect(attempts.map(({ accepted }) => accepted)).toEqual([false, true]);
  expect(contexts).toEqual([]);
  const attached = attachment(attempts[1]);
  expect(attached).toEqual(attachment(attempts[0]));
  await observe(info, "document-codex-host-draft", { attempts, contexts });
  return attached;
}

async function readSelectedMarkdown(studio, selection) {
  const result = await studio.readDocumentContext(selection);
  expect(exactMarkdown(result).trim()).toBe(selected);
  expect(result.structuredContent.data).toMatchObject({
    documentId: selection.documentId,
    revision: selection.revision,
    blockIds: ["rule"],
  });
  const invalid = await studio.readDocumentContext({ ...selection, endOffset: 600 });
  expect(invalid.isError).toBe(true);
  const section = await studio.readDocumentContext({
    documentId: selection.documentId,
    revision: selection.revision,
    sectionId: "checksum",
  });
  expect(exactMarkdown(section)).toContain("### 校验失败");
  expect(exactMarkdown(section)).toContain(rule);
  expect(exactMarkdown(section)).not.toContain(privateText);
  expect(exactMarkdown(section)).not.toContain("超时处理");
  return result;
}

async function seedVectors(studio) {
  const workbook = await studio.seedWorkbook({
    title: "报文验收表",
    sheets: [
      {
        name: "测试向量",
        columnNames: ["用例", "输入", "结果"],
        rows: [
          { values: ["V07", "BAD-CRC", "丢弃"] },
          { values: ["V08", "VALID", "输出"] },
          { values: ["V09", "TIMEOUT-OUTSIDE-RANGE", "等待"] },
        ],
      },
    ],
  });

  return {
    id: "vectors-ref",
    kind: "reference",
    label: "测试向量",
    source: {
      kind: "workbook",
      workbookId: workbook.workbookId,
      sheetId: workbook.sheets[0].sheetId,
      address: "A2:C3",
      revision: String(workbook.revision),
    },
  };
}

test("[WB-DOCUMENT-05] 过大 Markdown 选区可以缩小重读", async ({ studio }, info) => {
  const longText = "需要明确选择的输入数据。".repeat(1400);
  const { documentId, revision } = await studio.seedDocumentWork({
    title,
    blocks: [{ id: "large", kind: "text", markdown: longText }],
  });
  const target = { documentId, revision };
  const tooLarge = await studio.readDocumentContext({ ...target, blockIds: ["large"] });
  expect(tooLarge.isError).toBe(true);
  expect(tooLarge.content[0].text).toContain("缩小所选范围");
  const small = await studio.readDocumentContext({
    ...target,
    startBlockId: "large",
    endBlockId: "large",
    startOffset: 0,
    endOffset: 10,
  });
  expect(exactMarkdown(small)).toBe(longText.slice(0, 10));
  await observe(info, "document-context-read-budget", { tooLarge, small });
});

async function expectEngineeringTable(surface) {
  const table = surface.getByRole("table").first();
  const header = table.getByRole("columnheader").first();
  await expect(table).toHaveCSS("font-size", "13px");
  await expect(header).toHaveCSS("background-color", "rgb(233, 239, 245)");
  await expect(header).toHaveCSS("border-bottom-color", "rgb(211, 217, 219)");
  await expect(header).toHaveCSS("border-right-width", "0px");
}

test("[WB-DOCUMENT-04] 从分享下载 Word、Markdown 资源包和自包含离线 HTML", async ({
  page,
  studio,
}, info) => {
  await studio.seedDocumentWork({ title, blocks });
  await page.goto(studio.url);
  await button(page, "打开文档：" + title).click();
  await expectEngineeringTable(page.getByRole("article", { name: "文档正文" }));
  await button(page, "分享").click();
  const share = page.getByRole("dialog", { name: "分享与导出", exact: true });
  await expect(share).toBeVisible();
  await screenshot(page, info, "document-share-export-formats");
  await inspectOfficeAndMarkdown(page, share, info);
  const download = await exportDocument(page, share, "下载离线 HTML");
  const { offline, close, requests } = await openOfflineHtml(page, download, info, title + ".html");
  try {
    await expect(offline.getByRole("heading", { name: "校验失败", exact: true })).toBeVisible();
    await expect(offline.getByText(rule, { exact: true })).toBeVisible();
    await expect(offline.getByRole("cell", { name: "V08", exact: true })).toBeVisible();
    await expectEngineeringTable(offline);
    const figure = offline.getByRole("img", { name: "图 3 接收端校验流程", exact: true });
    await expect(figure).toBeVisible();
    await expect(figure).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/u);
    await expect.poll(() => imageLoaded(figure)).toBe(true);
    expect(requests).toEqual([]);
    await screenshot(offline, info, "document-offline-html");
  } finally {
    await close();
  }
});

async function exportDocument(page, share, name) {
  if (!(await share.isVisible())) {
    await button(page, "分享").click();
  }

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(share, name).click(),
  ]);

  return download;
}

async function inspectOfficeAndMarkdown(page, share, info) {
  const word = await exportDocument(page, share, "下载 Word");
  const docx = await readDocumentWorkDownload(word, info, title + ".docx");
  expect(docx.body).toContain("校验失败");
  expect(docx.body).toContain('w:val="Heading3"');
  expect(docx.body).toContain("<w:tbl>");
  expect(docx.body).toContain("图 3 接收端校验流程");
  expect(docx.images.some((name) => name.endsWith(".svg"))).toBe(true);
  expect(docx.images.some((name) => name.endsWith(".png"))).toBe(true);
  expect(docx.relationships).toContain(".svg");
  expect(docx.relationships).toContain(".png");
  const markdown = await exportDocument(page, share, "下载 Markdown");
  const zip = await readDocumentWorkDownload(markdown, info, title + ".zip");
  expect(zip.markdown).toContain("### 校验失败");
  expect(zip.markdown).toContain("| V08 | 后续有效帧 | 输出数据 |");
  const figurePath = /\((assets\/figure-\d+\.svg)\)/u.exec(zip.markdown)?.[1];
  expect(figurePath).toBeTruthy();
  expect(zip.names).toContain(figurePath);
  await observe(info, "document-export-native-parts", { images: docx.images, assets: zip.names });
}

for (const [colorScheme, selectedTextColor, selectedBackground] of [
  ["dark", "rgb(241, 241, 239)", "rgb(66, 66, 64)"],
  ["light", "rgb(25, 24, 18)", "rgb(238, 238, 235)"],
]) {
  test(
    "[WB-DOCUMENT-06] 历史预览区分顶栏和正文 · " + colorScheme,
    async ({ page, studio }, info) => {
      await studio.seedDocumentWork({ title, blocks });
      await page.emulateMedia({ colorScheme });
      await page.goto(studio.url);
      await button(page, "打开文档：" + title).click();
      const originalHeading = "接收流程";
      const changedHeading = "最新版接收流程";
      const toolbar = page.getByRole("toolbar", { name: "文档编辑", exact: true });
      const paper = page.getByRole("article", { name: "文档正文", exact: true });
      const checkPaper = async () => {
        await expect(paper).toHaveCSS("background-color", "rgb(255, 255, 255)");
        await expect(paper.getByText(rule, { exact: true })).toHaveCSS("color", "rgb(25, 24, 18)");
      };
      await expect(toolbar).toBeVisible();
      await expect(page.getByRole("status").getByText("已保存", { exact: true })).toHaveCSS(
        "color",
        colorScheme === "dark" ? "rgb(131, 220, 182)" : "rgb(23, 112, 82)",
      );
      await checkPaper();
      await page
        .getByRole("textbox", { name: "标题内容", exact: true })
        .first()
        .fill(changedHeading);
      await expect(button(outline(page), changedHeading)).toBeVisible();
      await expect(page.getByText("已保存", { exact: true })).toBeVisible();

      await button(page, "版本历史").click();
      await button(page, "展开版本 0").click();
      await button(page, "预览版本").click();
      const selectedSection = button(outline(page), originalHeading);
      await expect(selectedSection).toBeVisible();
      const notice = page.getByRole("status").filter({ hasText: "历史版 · 只读" });
      await expect(notice).toBeVisible();
      await screenshot(page, info, "document-history-header-" + colorScheme);
      await expect(toolbar).toBeHidden();
      await expect(notice).toHaveCSS("border-block-end-width", "1px");
      await checkPaper();
      await expect(selectedSection).toHaveCSS("color", selectedTextColor);
      await expect(selectedSection).toHaveCSS("background-color", selectedBackground);
      await expect(selectedSection).toHaveAttribute("aria-current", "location");

      await button(notice, "返回最新版").click();
      await expect(button(outline(page), changedHeading)).toBeVisible();
      await expect(notice).toBeHidden();
      await expect(toolbar).toBeVisible();
      await checkPaper();
    },
  );
}

test("[WB-DOCUMENT-08] 作品库封面显示保存内容并随文档更新", async ({ page, studio }, info) => {
  const name = "通讯协议手册 · Protocol Guide";
  const emptyName = "空白记录";
  const firstHeading = "接收流程";
  const changedHeading = "最新版接收流程 · Receiver";
  const longHeading = changedHeading + " extremely long text to verify the paper cover".repeat(10);
  const coverBlocks = blocks.filter(({ id }) =>
    ["receiver", "rule", "diagram", "vectors"].includes(id),
  );
  await studio.seedDocumentWork({ title: name, blocks: coverBlocks });
  await studio.seedDocumentWork({ title: emptyName, blocks: [] });
  await page.setViewportSize({ width: 1140, height: 820 });
  await page.goto(studio.url);
  await button(page, "切换为卡片视图").click();
  const card = button(page, "打开文档：" + name);
  await expect(card.getByText(firstHeading, { exact: true })).toBeVisible();
  await expect(card).toContainText(rule);
  await expect(card).toContainText("接收端校验流程");
  await expect(card).toContainText("预期结果");
  await expect(button(page, "打开文档：" + emptyName)).toContainText("空白文档");
  await screenshot(page, info, "document-cover-dark");

  await card.click();
  await page.getByRole("textbox", { name: "标题内容", exact: true }).first().fill(longHeading);
  await expect(button(outline(page), longHeading)).toBeVisible();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await button(page, "返回工作台").click();
  await expect(card).toContainText(changedHeading);
  expect(await readDocumentCover(card)).toMatchObject({
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    headingClips: true,
    fits: true,
  });

  await page.emulateMedia({ colorScheme: "light" });
  await expect(button(page, "切换为暗色主题")).toBeVisible();
  expect(await readDocumentCover(card)).toMatchObject({ color: "rgb(25, 24, 18)" });
  await screenshot(page, info, "document-cover-light");
  await button(page, "切换为列表视图").click();
  await expect(card).not.toContainText(changedHeading);

  await button(page, "管理作品：" + name).click();
  await page.getByRole("menuitem", { name: "移入回收站", exact: true }).click();
  await expect(card).toHaveCount(0);
  await button(page, "打开回收站").click();
  const recycleCard = button(page, "打开文档：" + name);
  const toGrid = button(page, "切换为卡片视图");
  if (await toGrid.isVisible()) {
    await toGrid.click();
  }

  await expect(recycleCard).toContainText(changedHeading);
  await screenshot(page, info, "document-cover-recycle");
});

async function captureSourceButton(page, info, trigger, scene) {
  await screenshot(page, info, scene);
  const paint = await readControlPresentation(trigger, { textContrast: true });
  await observe(info, scene, paint);
  expect.soft(paint.contrast, scene).toBeGreaterThanOrEqual(4.5);
}

for (const colorScheme of ["dark", "light"]) {
  test(
    "[WB-DOCUMENT-09] 白板分区引用在白纸上可读，键盘可预览并返回 · " + colorScheme,
    async ({ page, studio }, info) => {
      const source = await studio.seedDocumentBoardSource();
      const label = "接收端校验流程";
      await studio.seedDocumentWork({
        title,
        blocks: [
          { id: "checks", kind: "heading", level: 1, text: "校验失败处理" },
          { id: "rule", kind: "text", markdown: rule },
          { id: "flow", kind: "reference", label, source },
        ],
      });
      await page.emulateMedia({ colorScheme });
      await page.goto(studio.url);
      await button(page, "打开文档：" + title).click();
      await expect(page.getByRole("main")).toHaveAttribute("data-document-theme", colorScheme);
      const trigger = button(page, "查看来源");
      await expect(trigger).toBeInViewport();
      const scene = "document-board-reference-" + colorScheme;
      await outline(page).hover();
      await captureSourceButton(page, info, trigger, scene);
      await trigger.hover();
      await captureSourceButton(page, info, trigger, scene + "-hover");
      await outline(page).hover();
      await trigger.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(trigger).toBeFocused();
      await captureSourceButton(page, info, trigger, scene + "-focus");
      await expect(trigger).toHaveCSS("outline-style", "solid");
      await expect(trigger).toHaveCSS("outline-width", "2px");
      await page.keyboard.press("Enter");
      const preview = page.getByRole("dialog", { name: label, exact: true });
      await expect(preview).toContainText("保存版 r" + source.revision);
      await expect(preview).toContainText("接收端设计白板");
      const image = preview.getByRole("img", { name: "报文校验分区", exact: true });
      await expect.poll(() => imageLoaded(image)).toBe(true);
      await screenshot(page, info, scene + "-preview");
      await page.keyboard.press("Escape");
      await expect(preview).toBeHidden();
      await expect(trigger).toBeFocused();
    },
  );

  test(
    "[WB-DOCUMENT-10] 编辑任务前置和验收摘要，重新打开后按任务读取 · " + colorScheme,
    async ({ page, studio }, info) => {
      const work = await studio.seedDocumentWork({
        title,
        blocks: [
          { id: "scope", kind: "heading", level: 1, text: "接收端实施任务" },
          { id: "rule", kind: "text", markdown: rule },
          {
            id: "T-06",
            kind: "task",
            title: "定义校验接口",
            markdown: "返回校验结果和下一帧位置。",
            relatedBlockIds: ["rule"],
          },
          {
            id: "T-07",
            kind: "task",
            title: taskTitle,
            markdown: "根据校验结果继续解析。",
            relatedBlockIds: ["rule"],
          },
        ],
      });
      await page.emulateMedia({ colorScheme });
      await page.goto(studio.url);
      await button(page, "打开文档：" + title).click();
      await expect(page.getByRole("main")).toHaveAttribute("data-document-theme", colorScheme);
      const task = page.getByRole("region", { name: "T-07", exact: true });
      await expect(task.getByRole("textbox", { name: "任务标题" })).toHaveValue(taskTitle);
      const scene = "document-task-handoff-" + colorScheme;
      await screenshot(page, info, scene + "-editor");
      const summary = task.getByRole("textbox", { name: "验收摘要", exact: true });
      await expect(summary).toBeEmpty();
      const acceptance = "连续输入坏帧和有效帧，只输出有效帧。";
      await task.getByText(/^前置任务/u).press("Space");
      await page.keyboard.press("Tab");
      await expect(task.getByRole("checkbox", { name: "无前置任务" })).toBeFocused();
      const dependency = task.getByRole("checkbox", { name: "T-06 定义校验接口" });
      await expect(dependency).toBeVisible();
      await dependency.check();
      await summary.fill(acceptance);
      await summary.press("Tab");
      const references = task.getByText("关联设计依据", { exact: true });
      const scope = task.getByRole("checkbox", { name: "接收端实施任务" });
      await expect(references).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(scope).toBeFocused();
      await expect(task.getByRole("checkbox", { name: rule })).toBeChecked();
      await expect(dependency).toBeChecked();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Space");
      await expect(scope).toBeHidden();
      await references.click();
      await expect(scope).toBeVisible();
      await references.click();
      await expect(scope).toBeHidden();
      await expect(page.getByText("已保存", { exact: true })).toBeVisible();
      await button(page, "返回工作台").click();
      await button(page, "打开文档：" + title).click();
      await expect(summary).toHaveValue(acceptance);
      await task.getByText(/^前置任务/u).click();
      await expect(dependency).toBeChecked();
      await screenshot(page, info, scene + "-saved");
      const prerequisite = page.getByRole("region", { name: "T-06", exact: true });
      await prerequisite.getByText(/^前置任务/u).click();
      await expect(
        prerequisite.getByRole("checkbox", { name: "T-07 " + taskTitle }),
      ).toBeDisabled();
      const { documentId } = work;
      const index = await studio.readDocumentContext({ documentId });
      await observe(info, scene + "-index", index);
      expect(exactMarkdown(index)).toContain(acceptance);
      const { tasks, revision } = index.structuredContent.data;
      expect(tasks).toMatchObject([
        { taskId: "T-06", title: "定义校验接口" },
        {
          taskId: "T-07",
          dependsOn: ["T-06"],
          acceptanceSummary: acceptance,
          read: { documentId, revision, taskId: "T-07" },
        },
      ]);
      expect(tasks[0]).not.toHaveProperty("dependsOn");
      expect(tasks[0]).not.toHaveProperty("acceptanceSummary");
      const context = await studio.readDocumentContext(tasks[1].read);
      const markdown = exactMarkdown(context);
      expect(markdown).toContain("T-06");
      expect(markdown).toContain(acceptance);
      expect(markdown).toContain(rule);
      expect(markdown).not.toContain("返回校验结果和下一帧位置。");
      await observe(info, scene + "-context", context);
    },
  );
}
