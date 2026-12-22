import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const cardHtml = readFileSync(new URL('../../dist/card/card.html', import.meta.url), 'utf8');
const initialTask = {
  taskId: 'card-task',
  title: '检查会话恢复与项目隔离',
  memberId: 'reviewer',
  memberName: '审查工程师',
  avatar: 'whale',
  modelId: 'deepseek/deepseek-v3.2',
  modelName: 'DeepSeek V3.2',
  dispatched: true,
  status: 'running',
  phase: 'working',
  revision: 5,
  progressMessage: '成员正在处理',
  createdAt: Date.UTC(2026, 11, 19, 8, 0),
  updatedAt: Date.UTC(2026, 11, 19, 8, 1),
};

const stateExamples = [
  {
    status: 'queued',
    label: '排队中',
    dispatched: false,
    phase: 'waiting_member',
    progressMessage: '等待成员会话空闲',
    steps: ['queued', 'pending', 'pending'],
  },
  {
    status: 'running',
    label: '执行中',
    dispatched: true,
    phase: 'working',
    progressMessage: '成员正在检查项目会话',
    steps: ['done', 'active', 'pending'],
  },
  {
    status: 'submitted',
    label: '待验收',
    dispatched: true,
    phase: 'awaiting_review',
    progressMessage: '等待主代理验收',
    steps: ['done', 'done', 'awaiting'],
  },
  {
    status: 'accepted',
    label: '验收通过',
    dispatched: true,
    phase: 'finished',
    review: { summary: '项目与会话隔离均已复核', passed: 2, total: 2 },
    steps: ['done', 'done', 'done'],
  },
  {
    status: 'rejected',
    label: '验收未通过',
    dispatched: true,
    phase: 'finished',
    review: { summary: '会话恢复缺少跨项目隔离证据', passed: 1, total: 2 },
    steps: ['done', 'done', 'rejected'],
  },
  {
    status: 'failed',
    label: '执行失败',
    dispatched: false,
    phase: 'finished',
    progressMessage: '准备任务失败，请检查会话配置',
    errorMessage: '提供方握手失败',
    steps: ['failed', 'pending', 'pending'],
  },
  {
    status: 'cancelled',
    label: '已取消',
    dispatched: true,
    phase: 'finished',
    progressMessage: '提供方已确认取消',
    steps: ['done', 'cancelled', 'pending'],
  },
  {
    status: 'interrupted',
    label: '已中断',
    dispatched: true,
    phase: 'finished',
    progressMessage: '执行进程已退出，请核对现场',
    steps: ['done', 'interrupted', 'pending'],
  },
];

const cardColors = {
  light: {
    muted: 'rgb(100, 99, 93)',
    link: 'rgb(37, 70, 207)',
    success: 'rgb(23, 112, 82)',
    warning: 'rgb(137, 80, 11)',
    danger: 'rgb(179, 42, 49)',
    text: 'rgb(25, 24, 18)',
  },
  dark: {
    muted: 'rgb(184, 184, 182)',
    link: 'rgb(167, 182, 255)',
    success: 'rgb(131, 220, 182)',
    warning: 'rgb(255, 192, 117)',
    danger: 'rgb(255, 151, 156)',
    text: 'rgb(241, 241, 239)',
  },
};

