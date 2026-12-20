import {
  expect,
  htmlPageFrame,
  observe,
  openWorkbenchMcpHost,
  screenshot,
  test,
} from "../support/studio.mjs";

const title = "交付核对原型";
const previousNote = "迁移前留下的备注";
const source = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 24px; background: #eef2f8; color: #182a3c; font: 18px system-ui; }
  button { padding: 10px 14px; font: inherit; }
  section { margin: 115vh 0 0; min-height: 180px; background: white; padding: 20px; }
</style>
<h1>交付核对原型</h1>
<button type="button" id="execute">执行核对</button>
<section aria-label="结果预览" id="result" hidden>
  <h2 id="generated">动态结果已生成</h2>
  <p>输入已校验</p>
</section>
<script>
  document.getElementById('execute').addEventListener('click', () => {
    document.getElementById('result').hidden = false;
  });
</script>`;

function button(scope, name) {
  return scope.getByRole("button", { name, exact: true });
}

function attachment(attempt) {
  expect(attempt.params).toMatchObject({
    role: "user",
    _meta: { "openai/message": { target: "active", send: false } },
    content: [{ type: "text" }],
  });
  expect(attempt.params.content).toHaveLength(1);
  const [kind, json] = attempt.params.content[0].text.split("\n");
  expect(kind).toBe("鹿鸣 HTML 页面选区");
  return JSON.parse(json);
}

test("[WB-HTML-WORK-16] 同一网页元素换成另一笔订单后必须重选，旧备注不会改绑", async ({
  page,
  studio,
}, info) => {
  const name = "订单复核";
  await studio.seedHtmlPage({
    title: name,
    source: `<style>body{margin:48px;font:20px system-ui}button{font:inherit;padding:16px}</style>
      <h1>待处理订单</h1>
      <button id="order" data-studio-id="order-A">订单 A</button>
      <button id="next">下一笔</button>
      <script>
        const item = document.getElementById("order");
        document.getElementById("next").onclick = () => {
          item.dataset.studioId = "order-B";
          item.textContent = "订单 B";
        };
      </script>`,
  });
  const host = await openWorkbenchMcpHost(page, studio);
  const { frame } = host;
  await button(frame, "打开 HTML 页面：" + name).click();
  const html = htmlPageFrame(frame);
  const select = button(frame, "备注");
  const composer = frame.getByRole("dialog", { name: "附加页面内容", exact: true });
  const input = composer.getByRole("textbox", { name: "修改要求" });
  const submit = button(composer, "附加到草稿");
  const first = button(html, "订单 A");
  await expect(first).toBeVisible();
  const bounds = await first.boundingBox();
  const pick = () => page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await select.click();
  await pick();
  await expect(composer).toContainText("订单 A");
  await input.fill("标出应付金额");
  await input.press("Escape");
  await button(html, "下一笔").click();
  await expect(button(html, "订单 B")).toBeVisible();
  await select.click();
  await expect(input).toHaveValue("标出应付金额");
  await expect(composer).not.toContainText("正在重新定位");
  await screenshot(page, info, "html-order-reused");
  await expect(button(composer, "重新选择")).toBeVisible();
  await expect(submit).toBeDisabled();
  expect((await host.inspect()).attempts).toHaveLength(0);
  await button(composer, "重新选择").click();
  await pick();
  await expect(composer).toContainText("订单 B");
  await expect(input).toHaveValue("标出应付金额");
  await submit.click();
  await expect(composer).toBeHidden();
  const { attempts } = await host.inspect();
  expect(attempts).toHaveLength(1);
  expect(attachment(attempts[0]).targets[0].nodeId).toBe("order-B");
});

test("[WB-HTML-WORK-15] 备注定位无标识的首行、中间行和末行，忽略文本与注释节点", async ({
  page,
  studio,
}, info) => {
  const name = "核对清单";
  await studio.seedHtmlPage({
    title: name,
    source: `<main id="records">
      <p>条目 1</p>说明文字<p>条目 2</p><!-- 分隔 --><p>条目 3</p>
      <p>条目 4</p><p>条目 5</p>
    </main>`,
  });
  const host = await openWorkbenchMcpHost(page, studio);
  const { frame } = host;
  await button(frame, "打开 HTML 页面：" + name).click();
  const html = htmlPageFrame(frame);
  const composer = frame.getByRole("dialog", { name: "附加页面内容", exact: true });
  for (const index of [1, 3, 4, 5]) {
    const text = "条目 " + index;
    const row = html.getByText(text, { exact: true });
    await expect(row).toBeVisible();
    const bounds = await row.boundingBox();
    await button(frame, "备注").click();
    await page.mouse.click(bounds.x + 8, bounds.y + bounds.height / 2);
    await expect(composer).toContainText(text);
    await composer.getByRole("textbox", { name: "修改要求" }).fill("标记已核对");
    await button(composer, "附加到草稿").click();
    await expect(composer).toBeHidden();
    const { attempts } = await host.inspect();
    expect(attachment(attempts.at(-1)).targets).toEqual([
      expect.objectContaining({ selector: "#records > p:nth-child(" + index + ")", excerpt: text }),
    ]);
  }
  await screenshot(page, info, "html-context-unlabeled-rows");
});

test("[WB-HTML-WORK-14] HTML 点选与框选只附加 Codex 当前草稿，宿主拒绝后可原地重试", async ({
  page,
  studio,
}, info) => {
  const work = await studio.seedHtmlPage({ title, source, noteTexts: [previousNote] });
  const previousNotes = await studio.readHtmlPageNotes(work);
  expect(previousNotes).toHaveLength(1);
  await page.setViewportSize({ width: 1000, height: 760 });
  const host = await openWorkbenchMcpHost(page, studio);
  const { frame } = host;
  await button(frame, "打开 HTML 页面：" + title).click();
  const initial = await host.inspect();
  const html = htmlPageFrame(frame);
  const run = button(html, "执行核对");
  const select = button(frame, "备注");
  const hint = frame
    .getByRole("status")
    .filter({ hasText: /点击或拖动选择网页内容.*按 Esc 退出/u });
  const composer = frame.getByRole("dialog", { name: "附加页面内容", exact: true });
  const input = composer.getByRole("textbox", { name: "修改要求", exact: true });
  const submit = button(composer, "附加到草稿");
  const common = {
    pageId: work.id,
    title,
    revision: String(work.revision),
    read: { action: "source", pageId: work.id, revision: String(work.revision) },
  };

  await test.step("点选真实按钮，只有确认后才附加草稿", async () => {
    await expect(run).toBeVisible();
    const bounds = await run.boundingBox();
    await expect(select).toHaveAttribute("title", "添加备注");
    await expect(hint).toBeHidden();
    await select.click();
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(select).toHaveAttribute("title", "退出备注模式");
    await expect(hint).toBeInViewport({ ratio: 1 });
    expect((await hint.boundingBox()).y).toBeGreaterThan(page.viewportSize().height * 0.8);
    await screenshot(page, info, "html-note-hint");
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(composer).toContainText("执行核对");
    await expect(input).toBeFocused();
    await expect(hint).toBeHidden();
    await expect(input).toHaveAttribute("placeholder", "输入修改要求…");
    await expect(composer).toHaveAttribute("data-placement", "bottom");
    const surface = frame.getByRole("button", {
      name: "点击或拖动框选内容，按 Enter 选择整个画面",
      exact: true,
    });
    const area = await surface.boundingBox();
    const bubble = await composer.boundingBox();
    expect(area).toMatchObject({ x: 0, y: 48, width: 1000 });
    expect(bubble.x).toBeGreaterThanOrEqual(8);
    expect(bubble.y).toBeGreaterThanOrEqual(area.y);
    expect(bubble.height).toBeLessThanOrEqual(48);
    expect(bubble.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
    expect(bubble.y - bounds.y - bounds.height).toBeLessThanOrEqual(16);
    expect(bubble.x).toBeLessThanOrEqual(bounds.x + bounds.width / 2);
    expect(bubble.x + bubble.width).toBeGreaterThanOrEqual(bounds.x + bounds.width / 2);
    await expect(submit).toHaveText("");
    await expect(submit).toHaveAttribute("title", "附加到草稿");
    await expect(submit).toBeDisabled();
    await expect(html.getByText("动态结果已生成", { exact: true })).toBeHidden();
    await input.fill("把按钮文案改成开始核对");
    expect((await host.inspect()).attempts).toEqual([]);
    await screenshot(page, info, "html-context-host-point");
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: viewport.height });
    await expect
      .poll(async () => {
        const narrow = await composer.boundingBox();
        const content = await surface.boundingBox();
        return (
          narrow.x >= 8 &&
          narrow.x + narrow.width <= 312 &&
          narrow.y >= content.y &&
          narrow.y + narrow.height <= content.y + content.height - 8
        );
      })
      .toBe(true);
    await expect(input).toHaveValue("把按钮文案改成开始核对");
    await expect(submit).toBeInViewport({ ratio: 1 });
    await input.press("Escape");
    await expect(composer).toHaveCount(0);
    await expect(select).toBeFocused();
    await expect(select).toHaveAttribute("aria-pressed", "false");
    expect((await host.inspect()).attempts).toEqual([]);
    await page.setViewportSize(viewport);
    await select.click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("把按钮文案改成开始核对");
    await expect(composer).toContainText("执行核对");
    await submit.click();
    await expect(composer).toBeHidden();
    await expect(select).toHaveAttribute("aria-pressed", "false");
    await expect(select).toHaveAttribute("title", "添加备注");
    await expect(
      frame.getByRole("status").filter({ hasText: "已附加到 Codex 草稿。" }),
    ).toBeVisible();
    const { attempts } = await host.inspect();
    expect(attempts).toHaveLength(1);
    expect(attempts[0].accepted).toBe(true);
    expect(attachment(attempts[0])).toMatchObject({
      ...common,
      text: "把按钮文案改成开始核对",
      scroll: { x: 0, y: 0 },
      targets: [
        expect.objectContaining({ tag: "button", selector: "#execute", excerpt: "执行核对" }),
      ],
    });
  });

  await test.step("滚动后框选脚本生成的内容，宿主拒绝后保持现场并重试", async () => {
    await run.click();
    const result = html.getByRole("heading", { name: "动态结果已生成", exact: true });
    await result.scrollIntoViewIfNeeded();
    const bounds = await result.boundingBox();
    await select.click();
    await page.mouse.move(bounds.x + 3, bounds.y + 3);
    await page.mouse.down();
    try {
      await page.mouse.move(bounds.x + 125, bounds.y + bounds.height - 3, { steps: 8 });
    } finally {
      await page.mouse.up();
    }
    await expect(composer).toContainText("动态结果已生成");
    await expect(composer).toBeInViewport({ ratio: 1 });
    const rangeBubble = await composer.boundingBox();
    const releaseX = bounds.x + 125;
    expect(rangeBubble.x).toBeLessThanOrEqual(releaseX);
    expect(rangeBubble.x + rangeBubble.width).toBeGreaterThanOrEqual(releaseX);
    const text = "把动态结果提示改得更明确，保留当前校验状态";
    await input.fill(text);
    await host.rejectNext();
    await submit.click();
    await expect(composer.getByText(/宿主尚未确认已附加/u)).toBeVisible();
    await expect(input).toHaveValue(text);
    await expect(composer).toContainText("动态结果已生成");
    await screenshot(page, info, "html-context-host-rejected");
    await submit.click();
    await expect(composer).toBeHidden();
    await expect(select).toHaveAttribute("aria-pressed", "false");
    const { attempts, contexts, requests } = await host.inspect();
    expect(attempts.map(({ accepted }) => accepted)).toEqual([true, false, true]);
    expect(contexts).toEqual(initial.contexts);
    const draft = attachment(attempts[2]);
    expect(attachment(attempts[1])).toEqual(draft);
    expect(draft).toMatchObject({
      ...common,
      text,
      viewport: { width: expect.any(Number), height: expect.any(Number) },
      targets: expect.arrayContaining([
        expect.objectContaining({ tag: "h2", selector: "#generated", excerpt: "动态结果已生成" }),
      ]),
    });
    expect(draft.scroll.y).toBeGreaterThan(100);
    expect(draft.area.width).toBeGreaterThan(0);
    expect(draft.area.height).toBeGreaterThan(0);
    expect(
      requests.filter(({ method }) => /^(CreateHtmlPageNote|SaveHtmlPage)$/u.test(method)),
    ).toEqual([]);
    expect(await studio.readHtmlPageNotes(work)).toEqual(previousNotes);
    await expect(button(frame, "备注列表")).toHaveCount(0);
    await expect(frame.getByText("我", { exact: true })).toHaveCount(0);
    await expect(frame.getByText(previousNote, { exact: true })).toHaveCount(0);
    await observe(info, "html-context-simulated-host", { attempts, contexts, requests });
    await screenshot(page, info, "html-context-host-accepted");
  });
});
