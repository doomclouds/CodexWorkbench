import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const cardHtml = readFileSync(new URL('../../dist/card/card.html', import.meta.url), 'utf8');
const initialTask = {
  taskId: 'card-task',
  title: '检查会话恢复与项目隔离',
  memberId: 'reviewer',
  memberName: '审查工程师',
  modelId: 'DeepSeek V3.2',
  status: 'running',
  phase: 'working',
  revision: 5,
  progressMessage: '成员正在处理',
  createdAt: Date.UTC(2026, 11, 19, 8, 0),
  updatedAt: Date.UTC(2026, 11, 19, 8, 1),
};

async function openCard(page, width, task = initialTask) {
  await page.setContent('<iframe title="任务卡片" style="border:0;display:block"></iframe>');
  await page.evaluate(
    ({ html, width, task }) => {
      const iframe = document.querySelector('iframe');
      iframe.width = String(width);
      iframe.height = '500';
      const calls = [];

      function send(message) {
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*');
      }

      window.teamsCardTest = {
        calls: () => calls,
        respond(result) {
          const request = calls.at(-1);
          send({ id: request.id, result });
        },
        theme(theme, variables) {
          send({
            method: 'ui/notifications/host-context-changed',
            params: { theme, ...(variables === undefined ? {} : { styles: { variables } }) },
          });
        },
        teardown() {
          send({ id: 'teardown', method: 'ui/resource-teardown', params: {} });
        },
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
              hostInfo: { name: 'Teams test host', version: '1.0.0' },
              hostCapabilities: { serverTools: {} },
              hostContext: { theme: 'light', displayMode: 'inline' },
            },
          });
        }
        if (message.method === 'ui/notifications/initialized') {
          send({
            method: 'ui/notifications/tool-result',
            params: {
              content: [],
              structuredContent: task,
              _meta: { cardToken: 'fixture-token' },
            },
          });
        }
        if (message.method === 'tools/call') {
          calls.push(message);
        }
        if (message.method === 'ui/notifications/size-changed') {
          iframe.height = String(message.params.height);
        }
      });
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.srcdoc = html.replace(
        '<head>',
        "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'\">",
      );
    },
    { html: cardHtml, width, task },
  );
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('.status')).toContainText('执行中');
  return frame;
}

async function expectProgressRequest(page, sequence, previousRevision) {
  await expect.poll(() => page.evaluate(() => window.teamsCardTest.calls().length)).toBe(sequence);
  const request = await page.evaluate(() => window.teamsCardTest.calls().at(-1).params);
  expect(request).toMatchObject({
    name: 'team_progress',
    arguments: {
      taskId: initialTask.taskId,
      cardToken: 'fixture-token',
      afterRevision: previousRevision,
    },
  });
}

async function respond(page, task) {
  await page.evaluate(
    (value) => window.teamsCardTest.respond({ content: [], structuredContent: value }),
    task,
  );
}

async function captureCard(frame, info, name) {
  const path = info.outputPath(name + '.png');
  await frame.locator('.card').screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

test('宿主内联卡片保持任务身份、键盘焦点、版本顺序并同步最终验收', async ({ page }, info) => {
  const frame = await openCard(page, 520);
  const details = frame.locator('details');
  const summary = frame.getByText('任务详情', { exact: true });
  await summary.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
  await expect(frame.getByText('执行模型')).toBeVisible();
  await captureCard(frame, info, '明色-展开');

  await expectProgressRequest(page, 1, 5);
  await respond(page, {
    ...initialTask,
    revision: 4,
    status: 'queued',
    phase: 'waiting_member',
    progressMessage: '旧版本',
  });
  await expectProgressRequest(page, 2, 5);
  await expect(frame.getByText('执行中', { exact: true })).toBeVisible();
  await expect(frame.getByText('旧版本')).toHaveCount(0);

  await page.evaluate(() =>
    window.teamsCardTest.respond({
      isError: true,
      content: [{ type: 'text', text: 'internal example error' }],
    }),
  );
  await expect(frame.getByText('连接暂不可用 · 显示最近一次已确认的状态')).toBeVisible();
  await expect(frame.getByText('成员正在处理')).toBeVisible();
  await captureCard(frame, info, '明色-失联');
  await expectProgressRequest(page, 3, 5);
  await respond(page, {
    ...initialTask,
    revision: 6,
    status: 'submitted',
    phase: 'awaiting_review',
    progressMessage: '等待主代理验收',
  });
  await expect(frame.getByText('待验收', { exact: true })).toBeVisible();
  await expect(frame.getByText('连接暂不可用', { exact: false })).toHaveCount(0);
  await expect(details).toHaveAttribute('open', '');
  await expect(summary).toBeFocused();

  await page.evaluate(() => {
    window.teamsCardTest.theme('dark', {
      '--color-background-primary': '#202020',
      '--color-text-primary': '#f2f2f2',
      '--color-text-secondary': '#c0c0c0',
    });
    document.querySelector('iframe').width = '270';
  });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(frame.locator('.card')).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(frame.locator('.card')).toHaveCSS('color', 'rgb(242, 242, 242)');
  await captureCard(frame, info, '暗色-窄窗-待验收');
  const fits = await frame
    .locator('html')
    .evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits).toBe(true);

  await expectProgressRequest(page, 4, 6);
  await respond(page, {
    ...initialTask,
    revision: 7,
    status: 'accepted',
    phase: 'finished',
    progressMessage: '验收通过',
    review: { summary: '项目与会话范围已复核', passed: 2, total: 2 },
  });
  await expect(frame.getByText('验收通过', { exact: true })).toBeVisible();
  await expect(frame.getByText('2 / 2 项通过')).toBeVisible();
  await expect(frame.getByText('项目与会话范围已复核')).toBeVisible();
  await summary.press('Space');
  await expect(details).not.toHaveAttribute('open', '');
  await summary.press('Space');
  await expect(details).toHaveAttribute('open', '');
  await captureCard(frame, info, '暗色-窄窗-验收通过');
  await page.waitForTimeout(3400);
  expect(await page.evaluate(() => window.teamsCardTest.calls().length)).toBe(4);
});