async function expectMilestoneHierarchy(frame, example, theme) {
  const colors = cardColors[theme];
  const statusTone = {
    queued: 'muted',
    running: 'link',
    submitted: 'warning',
    accepted: 'success',
    rejected: 'danger',
    failed: 'danger',
    cancelled: 'muted',
    interrupted: 'warning',
  };
  const stepTone = {
    pending: 'muted',
    queued: 'muted',
    done: 'muted',
    active: 'link',
    awaiting: 'warning',
    rejected: 'danger',
    failed: 'danger',
    cancelled: 'muted',
    interrupted: 'warning',
  };
  const markers = frame.locator('.milestones li');
  await expect(frame.locator('.status .teams-ui-status')).toHaveCSS(
    'color',
    colors[statusTone[example.status]],
  );
  await expect(frame.locator('.status .teams-ui-status')).toHaveCSS('font-weight', '600');
  for (const [index, step] of example.steps.entries()) {
    const marker = markers.nth(index).locator('.milestone');
    await expect(marker).toHaveCSS('color', colors[stepTone[step]]);
    if (step === 'done' || step === 'pending') {
      await expect(marker.locator('svg')).toHaveCSS(
        'fill',
        step === 'done' ? colors.muted : 'none',
      );
      await expect(marker).toHaveCSS('font-weight', '400');
    } else {
      await expect(marker).toHaveCSS('font-weight', '600');
    }
  }
}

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
              _meta: task.tasks ? { groupToken: 'fixture-token' } : { cardToken: 'fixture-token' },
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
        "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">",
      );
    },
    { html: cardHtml, width, task },
  );
  const frame = page.frameLocator('iframe');
  if (task.tasks) {
    await expect(frame.locator('.group-member')).toHaveCount(task.tasks.length);
  } else {
    if (task.status === 'queued') {
      await expect(frame.locator('.status')).toHaveText('正在同步');
      await expectProgressRequest(page, 1, task.revision);
      await respond(page, task);
    }

    await expect(frame.locator('.status')).toHaveText(
      stateExamples.find((example) => example.status === task.status).label,
    );
  }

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

test('多人卡片在执行期间汇总中断并完整展示一次失败原因', async ({ page }, info) => {
  const now = Date.now();
  const tasks = Array.from({ length: 4 }, (_, index) => ({
    ...initialTask,
    taskId: 'group-task-' + index,
    memberId: 'group-member-' + index,
    memberName: '审查员 ' + (index + 1),
    createdAt: now - 250000,
    startedAt: now - 230000,
    updatedAt: now - 160000,
    ...(index >= 2
      ? { status: 'accepted', phase: 'finished', submittedAt: now - 10000, finishedAt: now }
      : {}),
    events: [{ sequence: 1, kind: 'analysis', at: now - 160000, message: '核对现场记录' }],
  }));
  const frame = await openCard(page, 270, { title: '四位成员协作验证', tasks });
  const groupCount = frame.locator('.group-count');
  const row = frame.locator('.group-member').nth(1);
  const summary = row.locator('summary');
  const timeline = row.getByRole('list', { name: '执行时间线' });
  await expect(groupCount).toHaveText('4 位成员 · 2 人执行中');
  await page.evaluate(() => window.teamsCardTest.theme('dark'));
  await summary.press('Enter');
  await expect(row.locator('.task-recent')).toContainText('核对现场记录');
  await expect(timeline).toContainText('核对现场记录');

  await expect.poll(() => page.evaluate(() => window.teamsCardTest.calls().length)).toBe(1);
  const at = Date.now();
  const reason = '已达到任务总时限（0.8 秒），未能确认执行结果，请先检查现场';
  await respond(page, {
    updates: [
      {
        ...tasks[1],
        revision: 6,
        status: 'interrupted',
        phase: 'finished',
        updatedAt: at,
        finishedAt: at,
        progressMessage: reason,
        errorMessage: reason,
        events: [...tasks[1].events, { sequence: 2, kind: 'interrupted', at, message: reason }],
      },
    ],
  });
  await expect(row.locator('.group-status')).toHaveText('已中断');
  await expect(groupCount).toHaveText('4 位成员 · 1 人执行中 · 1 人中断');
  await expect(summary).toBeFocused();
  await expect(row.locator('.review-note')).toHaveText(reason);
  await expect(row.getByText(reason, { exact: true })).toHaveCount(1);
  await expect(row.getByText('请先核对工作现场，再决定是否重新执行。')).toBeVisible();
  await expect(timeline).toContainText('核对现场记录');
  const terminal = timeline.locator('li[data-kind="interrupted"]');
  await expect(terminal.locator('p')).toHaveText('已中断');
  await expect(terminal.locator('time')).toHaveAttribute('datetime', new Date(at).toISOString());
  await captureCard(frame, info, '窄窗-执行中和中断');

  await page.evaluate(() => {
    document.querySelector('iframe').width = '680';
    window.teamsCardTest.theme('light');
  });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(timeline).toBeVisible();
  await expect(summary).toBeFocused();
  await captureCard(frame, info, '宽窗-执行中和中断');

  await expect.poll(() => page.evaluate(() => window.teamsCardTest.calls().length)).toBe(2);
  await respond(page, {
    updates: [
      {
        ...tasks[0],
        revision: 6,
        status: 'accepted',
        phase: 'finished',
        updatedAt: at,
        submittedAt: at,
        finishedAt: at,
      },
    ],
  });
  await expect(groupCount).toHaveText('4 位成员 · 3 人通过 · 1 人中断');
});

