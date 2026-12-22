import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const cardHtml = readFileSync(new URL('../../dist/card/card.html', import.meta.url), 'utf8');

function task(overrides = {}) {
  const now = Date.now();
  return {
    taskId: 'progress-task',
    memberId: 'reviewer',
    memberName: '审查工程师',
    avatar: 'whale',
    title: '检查会话恢复与项目隔离',
    status: 'running',
    phase: 'working',
    revision: 1,
    createdAt: now - 240000,
    startedAt: now - 230000,
    updatedAt: now,
    dispatched: true,
    modelName: 'DeepSeek V3.2',
    progressMessage: '正在读取 manager.ts',
    access: 'read-only',
    ...overrides,
  };
}

function message(taskId, sequence, text, overrides = {}) {
  const at = Date.now();
  return {
    taskId,
    sequence,
    text,
    kind: 'report',
    sender: 'member',
    recipient: 'leader',
    status: 'acknowledged',
    at,
    updatedAt: at,
    ...overrides,
  };
}

async function openCard(page, snapshot, width, theme = 'light') {
  await page.setContent('<iframe title="任务卡片" style="border:0;display:block"></iframe>');
  await page.evaluate(
    ({ html, snapshot, width, theme }) => {
      const iframe = document.querySelector('iframe');
      iframe.width = String(width);
      iframe.height = '500';
      const requests = [];
      function send(message) {
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*');
      }

      window.progressHost = {
        requests: () => requests.length,
        respond(result) {
          send({ id: requests.at(-1).id, result });
        },
        theme(theme) {
          send({ method: 'ui/notifications/host-context-changed', params: { theme } });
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
              hostInfo: { name: 'Teams progress test host', version: '1.0.0' },
              hostCapabilities: { serverTools: {} },
              hostContext: { theme, displayMode: 'inline' },
            },
          });
        }
        if (message.method === 'ui/notifications/initialized') {
          send({
            method: 'ui/notifications/tool-result',
            params: {
              content: [],
              structuredContent: snapshot,
              _meta: snapshot.tasks
                ? { groupToken: 'fixture-token' }
                : { cardToken: 'fixture-token' },
            },
          });
        }
        if (message.method === 'tools/call') {
          requests.push(message);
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
    { html: cardHtml, snapshot, width, theme },
  );

  return page.frameLocator('iframe');
}

async function update(page, sequence, snapshot) {
  await expect.poll(() => page.evaluate(() => window.progressHost.requests())).toBe(sequence);
  await page.evaluate(
    (data) => window.progressHost.respond(data),
    snapshot === undefined
      ? { content: [], isError: true }
      : { content: [], structuredContent: snapshot },
  );
}

