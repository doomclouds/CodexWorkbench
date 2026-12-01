import { expect, observe, screenshot, test, workbenchLinkProbe } from "../support/studio.mjs";

function shareButton(page) {
  return page.getByRole("button", { name: "分享", exact: true });
}

test("[TOPBAR-SHARE-06] 重启后分享端口被占用，释放并重试可恢复原邀请链接", async ({
  page,
  browser,
  studio,
}, testInfo) => {
  const probe = await workbenchLinkProbe({ page, browser, studio });
  const board = await studio.seedBasicBoard({ title: "分享监听恢复", objects: [] });
  const copy = page.getByRole("button", { name: "复制仅查看链接", exact: true });
  const retry = page.getByRole("button", { name: "重试分享监听", exact: true });
  try {
    await page.goto(board.url);
    await shareButton(page).click();
    await copy.click();
    await expect.poll(probe.copyCount).toBe(1);
    await expect(probe.checkpoint(board)).resolves.toMatchObject({
      scope: "local",
      sameAsFirst: true,
    });
    await studio.restart();
    await page.reload();
    await shareButton(page).click();
    await copy.click();
    await expect.poll(probe.copyCount).toBe(2);
    await expect(probe.checkpoint(board)).resolves.toMatchObject({
      scope: "local",
      sameAsFirst: true,
    });

    await probe.restartWithOccupiedGuestPort(board);
    await page.reload();
    await shareButton(page).click();
    await expect(page.getByText(/原分享端口被占用/u)).toBeVisible();
    await expect(copy).toBeDisabled();
    await expect(retry).toBeEnabled();
    await screenshot(page, testInfo, "sharing-port-in-use");
    await retry.click();
    await expect(page.getByText("暂时无法启动分享监听。", { exact: true })).toBeVisible();
    await expect(page.getByText(/原分享端口被占用/u)).toBeVisible();
    await expect(copy).toBeDisabled();

    await probe.releaseGuestPort();
    await retry.click();
    await expect(retry).toHaveCount(0);
    await expect(copy).toBeEnabled();
    await copy.click();
    await expect.poll(probe.copyCount).toBe(3);
    const checkpoint = await probe.checkpoint(board);
    expect(checkpoint).toMatchObject({ scope: "local", sameAsFirst: true });
    await observe(testInfo, "sharing-original-invitation-restored", checkpoint);
    await screenshot(page, testInfo, "sharing-original-invitation-restored");
    const visitor = await probe.openGuest(board);
    await expect(visitor.getByRole("heading", { name: board.title })).toBeVisible();
  } finally {
    await probe.close();
  }
});