test('多人卡片保留不同的失败事件、相同文案的普通活动及无时间线的失败时间', async ({ page }) => {
  const at = initialTask.updatedAt;
  const reason = '无法确认工作现场';
  const failure = {
    ...initialTask,
    status: 'interrupted',
    phase: 'finished',
    finishedAt: at,
    errorMessage: reason,
    progressMessage: reason,
  };
  const frame = await openCard(page, 270, {
    title: '检查不同类型的失败记录',
    tasks: [
      {
        ...failure,
        events: [{ sequence: 1, kind: 'interrupted', at, message: '任务连接中断' }],
      },
      {
        ...failure,
        taskId: 'ordinary-task',
        memberId: 'ordinary-member',
        events: [{ sequence: 1, kind: 'analysis', at, message: reason }],
      },
      {
        ...failure,
        taskId: 'without-event',
        memberId: 'without-event-member',
        status: 'failed',
      },
    ],
  });
  const rows = frame.locator('.group-member');
  for (const row of await rows.all()) {
    await row.locator('summary').press('Enter');
    await expect(row.locator('.review-note')).toHaveText(reason);
  }
  await expect(rows.nth(0).locator('.task-recent')).toContainText('任务连接中断');
  await expect(rows.nth(0).locator('.teams-task-timeline p')).toHaveText('任务连接中断');
  await expect(rows.nth(1).locator('.task-recent')).toContainText(reason);
  await expect(rows.nth(1).locator('.teams-task-timeline p')).toHaveText(reason);
  await expect(rows.nth(2).getByText(reason, { exact: true })).toHaveCount(1);
  await expect(rows.nth(2).locator('.task-recent-message')).toHaveText('执行失败');
  await expect(rows.nth(2).locator('.task-recent-time')).toBeVisible();
});

test('执行阶段变化由独立的状态区域播报并保留详情焦点', async ({ page }) => {
  const frame = await openCard(page, 520);
  const progress = frame.getByRole('status').filter({ hasText: '成员正在处理' });
  await expect(progress).toHaveCount(1);
  await expect(progress).toBeVisible();
  const summary = frame.locator('summary');
  await summary.press('Enter');
  await expect(summary).toBeFocused();
  await expect(frame.locator('details')).toHaveAttribute('open', '');

  await expectProgressRequest(page, 1, 5);
  await respond(page, {
    ...initialTask,
    revision: 6,
    phase: 'tool_call',
    progressMessage: '正在逐条检查执行反馈',
  });
  const changed = frame.getByRole('status').filter({ hasText: '正在逐条检查执行反馈' });
  await expect(changed).toBeVisible();
  await expect(frame.locator('.status')).toHaveText('执行中');
  await expect(summary).toBeFocused();
  await expect(frame.locator('details')).toHaveAttribute('open', '');
});

