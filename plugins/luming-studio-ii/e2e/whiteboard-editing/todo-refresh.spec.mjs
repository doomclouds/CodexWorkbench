import {
  expect,
  holdNextTodoRefresh,
  holdObjectPayloads,
  observe,
  observeTodoCheckbox,
  readTodoSavePaint,
  screenshot,
  test,
} from "../support/studio.mjs";

const objectId = "todo-refresh";
const title = "会签清单";
const task = "复核配图";

for (const { caseId, action, checked } of [
  { caseId: "10", action: "勾选", checked: true },
  { caseId: "11", action: "取消勾选", checked: false },
]) {
  test(`[EDIT-TODO-${caseId}] ${action}后的正文刷新保留复选框和预览`, async ({
    page,
    studio,
  }, testInfo) => {
    const board = await studio.seedBasicBoard({
      title: "待办正文刷新验收",
      objects: [
        {
          id: objectId,
          kind: "todo",
          label: title,
          x: 130,
          y: 105,
          width: 360,
          height: 302,
          items: [
            { id: "scope", text: "检查范围", checked: true },
            { id: "review", text: task, checked: !checked },
            { id: "notes", text: "准备说明", checked: false },
          ],
        },
      ],
    });
    const viewer = await page.context().newPage();
    await viewer.goto(board.url);
    const viewerTask = viewer.getByText(task, { exact: true });
    await expect(viewerTask).toBeVisible();

    await page.goto(board.url);
    const card = page.getByRole("region", { name: title, exact: true });
    await expect(card.getByText(task, { exact: true })).toBeVisible();
    await card.click({ position: { x: 160, y: 200 } });
    const checkbox = card.getByRole("checkbox", { name: "完成任务：" + task, exact: true });
    await expect(checkbox).toBeChecked({ checked: !checked });
    const before = await screenshot(page, testInfo, "todo-editor-before-toggle");
    const beforePaint = await readTodoSavePaint(card, before);
    expect(Object.values(beforePaint).every(Boolean)).toBe(true);

    const gate = await holdNextTodoRefresh(page, studio, { boardId: board.id, objectId });
    const viewerRead = await holdObjectPayloads(viewer, studio);
    const stopObserving = await observeTodoCheckbox(checkbox);
    let changes;
    let during;
    let duringPaint;
    try {
      await checkbox.click();
      await gate.saved;
      await Promise.all([gate.refreshing, viewerRead.requested]);
      const saved = (await studio.readBoard(board)).objects.find(
        (object) => object.id === objectId,
      );
      expect(saved.items[1].checked).toBe(checked);
      const pending = await screenshot(page, testInfo, "todo-editor-during-content-refresh");
      duringPaint = await readTodoSavePaint(card, pending);
      await observe(testInfo, "todo-save-paint", { before: beforePaint, during: duringPaint });
      await screenshot(viewer, testInfo, "todo-viewer-during-content-refresh");
      during = {
        checkboxCount: await checkbox.count(),
        viewerTaskVisible: await viewerTask.isVisible(),
        viewerShowsLoading: await viewer
          .getByText("任务清单正文尚未加载", { exact: true })
          .isVisible(),
      };
      await observe(testInfo, "todo-during-content-refresh", during);
      changes = await stopObserving();
      await observe(testInfo, "todo-checkbox-frame-states", changes);
    } finally {
      gate.release();
      viewerRead.release();
    }

    await gate.waitForReply();
    await expect(viewer.getByText(`${checked ? 2 : 1}/3 完成`, { exact: true })).toBeVisible();
    await screenshot(page, testInfo, "todo-editor-after-content-refresh");
    expect(during).toEqual({
      checkboxCount: 1,
      viewerTaskVisible: true,
      viewerShowsLoading: false,
    });
    expect(changes.map(({ state }) => state)).toEqual(
      checked ? ["unchecked", "checked"] : ["checked", "unchecked"],
    );
    expect(duringPaint).toEqual(beforePaint);
    await expect(checkbox).toBeChecked({ checked });
    await expect(checkbox).toBeEnabled();
  });
}
