import { expect, holdNextDocumentSave, observe, screenshot, test } from "../support/studio.mjs";

const boardTitle = "文档导航与草稿恢复";
const documentId = "recovery-document";
const originalTitle = "文档原始标题";

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

function title(page) {
  return page.getByLabel("文档标题", { exact: true });
}

async function openDocument(page, studio) {
  const board = await studio.seedBasicBoard({
    title: boardTitle,
    objects: [
      {
        id: documentId,
        kind: "document",
        label: originalTitle,
        x: 70,
        y: 70,
        width: 980,
        height: 580,
        document: {
          schemaVersion: 1,
          blocks: [{ id: "recovery-body", type: "paragraph", props: {}, content: "草稿验收正文" }],
        },
      },
    ],
  });
  await page.goto(studio.url);
  await button(page, "打开白板：" + boardTitle).click();
  await expect(title(page)).toHaveText(originalTitle);

  return board;
}

async function enterEditor(page) {
  await button(page, "编辑文档").click();
  await expect(page.getByRole("textbox", { name: "", exact: true })).toBeVisible();
  await expect(title(page)).toBeEditable();
}

async function returnToWorkbench(page, studio) {
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: studio.workbenchTitle, exact: true }),
  ).toBeVisible();
}

test("[EDIT-DOC-RECOVERY-01] 浏览器后退前未发送的文档编辑可比较并恢复", async ({
  page,
  studio,
}, testInfo) => {
  const board = await openDocument(page, studio);
  const base = (await studio.readBoard(board)).revision;
  const authored = "后退前输入的新标题";
  await enterEditor(page);

  await test.step("改标题并立刻浏览器后退和前进", async () => {
    await title(page).fill(authored);
    await title(page).blur();
    await returnToWorkbench(page, studio);
    await page.goForward();
    await expect(title(page)).toHaveText(originalTitle);
    expect((await studio.readBoard(board)).revision).toBe(base);
  });

  await test.step("比较本机草稿并确认写入", async () => {
    await button(page, "本机草稿").click();
    await button(page, "文档草稿 · " + authored).click();
    await expect(
      page.getByRole("dialog", { name: "本机草稿" }).getByText(new RegExp("^" + authored, "u")),
    ).toContainText(authored);
    await screenshot(page, testInfo, "document-draft-after-browser-forward");
    await button(page, "应用已比较的草稿").click();
    await expect(page.getByText("草稿已保存到当前白板。", { exact: true })).toBeVisible();
    await button(page, "关闭本机草稿提示").click();
  });

  const saved = (await studio.readBoard(board)).revision;
  expect(saved).toBe(base + 1);
  await page.reload();
  await expect(title(page)).toHaveText(authored);
  await expect(button(page, "本机草稿")).toHaveCount(0);
  await observe(testInfo, "document-draft-versions", { base, saved });
  await screenshot(page, testInfo, "document-title-after-draft-recovery");
});

test("[EDIT-DOC-RECOVERY-02] 正文已落盘而回执未到时，浏览器重开自动确认原操作", async ({
  page,
  studio,
}, testInfo) => {
  const board = await openDocument(page, studio);
  const base = (await studio.readBoard(board)).revision;
  const authored = "已落盘但回执未到的新标题";
  const paused = await holdNextDocumentSave(page, studio, board);

  try {
    await test.step("让服务端实际保存，同时暂缓返回原写入回执", async () => {
      await enterEditor(page);
      await title(page).fill(authored);
      await paused.arrived;
      paused.allowApply();
      await paused.applied;
      expect((await studio.readBoard(board)).revision).toBe(base + 1);
      await screenshot(page, testInfo, "document-saving-with-delayed-receipt");
    });

    await returnToWorkbench(page, studio);
    paused.allowReply();
    await page.goForward();
    await expect(title(page)).toHaveText(authored);
    await expect(button(page, "本机草稿")).toHaveCount(0);
    expect(paused.commands()).toHaveLength(1);
    const saved = (await studio.readBoard(board)).revision;
    expect(saved).toBe(base + 1);
    await observe(testInfo, "document-original-receipt", {
      base,
      saved,
      writes: paused.commands().length,
    });
    await screenshot(page, testInfo, "document-original-save-confirmed-after-forward");
  } finally {
    paused.allowApply();
    paused.allowReply();
  }
});