test('宿主内联卡片保持任务身份、键盘焦点、版本顺序并同步最终验收', async ({ page }, info) => {
  const frame = await openCard(page, 520);
  const details = frame.locator('details');
  const summary = frame.locator('summary');
  await summary.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
  await expect(frame.getByText('创建时间')).toBeVisible();
  await expect(frame.getByRole('heading', { name: initialTask.title })).toBeVisible();
  await expect(frame.locator('.card-avatar img')).toBeVisible();
  await expect(frame.locator('.card-avatar img')).toHaveJSProperty('complete', true);
  expect(await frame.locator('.card-avatar img').evaluate((image) => image.naturalWidth > 0)).toBe(
    true,
  );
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
  const connection = frame
    .getByRole('status')
    .filter({ hasText: '连接暂不可用，显示上次确认的状态' });
  await expect(connection).toBeVisible();
  await expect(connection).toHaveCSS('color', cardColors.light.warning);
  await expect(frame.locator('.status')).toHaveText('执行中');
  await expect(frame.getByText('成员正在处理')).toBeVisible();
  await captureCard(frame, info, '明色-失联');
  await page.evaluate(() => {
    window.teamsCardTest.theme('dark');
    document.querySelector('iframe').width = '270';
  });
  await expect(connection).toHaveCSS('color', cardColors.dark.warning);
  await expect(frame.locator('.status')).toHaveText('执行中');
  await expect(frame.getByText('成员正在处理')).toBeVisible();
  await expect(frame.locator('.milestones')).toBeVisible();
  await captureCard(frame, info, '暗色-窄窗-失联');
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
  await expect(frame.locator('.detail-content').getByText('项目与会话范围已复核')).toBeVisible();
  await summary.press('Space');
  await expect(details).not.toHaveAttribute('open', '');
  await summary.press('Space');
  await expect(details).toHaveAttribute('open', '');
  await captureCard(frame, info, '暗色-窄窗-验收通过');
  await page.waitForTimeout(3400);
  expect(await page.evaluate(() => window.teamsCardTest.calls().length)).toBe(4);
});

test('270 px 待验收卡片折叠失联时保留进度，恢复后可展开验收结论', async ({ page }, info) => {
  const submitted = stateExamples.find((example) => example.status === 'submitted');
  const frame = await openCard(page, 270, { ...initialTask, ...submitted });
  const details = frame.locator('details');
  const warning = frame.getByText('连接暂不可用，显示上次确认的状态');
  await page.evaluate(() => window.teamsCardTest.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');

  await expectProgressRequest(page, 1, initialTask.revision);
  await page.evaluate(() => window.teamsCardTest.respond({ isError: true, content: [] }));
  await expect(warning).toBeVisible();
  await expect(details).not.toHaveAttribute('open', '');
  await expect(frame.locator('.status')).toHaveText('待验收');
  await expect(frame.locator('.milestones li')).toHaveText(['委派', '交付', '验收']);
  await captureCard(frame, info, '暗色-待验收-折叠失联');
  const progress = frame.locator('.progress');
  await expect(progress).toHaveText('等待主代理验收');
  expect(
    await progress.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return (
        range.getBoundingClientRect().height <= parseFloat(getComputedStyle(element).lineHeight)
      );
    }),
  ).toBe(true);

  await expectProgressRequest(page, 2, initialTask.revision);
  const accepted = stateExamples.find((example) => example.status === 'accepted');
  await respond(page, { ...initialTask, ...accepted, revision: initialTask.revision + 1 });
  await expect(frame.locator('.status')).toHaveText('验收通过');
  await expect(warning).toHaveCount(0);
  await expect(progress).toContainText('2 / 2 项通过');
  await expect(progress.getByText(accepted.review.summary)).toBeVisible();
  await expect(details).not.toHaveAttribute('open', '');
  await expect(frame.locator('button, input, textarea, select')).toHaveCount(0);
  await frame.locator('summary').press('Enter');
  await expect(details.getByText(accepted.review.summary)).toBeVisible();
  await captureCard(frame, info, '暗色-连接恢复-展开验收结论');
});

