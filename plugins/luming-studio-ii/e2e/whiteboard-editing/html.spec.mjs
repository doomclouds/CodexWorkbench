import { embedFrame, expect, observe, readCanvas, screenshot, test } from "../support/studio.mjs";

const originalTitle = "离线互动样板";
const originalId = "offline-embed";
const originalHeading = "离线互动计数";
const counterSource = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 16px; font-family: sans-serif; }
  #scroll { height: 100px; overflow: auto; border: 1px solid #999; }
  #pad { height: 350px; }
</style>
<h1>${originalHeading}</h1>
<button id="increment">增加次数</button>
<p id="count" aria-live="polite">次数：0</p>
<div id="scroll" role="region" aria-label="内部滚动内容" tabindex="0">
  <p>滚动起点</p><div id="pad"></div><p>滚动终点</p>
</div>
<p id="scroll-state">尚未滚动</p>
<p role="alert" id="save-error"></p>
<script>
  const count = document.getElementById('count');
  const subscription = (value) => { count.textContent = '次数：' + (value?.clicks ?? 0); };
  subscription(studioEmbed.load());
  studioEmbed.onLoad(subscription);
  document.getElementById('increment').addEventListener('click', () => {
    const next = { clicks: (studioEmbed.load()?.clicks ?? 0) + 1 };
    studioEmbed.save(next);
    subscription(studioEmbed.load());
  });
  document.getElementById('scroll').addEventListener('scroll', (event) => {
    document.getElementById('scroll-state').textContent = event.target.scrollTop > 0
      ? '已内部滚动'
      : '尚未滚动';
  });
  window.addEventListener('studio-embed-error', () => {
    document.getElementById('save-error').textContent = '样板保存失败';
  });
</script>`;

async function savedEmbed(studio, board) {
  return (await studio.readBoard(board)).objects.find(({ id }) => id === originalId);
}

test("[EDIT-HTML-04] 沙箱内按钮与独立滚动工作，互动状态保存后可重开", async ({
  page,
  studio,
}, testInfo) => {
  const board = await studio.seedBasicBoard({
    title: "初代 HTML 交互状态",
    objects: [
      {
        id: originalId,
        kind: "html",
        label: originalTitle,
        html: counterSource,
        x: 130,
        y: 110,
        width: 550,
        height: 390,
      },
    ],
  });
  await page.goto(board.url);
  await expect
    .poll(async () => (await readCanvas(page, studio)).objects.some(({ id }) => id === originalId))
    .toBe(true);
  const { objects } = await readCanvas(page, studio);
  const box = objects.find(({ id }) => id === originalId).box;
  await page.mouse.click(box.x + 24, box.y + 9);
  const frame = embedFrame(page, originalTitle);
  await expect(frame.getByRole("heading", { name: originalHeading, exact: true })).toBeVisible();
  await frame.getByRole("button", { name: "增加次数", exact: true }).click();
  await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
  const scroller = frame.getByRole("region", { name: "内部滚动内容", exact: true });
  const camera = await readCanvas(page, studio);
  await scroller.hover();
  await page.mouse.wheel(0, 800);
  await expect(frame.getByText("已内部滚动", { exact: true })).toBeVisible();
  expect(await readCanvas(page, studio)).toMatchObject({ pan: camera.pan, zoom: camera.zoom });
  await screenshot(page, testInfo, "html-native-scroll-and-state");
  await expect
    .poll(() => savedEmbed(studio, board))
    .toMatchObject({
      state: { clicks: 1 },
    });
  await studio.restart();
  await page.reload();
  await expect(frame.getByText("次数：1", { exact: true })).toBeVisible();
  await screenshot(page, testInfo, "embedded-state-after-refresh");
  await observe(testInfo, "html-frame", {
    buttonRan: true,
    independentScroll: true,
    statePersisted: true,
  });
});
