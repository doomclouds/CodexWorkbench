import {
  expect,
  holdBoardTimerRequest,
  observe,
  observeBoardTimerFrames,
  screenshot,
  test,
} from "../support/studio.mjs";

test.use({ reducedMotion: "no-preference" });

const label = "共享计时器";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const timerPanel = (page) => page.getByRole("dialog", { name: label, exact: true });
const minute = (dialog) => dialog.getByRole("spinbutton", { name: "计时分钟", exact: true });

async function readFirstOpen(page, pending, testInfo, theme) {
  const trigger = button(page, label);
  const dialog = timerPanel(page);
  const pendingFrames = await observeBoardTimerFrames(page, async () => {
    await trigger.click();
    await screenshot(page, testInfo, "timer-before-room-snapshot-" + theme);
  });
  const cancelFrames = await observeBoardTimerFrames(page, async () => {
    await trigger.click();
    await expect(dialog).toBeHidden();
  });
  const readyFrames = await observeBoardTimerFrames(page, async () => {
    await trigger.click();
    pending.release();
    await expect(minute(dialog)).toHaveValue("05");
    await screenshot(page, testInfo, "timer-first-ready-" + theme);
  });

  return { pendingFrames, cancelFrames, readyFrames };
}

async function exerciseReadyTimer(page, studio, testInfo, theme) {
  const trigger = button(page, label);
  const dialog = timerPanel(page);
  await trigger.click();
  await expect(dialog).toBeHidden();
  const openFrames = await observeBoardTimerFrames(page, async () => {
    await trigger.click();
    await expect(minute(dialog)).toHaveValue("05");
  });
  const start = await holdBoardTimerRequest(page, studio, "command");
  const startFrames = await observeBoardTimerFrames(page, async () => {
    await button(dialog, "开始").click();
    await start.requested;
    await screenshot(page, testInfo, "timer-start-pending-" + theme);
    start.release();
    await expect(button(dialog, "暂停")).toBeEnabled();
  });
  await expect(dialog.getByLabel("剩余时间", { exact: true })).toHaveText("04:58");
  await screenshot(page, testInfo, "timer-running-0458-" + theme);
  const pauseFrames = await observeBoardTimerFrames(page, async () => {
    await button(dialog, "暂停").click();
    await expect(button(dialog, "继续")).toBeEnabled();
    await expect(minute(dialog)).toHaveValue("04");
    await screenshot(page, testInfo, "timer-paused-" + theme);
  });

  return { openFrames, startFrames, pauseFrames };
}

test("[EDIT-VIEW-06] 共享计时器首次打开直接显示计时面板，开始与暂停没有额外文字", async ({
  page,
  studio,
}, testInfo) => {
  for (const theme of ["dark", "light"]) {
    const [board] = await studio.seedBoards([{ title: "共享计时器 " + theme }]);
    await test.step(theme, async () => {
      await page.emulateMedia({ colorScheme: theme });
      const pending = await holdBoardTimerRequest(page, studio, "snapshot");
      await page.goto(board.url);
      await pending.requested;
      const first = await readFirstOpen(page, pending, testInfo, theme);
      const ready = await exerciseReadyTimer(page, studio, testInfo, theme);
      await observe(testInfo, "timer-paint-frames-" + theme, { first, ready });

      expect.soft(first.pendingFrames.some(({ busy }) => busy)).toBe(true);
      expect.soft(first.pendingFrames.filter(({ open }) => open)).toEqual([]);
      expect.soft(first.cancelFrames.at(-1)).toMatchObject({ open: false, busy: false });
      expect(ready.startFrames.flatMap(({ announcedStatuses }) => announcedStatuses)).toContain(
        "正在核对计时命令…",
      );
      const visible = [...Object.values(first), ...Object.values(ready)]
        .flat()
        .filter(({ open }) => open);
      expect(visible.length).toBeGreaterThan(4);
      expect.soft(visible.filter(({ digits }) => !/^\d{2}:\d{2}$/u.test(digits))).toEqual([]);
      expect.soft(visible.flatMap(({ visualStatuses }) => visualStatuses)).toEqual([]);
      expect([...new Set(visible.flatMap(({ textFill }) => textFill))]).toEqual([
        "rgba(0, 0, 0, 0)",
      ]);
    });
  }
});