test('待验收进度保留完整业务反馈', async ({ page }) => {
  const submitted = stateExamples.find((example) => example.status === 'submitted');
  const message = submitted.progressMessage + '，请核对两个项目的隔离结果';
  const frame = await openCard(page, 270, {
    ...initialTask,
    ...submitted,
    progressMessage: message,
  });
  await expect(frame.locator('.status')).toHaveText('待验收');
  await expect(frame.locator('.progress')).toHaveText(message);
});

test('长职位跨越 360 px 时头像紧邻首行，换行模型与职位对齐', async ({ page }, info) => {
  const task = {
    ...initialTask,
    ...stateExamples.find((example) => example.status === 'rejected'),
    title: '检查重复委派时的任务身份与项目级权限隔离',
    memberName: '跨平台桌面应用无障碍及视觉一致性复核工程师',
  };
  const frame = await openCard(page, 359, task);
  await expect(frame.locator('.member')).toHaveText(task.memberName);
  await expect(frame.locator('.model')).toHaveText(task.modelName);
  for (const width of [359, 360, 361, 367, 368, 270, 520]) {
    await page.locator('iframe').evaluate((frame, width) => {
      frame.width = String(width);
    }, width);
    await expect.poll(() => frame.locator('html').evaluate((root) => root.clientWidth)).toBe(width);
    const avatar = await frame.locator('.card-avatar').boundingBox();
    const member = await frame.locator('.member').boundingBox();
    const model = await frame.locator('.model').boundingBox();
    const check = expect.configure({ soft: true, message: width + ' px' });
    check(avatar.width).toBe(32);
    check(member.x).toBeGreaterThan(avatar.x + avatar.width);
    check(member.y).toBeLessThan(avatar.y + avatar.height);
    const lineWidths = await frame.locator('.member').evaluate((node) => {
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects(), (rect) => rect.width);
    });

    if (lineWidths.length > 1) {
      check(Math.min(...lineWidths)).toBeGreaterThan(Math.max(...lineWidths) / 2);
    }
    if (width === 520) {
      check(model.x).toBeGreaterThan(member.x + member.width);
    } else {
      check(model.x).toBe(member.x);
      check(model.y).toBeGreaterThanOrEqual(member.y + member.height);
      check(
        await frame
          .locator('.model')
          .evaluate((node) => getComputedStyle(node).borderInlineStartWidth),
      ).toBe('0px');
    }
    check(
      await frame.locator('html').evaluate((root) => root.scrollWidth <= root.clientWidth),
    ).toBe(true);
    check(
      await frame
        .locator('.member, .model')
        .evaluateAll((nodes) =>
          nodes.every(
            (node) =>
              node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight,
          ),
        ),
    ).toBe(true);
    await captureCard(frame, info, '长职位-' + width);
  }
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
    modelName: undefined,
    modelId: undefined,
  });
  await expect(frame.getByText('已中断', { exact: true })).toBeVisible();
  await expect(frame.getByText('审查工程师', { exact: true })).toBeVisible();
  await expect(frame.locator('.model')).toHaveText('DeepSeek V3.2');
  await frame.locator('summary').click();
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
  await expect(card).toHaveCSS('color', 'rgb(25, 24, 18)');
});

test('仅改变主题时保留宿主变量，替换样式时清理撤回变量', async ({ page }, info) => {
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
  await captureCard(frame, info, '保留深色背景时的状态色');
  await expect(card.locator('.milestones [data-step="active"] .milestone')).toHaveCSS(
    'color',
    cardColors.dark.link,
  );
  await expect(card.locator('.milestones [data-step="done"] .milestone')).toHaveCSS(
    'color',
    'rgb(192, 192, 192)',
  );

  await page.evaluate(() =>
    window.teamsCardTest.theme('dark', { '--color-background-primary': '#1a1a1a' }),
  );
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(card).toHaveCSS('background-color', 'rgb(26, 26, 26)');
  await expect(card).toHaveCSS('color', 'rgb(241, 241, 239)');
  await expect(progress).toHaveCSS('color', 'rgb(184, 184, 182)');
  await page.evaluate(() => window.teamsCardTest.theme('light', {}));
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card.locator('.milestones [data-step="active"] .milestone')).toHaveCSS(
    'color',
    cardColors.light.link,
  );
  await expect(card.locator('.milestones [data-step="done"] .milestone')).toHaveCSS(
    'color',
    cardColors.light.muted,
  );
});