async function capture(frame, info, name) {
  const path = info.outputPath(name + '.png');
  await frame.locator('.card').screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

test('单人卡收起仍可读成员汇报，工具活动与问答独立刷新且保留焦点', async ({ page }, info) => {
  const snapshot = task();
  const reports = [
    message(snapshot.taskId, 1, '已分别记录两个项目的会话编号。'),
    message(snapshot.taskId, 2, '已关闭并重开项目，恢复后的会话编号与原记录一致。'),
    message(snapshot.taskId, 3, '重开项目后恢复了原会话。正在核对两个项目的记录是否混用。', {
      stage: '项目隔离核查',
      next: '核对记录归属',
    }),
  ];
  const events = [
    { sequence: 1, kind: 'tool_started', at: snapshot.updatedAt, message: '正在读取 manager.ts' },
  ];
  const current = { ...snapshot, messages: reports, reportCount: 3, events };
  const frame = await openCard(page, current, 520);
  const preview = frame.locator('.message-preview');
  const summary = frame.locator('.details > summary[aria-label="任务详情"]');
  await expect(preview).toContainText('成员汇报 · 第 3 次');
  await expect(preview).toContainText(reports[2].text);
  await expect(frame.locator('.tool-activity')).toContainText(events[0].message);
  await expect(frame.locator('.details')).not.toHaveAttribute('open', '');
  await capture(frame, info, '单人卡-折叠汇报');
  await summary.press('Enter');
  await expect(summary).toBeFocused();
  await expect(frame.locator('.message-history')).toContainText(reports[0].text);
  await expect(frame.locator('.message-history')).toContainText(reports[1].text);
  await expect(preview).toContainText('下一步 · 核对记录归属');
  await expect(frame.locator('.teams-task-timeline')).toContainText(events[0].message);
  await capture(frame, info, '单人卡-展开汇报');

  const newerEvents = [
    ...events,
    { sequence: 2, kind: 'tool_started', at: Date.now(), message: '正在读取 execution.ts' },
  ];
  const working = {
    ...current,
    events: newerEvents,
    updatedAt: newerEvents[1].at,
    progressMessage: newerEvents[1].message,
  };
  await update(page, 1, {
    ...working,
    revision: 2,
  });
  await expect(frame.locator('.tool-activity')).toContainText(newerEvents[1].message);
  await expect(preview).toContainText(reports[2].text);
  await expect(summary).toBeFocused();

  const question = message(snapshot.taskId, 4, '是否也要核对断线重连后的重复派发？', {
    kind: 'question',
  });
  await update(page, 2, {
    ...working,
    revision: 3,
    updatedAt: question.updatedAt,
    messages: [...reports, question],
  });
  await expect(frame.locator('.status')).toHaveText('等主代理回复');
  await expect(preview).toContainText(question.text);

  const answer = message(snapshot.taskId, 5, '要。请复用原请求，并核对实际执行次数。', {
    sender: 'leader',
    recipient: 'member',
    kind: 'answer',
    status: 'queued',
    replyTo: question.sequence,
  });
  const answered = { ...question, status: 'replied' };
  await update(page, 3, {
    ...working,
    revision: 4,
    updatedAt: answer.updatedAt,
    messages: [...reports, answered, answer],
  });
  await expect(frame.locator('.status')).toHaveText('回复待投递');
  await expect(preview).toContainText(answer.text);
  await expect(frame.locator('.message-history')).toContainText(question.text);
  await expect(summary).toBeFocused();

  await update(page, 4, {
    ...working,
    revision: 5,
    updatedAt: Date.now(),
    messages: [...reports, answered, { ...answer, status: 'offered' }],
  });
  await expect(frame.locator('.status')).toHaveText('回复待成员确认');
  const next = message(snapshot.taskId, 6, '已按主代理的回复补查重连场景。');
  await update(page, 5, {
    ...working,
    revision: 6,
    updatedAt: next.updatedAt,
    progressMessage: '已读取 execution.ts',
    events: [
      ...newerEvents,
      { sequence: 3, kind: 'tool_completed', at: next.at, message: '已读取 execution.ts' },
    ],
    reportCount: 4,
    messages: [...reports, answered, { ...answer, status: 'acknowledged' }, next],
  });
  await expect(frame.locator('.status')).toHaveText('执行中');
  await expect(preview).toContainText(next.text);
  await expect(frame.locator('.tool-activity')).toContainText('已读取 execution.ts');
  await expect(frame.locator('.message-history')).toContainText('成员已确认');
  await expect(summary).toBeFocused();
  await expect(frame.locator('.details')).toHaveAttribute('open', '');
  await capture(frame, info, '单人卡-完整问答及确认');
  await update(page, 6, {
    ...working,
    revision: 7,
    status: 'submitted',
    phase: 'awaiting_review',
    submittedAt: Date.now(),
    updatedAt: Date.now(),
    unresolvedCommunication: true,
    reportCount: 4,
    messages: [
      ...reports,
      answered,
      { ...answer, status: 'acknowledged' },
      next,
      message(snapshot.taskId, 7, '再核对一次重连次数。', {
        kind: 'instruction',
        sender: 'leader',
        recipient: 'member',
        status: 'expired',
      }),
    ],
  });
  await expect(frame.locator('.status')).toHaveText('待验收');
  await expect(frame.locator('.progress')).toContainText('仍有消息未确认');
  await expect(frame.locator('.message-history')).toContainText('已过期');
  await expect(frame.locator('.message-history')).toContainText(next.text);
  await capture(frame, info, '交付时标出未处理的追加要求');
  await expect(frame.locator('button, input, textarea, select')).toHaveCount(0);
});

test('多人卡可读验收、等待谁及交付摘要，窄窗与失联保留已确认进展', async ({ page }, info) => {
  const code = task({
    taskId: 'code',
    memberId: 'code',
    memberName: '代码调查员',
    avatar: 'owl',
    title: '追踪任务生命周期',
    status: 'accepted',
    communication: false,
    review: { summary: '取消后没有再次派发。', passed: 2, total: 2 },
    submittedAt: Date.now() - 10000,
    finishedAt: Date.now(),
  });
  const quality = task({
    taskId: 'quality',
    memberId: 'quality',
    memberName: '质量审查员',
    avatar: 'fox',
    title: '审查并发与异常恢复',
  });
  const previous = message(quality.taskId, 1, '已核实取消与交付的先后顺序。');
  const question = message(quality.taskId, 2, '是否也要核对断线重连后的重复派发？', {
    kind: 'question',
  });
  quality.messages = [previous, question];
  quality.reportCount = 1;
  const testing = task({
    taskId: 'testing',
    memberId: 'testing',
    memberName: '测试分析师',
    avatar: 'rabbit',
    title: '核对测试覆盖缺口',
    status: 'submitted',
    submittedAt: Date.now(),
    deliverySummary: '列出 3 个缺少回归测试的场景。',
  });
  const critique = task({
    taskId: 'critique',
    memberId: 'critique',
    memberName: '方案质疑者',
    avatar: 'frog',
    title: '检验架构与简化方案',
    messages: [message('critique', 1, '已排除缓存问题，正在复查并发写入。')],
    reportCount: 1,
  });
  const frame = await openCard(
    page,
    { title: '鹿鸣团队可靠性审查', tasks: [code, quality, testing, critique] },
    680,
    'dark',
  );
  const members = frame.locator('.group-member');
  const row = members.nth(1);
  const summary = row.locator('summary');
  await expect(members).toHaveCount(4);
  await expect(frame.locator('.group-count')).toHaveText('4 位成员 · 1 人等主代理回复');
  await expect(members.nth(0).locator('.group-preview')).toContainText(code.review.summary);
  await expect(row.locator('.group-status')).toHaveText('等主代理回复');
  await expect(row.locator('.message-preview')).toContainText(question.text);
  await expect(members.nth(2).locator('.group-preview')).toContainText(testing.deliverySummary);
  await expect(members.nth(3).locator('.group-preview')).toContainText(critique.messages[0].text);
  await capture(frame, info, '多人卡-折叠等待主代理');

  const completed = members.first().locator('summary');
  await completed.press('Enter');
  await expect(members.first().getByText('当前执行不支持双向通信。')).toBeVisible();
  await completed.press('Space');

  await summary.press('Enter');
  await expect(row.locator('.message-history')).toContainText(previous.text);
  await expect(summary).toBeFocused();
  const decision = message(quality.taskId, 3, '是否允许在测试环境断开连接？', {
    sender: 'leader',
    recipient: 'member',
    kind: 'decision',
  });
  const waiting = { ...quality, revision: 2, messages: [...quality.messages, decision] };
  await update(page, 1, { updates: [waiting] });
  await expect(row.locator('.group-status')).toHaveText('等你确认');
  await expect(row.locator('.message-preview')).toContainText('请在当前对话答复');
  await expect(frame.locator('.group-count')).toHaveText('4 位成员 · 1 人等你确认');
  await page.evaluate(() => {
    document.querySelector('iframe').width = '320';
    window.progressHost.theme('light');
  });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect
    .poll(() => frame.locator('html').evaluate((root) => root.scrollWidth <= root.clientWidth))
    .toBe(true);
  await expect(summary).toBeFocused();
  await capture(frame, info, '多人卡-窄窗展开待确认');

  await update(page, 2);
  await expect(row.locator('.group-status')).toHaveText('状态暂不可用');
  await expect(row.locator('.message-preview')).toContainText(decision.text);
  await expect(row.locator('.message-preview')).not.toContainText('请在当前对话答复');
  await expect(row.locator('.preview-metadata time')).toBeVisible();
  await expect(members.first().locator('.group-status')).toHaveText('已通过');
  await expect(summary).toBeFocused();
  await capture(frame, info, '多人卡-失联保留历史');
  await update(page, 3, { updates: [waiting] });
  await expect(row.locator('.group-status')).toHaveText('等你确认');
  await expect(row).toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
  await summary.press('Space');
  await expect(row).not.toHaveAttribute('open', '');
  await expect(row.locator('.message-preview')).toContainText(decision.text);
});