test('卡片不会接受另一个任务的状态并展示中断后的核对提示', async ({ page }, info) => {
  const frame = await openCard(page, 300);
  await expectProgressRequest(page, 1, 5);
  await respond(page, {
    ...initialTask,
    revision: 6,
    taskId: 'another-task',
    title: '其他项目任务',
  });
  await expect(frame.getByText('连接暂不可用', { exact: false })).toBeVisible();
  await expect(frame.getByText('其他项目任务')).toHaveCount(0);
  await expectProgressRequest(page, 2, 5);
  await respond(page, {
    ...initialTask,
    revision: 6,
    status: 'interrupted',
    phase: 'finished',
    progressMessage: '执行进程已退出，请核对现场',
    errorMessage: '执行进程已退出',
    memberName: undefined,
    modelId: undefined,
  });
  await expect(frame.getByText('已中断', { exact: true })).toBeVisible();
  await expect(frame.getByText('审查工程师', { exact: true })).toBeVisible();
  await expect(frame.locator('.model')).toHaveText('DeepSeek V3.2');
  await frame.getByText('任务详情', { exact: true }).click();
  await expect(frame.getByText('请先核对工作现场，再决定是否重新执行。')).toBeVisible();
  await captureCard(frame, info, '明色-中断');
});

test('宿主明确清空主题变量后恢复明色默认样式', async ({ page }, info) => {
  const frame = await openCard(page, 300);
  const card = frame.locator('.card');
  await page.evaluate(() => {
    window.teamsCardTest.theme('dark', {
      '--color-background-primary': '#202020',
      '--color-text-primary': '#f2f2f2',
    });
  });
  await expect(card).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(card).toHaveCSS('color', 'rgb(242, 242, 242)');
  await captureCard(frame, info, '宿主应用暗色变量');

  await page.evaluate(() => window.teamsCardTest.theme('light', {}));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await captureCard(frame, info, '宿主切回明色并撤回变量');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card).toHaveCSS('color', 'rgb(38, 38, 38)');
});

test('仅改变主题时保留宿主变量，替换样式时清理撤回变量', async ({ page }) => {
  const frame = await openCard(page, 300);
  const card = frame.locator('.card');
  const progress = frame.locator('.progress');
  await page.evaluate(() =>
    window.teamsCardTest.theme('dark', {
      '--color-background-primary': '#202020',
      '--color-text-primary': '#f2f2f2',
      '--color-text-secondary': '#c0c0c0',
    }),
  );
  await expect(card).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(card).toHaveCSS('color', 'rgb(242, 242, 242)');
  await expect(progress).toHaveCSS('color', 'rgb(192, 192, 192)');

  await page.evaluate(() => window.teamsCardTest.theme('light'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(card).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(card).toHaveCSS('color', 'rgb(242, 242, 242)');
  await expect(progress).toHaveCSS('color', 'rgb(192, 192, 192)');

  await page.evaluate(() =>
    window.teamsCardTest.theme('dark', { '--color-background-primary': '#1a1a1a' }),
  );
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(card).toHaveCSS('background-color', 'rgb(26, 26, 26)');
  await expect(card).toHaveCSS('color', 'rgb(238, 238, 238)');
  await expect(progress).toHaveCSS('color', 'rgb(176, 176, 176)');
});