test('仅切换宿主主题时，白底卡片保留深色文字，透明卡片随宿主明暗切换', async ({ page }, info) => {
  const frame = await openCard(page, 360);
  const root = frame.locator('html');
  const card = frame.locator('.card');
  const active = card.locator('.milestones [data-step="active"] .milestone');

  await page.evaluate(() =>
    window.teamsCardTest.theme('light', { '--color-background-primary': '#ffffff' }),
  );
  await expect(root).toHaveAttribute('data-surface-theme', 'light');
  await page.evaluate(() => {
    document.body.style.background = '#141412';
    window.teamsCardTest.theme('dark');
  });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card).toHaveCSS('color', cardColors.light.text);
  await expect(active).toHaveCSS('color', cardColors.light.link);
  await captureCard(frame, info, '暗色宿主保留白底卡片');

  await page.evaluate(() => {
    document.body.style.background = '#fff';
    window.teamsCardTest.theme('light', { '--color-background-primary': 'transparent' });
  });
  await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(card).toHaveCSS('color', cardColors.light.text);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((theme) => {
      document.body.style.background = theme === 'dark' ? '#141412' : '#fff';
      window.teamsCardTest.theme(theme);
    }, theme);
    await expect(root).toHaveAttribute('data-theme', theme);
    await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(card).toHaveCSS('color', cardColors[theme].text);
    await expect(active).toHaveCSS('color', cardColors[theme].link);
    await captureCard(frame, info, theme === 'dark' ? '透明卡片切到暗色' : '透明卡片切回明色');
  }
});

test('卡片按宿主实际提供的单个底色或文字色配对，缺少的颜色使用可读主题', async ({ page }, info) => {
  const frame = await openCard(page, 360);
  const card = frame.locator('.card');
  await page.evaluate(() =>
    window.teamsCardTest.theme('light', { '--color-background-primary': '#202020' }),
  );
  await expect(card).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(card).toHaveCSS('color', 'rgb(241, 241, 239)');
  await captureCard(frame, info, '仅有宿主深色背景');
  await page.evaluate(() =>
    window.teamsCardTest.theme('light', { '--color-text-primary': '#f2f2f2' }),
  );
  await expect(card).toHaveCSS('color', 'rgb(242, 242, 242)');
  await expect(card).toHaveCSS('background-color', 'rgb(45, 45, 43)');
  await page.evaluate(() =>
    window.teamsCardTest.theme('dark', { '--color-background-primary': 'rgb(250, 250, 250)' }),
  );
  await expect(card).toHaveCSS('background-color', 'rgb(250, 250, 250)');
  await expect(card).toHaveCSS('color', 'rgb(25, 24, 18)');
  await captureCard(frame, info, '仅有宿主浅色背景');
});

