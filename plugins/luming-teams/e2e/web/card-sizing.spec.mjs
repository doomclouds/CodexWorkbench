import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const cardHtml = readFileSync(new URL('../../dist/card/card.html', import.meta.url), 'utf8');
const cardWidth = 736;

test.use({
  launchOptions: {
    args: ['--disable-features=OverlayScrollbar'],
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

function group(reviewSummary) {
  return {
    title: '鹿鸣团队可靠性审查',
    tasks: ['代码调查员', '质量审查员', '测试分析师', '方案质疑者'].map((memberName, index) => ({
      taskId: 'task-' + index,
      title: '核对任务生命周期与执行证据',
      memberId: 'member-' + index,
      memberName,
      status: 'accepted',
      phase: 'finished',
      revision: 4,
      progressMessage: '验收通过',
      modelName: 'DeepSeek V3.2',
      createdAt: 1700000000000,
      updatedAt: 1700000010000,
      review: { summary: reviewSummary, passed: 2, total: 2 },
    })),
  };
}

async function openCard(page, taskGroup, width = cardWidth) {
  await page.setContent('<iframe title="团队卡片" style="border:0;display:block"></iframe>');
  const scrollbarWidth = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'width:100px;height:20px;overflow:scroll';
    document.body.append(probe);
    const width = probe.offsetWidth - probe.clientWidth;
    probe.remove();

    return width;
  });
  expect(scrollbarWidth).toBeGreaterThan(0);
  await page.evaluate(
    ({ html, width, taskGroup }) => {
      const iframe = document.querySelector('iframe');
      iframe.width = String(width);
      iframe.height = '500';
      let requestedHeight = 500;
      let maxHeight = Infinity;
      let hold = false;

      function applyHeight() {
        iframe.height = String(Math.min(requestedHeight, maxHeight));
      }

      function send(message) {
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*');
      }

      window.teamsSizingHost = {
        hold() {
          hold = true;
        },
        release() {
          hold = false;
          applyHeight();
        },
        cap(height) {
          maxHeight = height;
          applyHeight();
        },
        requestedHeight: () => requestedHeight,
      };

      window.addEventListener('message', (event) => {
        if (event.source !== iframe.contentWindow) {
          return;
        }

        const message = event.data;
        if (message.method === 'ui/initialize') {
          send({
            id: message.id,
            result: {
              protocolVersion: message.params.protocolVersion,
              hostInfo: { name: 'Teams sizing test host', version: '1' },
              hostCapabilities: {},
              hostContext: { theme: 'light', displayMode: 'inline' },
            },
          });
        }
        if (message.method === 'ui/notifications/initialized') {
          send({
            method: 'ui/notifications/tool-result',
            params: { content: [], structuredContent: taskGroup },
          });
        }
        if (message.method === 'ui/notifications/size-changed') {
          requestedHeight = message.params.height;
          if (!hold) {
            applyHeight();
          }
        }
      });
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.srcdoc = html.replace(
        '<head>',
        "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">",
      );
    },
    { html: cardHtml, width, taskGroup },
  );

  const frame = page.frameLocator('iframe');
  const root = frame.locator('html');
  const card = frame.locator('.group-card');
  const members = card.locator('.group-member');
  await expect(members).toHaveCount(4);
  const geometry = () =>
    root.evaluate((html) => ({
      width: html.clientWidth,
      height: html.clientHeight,
      contentHeight: Math.ceil(html.querySelector('.group-card').getBoundingClientRect().height),
      scrollTop: html.scrollTop,
    }));
  await expect
    .poll(async () => (await geometry()).height === (await geometry()).contentHeight)
    .toBe(true);
  expect((await geometry()).width).toBe(width);

  return { frame, geometry, members, scrollbarWidth };
}

test('宿主延迟调整高度时，展开与收起期间卡片宽度保持稳定', async ({ page }) => {
  const { geometry, members } = await openCard(page, group('已复核项目与会话隔离。'));
  const collapsedHeight = (await geometry()).height;
  const summary = members.first().locator('summary');

  for (const expanded of [true, false, true]) {
    await page.evaluate(() => window.teamsSizingHost.hold());
    const frames = await summary.evaluate(async (element) => {
      element.click();
      const samples = [];
      for (let frame = 0; frame < 6; frame++) {
        await new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 0));
        });
        samples.push({
          width: document.documentElement.clientWidth,
          cardWidth: document.querySelector('.group-card').getBoundingClientRect().width,
        });
      }

      return samples;
    });
    const requestedHeight = await page.evaluate(() => window.teamsSizingHost.requestedHeight());
    expect(requestedHeight > collapsedHeight).toBe(expanded);
    expect(frames).toEqual(Array(6).fill({ width: cardWidth, cardWidth }));
    await page.evaluate(() => window.teamsSizingHost.release());
    await expect.poll(async () => (await geometry()).height).toBe(requestedHeight);
    expect((await geometry()).width).toBe(cardWidth);
  }
});

test('宿主限制高度后恢复原生滚动条并支持滚轮和键盘', async ({ page }) => {
  const review = Array.from({ length: 24 }, (_, i) => `第 ${i + 1} 项执行证据已经复核。`).join(
    '\n\n',
  );
  const { frame, geometry, members, scrollbarWidth } = await openCard(page, group(review));
  const cap = (await geometry()).height + 60;
  await page.evaluate((height) => window.teamsSizingHost.cap(height), cap);
  const summary = members.first().locator('summary');
  await summary.press('Enter');
  await expect.poll(async () => (await geometry()).height).toBe(cap);
  expect((await geometry()).contentHeight).toBeGreaterThan(cap);
  await expect.poll(async () => (await geometry()).width).toBe(cardWidth - scrollbarWidth);

  const iframe = await page.locator('iframe').boundingBox();
  await page.mouse.move(iframe.x + iframe.width / 2, iframe.y + iframe.height / 2);
  await page.mouse.wheel(0, 280);
  await expect.poll(async () => (await geometry()).scrollTop).toBeGreaterThan(0);
  await frame.locator('html').evaluate((html) => {
    html.scrollTop = 0;
  });
  await summary.focus();
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await geometry()).scrollTop).toBeGreaterThan(0);
  await summary.press('Enter');
  await expect.poll(async () => (await geometry()).width).toBe(cardWidth);
  await expect.poll(async () => (await geometry()).scrollTop).toBe(0);
});

test('窄窗恢复足够高度后消除滚动条引起的额外换行', async ({ page }) => {
  const width = 320;
  const review = '可靠性与执行证据已复核。该项任务涉及项目上下文、运行环境及成员验收。'.repeat(24);
  const { geometry, members, scrollbarWidth } = await openCard(page, group(review), width);
  const collapsedHeight = (await geometry()).height;
  await members.first().locator('summary').press('Enter');
  await expect
    .poll(async () => {
      const size = await geometry();
      return (
        size.width === width && size.height > collapsedHeight && size.height === size.contentHeight
      );
    })
    .toBe(true);
  const expandedHeight = (await geometry()).height;

  const cap = collapsedHeight + 40;
  await page.evaluate((height) => window.teamsSizingHost.cap(height), cap);
  await expect.poll(async () => (await geometry()).width).toBe(width - scrollbarWidth);
  expect((await geometry()).contentHeight).toBeGreaterThan(expandedHeight);

  await page.evaluate((height) => window.teamsSizingHost.cap(height), expandedHeight);
  await expect.poll(geometry).toEqual({
    width,
    height: expandedHeight,
    contentHeight: expandedHeight,
    scrollTop: 0,
  });
});