for (const example of stateExamples) {
  test(`里程碑显示实际业务状态 ${example.label}`, async ({ page }, info) => {
    const { label, steps, ...taskState } = example;
    const task = {
      ...initialTask,
      ...taskState,
      modelId: taskState.dispatched ? initialTask.modelId : undefined,
      modelName: taskState.dispatched ? initialTask.modelName : undefined,
    };
    const frame = await openCard(page, 520, task);
    const markers = frame.locator('.milestones li');
    await expect(markers).toHaveCount(3);
    const observed = await markers.evaluateAll((nodes) => nodes.map((node) => node.dataset.step));
    expect(observed).toEqual(steps);
    await expect(frame.locator('.status')).toHaveText(label);
    await expectMilestoneHierarchy(frame, example, 'light');
    if (!example.dispatched) {
      await expect(frame.locator('.model')).toHaveCount(0);
    }
    if (!example.review) {
      await expect(frame.locator('.progress')).toHaveText(example.progressMessage);
    }
    if (example.errorMessage) {
      await frame.locator('summary').press('Enter');
      await expect(frame.locator('.detail-content').getByText(example.errorMessage)).toBeVisible();
      await frame.locator('summary').press('Enter');
    }
    if (example.review) {
      const count = frame
        .locator('.progress')
        .getByText(`${example.review.passed} / ${example.review.total} 项通过`);
      await expect(count).toBeVisible();
      await expect(count).toHaveCSS(
        'color',
        example.status === 'rejected' ? cardColors.light.danger : cardColors.light.success,
      );
      await expect(count).toHaveCSS('white-space', 'nowrap');
      if (example.review.summary) {
        const summary = frame.locator('.progress').getByText(example.review.summary);
        await expect(summary).toBeVisible();
        await expect(summary).toHaveCSS('color', cardColors.light.text);
      }
      await frame.locator('summary').press('Enter');
      await expect(
        frame.locator('.detail-content').getByText(example.review.summary),
      ).toBeVisible();
      await frame.locator('summary').press('Enter');
    }
    await captureCard(frame, info, label);
    await page.evaluate(() => {
      window.teamsCardTest.theme('dark');
      document.querySelector('iframe').width = '270';
    });
    await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() =>
        frame.locator('html').evaluate((element) => ({
          width: element.clientWidth,
          fits: element.scrollWidth <= element.clientWidth,
        })),
      )
      .toEqual({ width: 270, fits: true });
    await expectMilestoneHierarchy(frame, example, 'dark');
    if (example.status === 'rejected') {
      const progress = frame.locator('.progress');
      const count = progress.getByText(`${example.review.passed} / ${example.review.total} 项通过`);
      const unmet = progress.getByText(example.review.summary);
      await expect(count).toHaveCSS('color', cardColors.dark.danger);
      await expect(unmet).toHaveCSS('color', cardColors.dark.text);
      const progressBounds = await progress.boundingBox();
      const detailsBounds = await frame.locator('summary').boundingBox();
      expect(progressBounds.y + progressBounds.height).toBeLessThanOrEqual(detailsBounds.y + 1);
      await expect(frame.locator('details')).not.toHaveAttribute('open', '');
      await frame.locator('summary').press('Enter');
      await expect(
        frame.locator('.detail-content').getByText(example.review.summary),
      ).toBeVisible();
      await frame.locator('summary').press('Enter');
    }
    await captureCard(frame, info, `暗色-窄窗-${label}`);
  });
}

test('准备会话与派发前取消不会点亮交付里程碑', async ({ page }) => {
  const preparing = {
    ...initialTask,
    dispatched: false,
    modelId: undefined,
    modelName: undefined,
    phase: 'preparing',
    progressMessage: '正在准备成员会话',
  };
  const frame = await openCard(page, 270, preparing);
  const markers = frame.locator('.milestones li');
  await expect(markers.nth(0)).toHaveAttribute('data-step', 'active');
  await expect(markers.nth(1)).toHaveAttribute('data-step', 'pending');
  await expect(frame.locator('.model')).toHaveCount(0);
  await expectProgressRequest(page, 1, preparing.revision);
  await respond(page, {
    ...preparing,
    revision: 6,
    status: 'cancelled',
    phase: 'finished',
    progressMessage: '已在派发前取消',
  });
  await expect(markers.nth(0)).toHaveAttribute('data-step', 'cancelled');
  await expect(markers.nth(1)).toHaveAttribute('data-step', 'pending');
  await expect(markers.nth(2)).toHaveAttribute('data-step', 'pending');
});

test('单任务耗时逐秒更新，活动后消除静默提示，提交后固定耗时', async ({ page }, info) => {
  const now = Date.now();
  const task = {
    ...initialTask,
    createdAt: now - 240000,
    startedAt: now - 220000,
    dispatchStartedAt: now - 210000,
    updatedAt: now - 65000,
    reasoningEffort: 'max',
    events: [
      { sequence: 1, kind: 'analysis', at: now - 200000, message: '分析任务约束' },
      { sequence: 2, kind: 'tool_started', at: now - 65000, message: '正在读取 execution.ts' },
    ],
  };
  const frame = await openCard(page, 520, task);
  await expect(frame.locator('.model')).toHaveText('DeepSeek V3.2 · max');
  await expect(frame.locator('.task-silence')).toHaveAttribute('data-level', 'quiet');
  await expect(frame.locator('.task-silence')).toHaveText('最近活动于 1 分钟前');
  const elapsed = frame.locator('.task-elapsed');
  const initialElapsed = await elapsed.getAttribute('datetime');
  await expect.poll(() => elapsed.getAttribute('datetime')).not.toBe(initialElapsed);

  const summary = frame.locator('summary');
  await summary.press('Enter');
  const timeline = frame.locator('.teams-task-timeline');
  await expect(timeline.getByText('分析任务约束')).toBeVisible();
  await expect(timeline.getByText('正在读取 execution.ts')).toBeVisible();
  await expectProgressRequest(page, 1, task.revision);
  const recent = Date.now();
  const working = {
    ...task,
    revision: 6,
    updatedAt: recent,
    events: [
      ...task.events,
      { sequence: 3, kind: 'tool_completed', at: recent, message: '已读取 execution.ts' },
    ],
  };
  await respond(page, working);
  await expect(frame.locator('.task-silence')).toHaveCount(0);
  await expect(timeline.getByText('已读取 execution.ts')).toBeVisible();
  await expect(summary).toBeFocused();

  await expectProgressRequest(page, 2, working.revision);
  const submittedAt = Date.now();
  const submitted = {
    ...working,
    revision: 7,
    status: 'submitted',
    phase: 'awaiting_review',
    progressMessage: '等待主代理验收',
    updatedAt: submittedAt,
    submittedAt,
  };
  await respond(page, submitted);
  const finalElapsed = 'PT' + Math.floor((submittedAt - task.startedAt) / 1000) + 'S';
  await expect(elapsed).toHaveAttribute('datetime', finalElapsed);
  await expect(frame.locator('.status')).toHaveText('待验收');
  await expectProgressRequest(page, 3, submitted.revision);
  await expect(elapsed).toHaveAttribute('datetime', finalElapsed);
  await respond(page, {
    ...submitted,
    revision: 8,
    status: 'accepted',
    phase: 'finished',
    updatedAt: Date.now(),
    finishedAt: Date.now(),
    review: { summary: '证据已复核', passed: 2, total: 2 },
  });
  await expect(frame.locator('.status')).toHaveText('验收通过');
  await expect(elapsed).toHaveAttribute('datetime', finalElapsed);
  await expect(summary).toBeFocused();
  await captureCard(frame, info, '单任务-执行时间线及固定耗时');
});

test('执行中三分钟未收到更新仅显示静默提醒', async ({ page }, info) => {
  const now = Date.now();
  const frame = await openCard(page, 270, {
    ...initialTask,
    createdAt: now - 245000,
    startedAt: now - 240000,
    updatedAt: now - 181000,
  });
  await expect(frame.locator('.task-silence')).toHaveAttribute('data-level', 'stalled');
  await expect(frame.locator('.task-silence')).toContainText('持续未收到更新');
  await expect(frame.locator('.status')).toHaveText('执行中');
  await expect(frame.locator('.milestones li').nth(1)).toHaveAttribute('data-step', 'active');
  await captureCard(frame, info, '单任务-长时间静默提醒');
});
