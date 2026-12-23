import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { TaskMessage } from '../../contracts/communication.ts';
import {
  getInput,
  groupInput,
  groupProgressInput,
  listInput,
  progressInput,
  reviewInput,
  sendMessageInput,
  startInput,
  taskInput,
  waitInput,
} from '../../contracts/mcp.ts';
import type { TaskRecord } from '../../contracts/task.ts';
import { TeamError, type Metadata, type Project } from '../context.ts';
import { cardUri } from '../resources/card.ts';
import { card, detail, nextAction, summary } from './presentation.ts';

interface Receipt {
  token: string;
  revision: number;
  expires: number;
}

interface Grants {
  cards: Map<string, string>;
  receipts: Map<string, Receipt>;
  groups: Map<string, string[]>;
}

const taskFailures = new Map([
  ['DSH model channel disabled.', '原渠道已停用，请在成员配置中重新选择 DeepSeek API 模型。'],
  ['Selected member unavailable.', '所选职位当前不可用，请重新选择已启用的成员。'],
  [
    'Workspace write access denied.',
    '未创建新任务。工作区写入需要 DSH 提供方和成员同时允许，请在鹿鸣团队面板中核对权限。',
  ],
  ['Task messaging unavailable.', '当前任务尚未开始通信或提供方不支持任务通信，消息未发送。'],
  ['Task message thread mismatch.', '仅原委派对话可以向该任务发送消息。'],
  ['Only a running task can exchange messages.', '该任务当前无法继续通信，消息未发送。'],
  [
    'The referenced question cannot be answered.',
    '被引用的消息不是对方尚待回答的问题。请核对最新任务消息。',
  ],
  [
    'The referenced question is required.',
    '回答或记录待用户决定事项时须提供成员问题的序列号 replyTo。',
  ],
  [
    'Only an answer or decision can reference a question.',
    '只有回答或待用户决定事项才能引用问题。',
  ],
]);
const taskFailurePrefixes = [
  ['Unknown task:', '当前项目中找不到该任务。'],
  ['Task request conflict.', '请求标识已用于不同的委派，请先核对原任务。'],
  ['Duplicate group ', '同组请使用不同成员和不同请求标识。'],
  ['Message request conflict.', '消息请求标识已用于不同内容，请核对原消息。'],
  ['Unknown message sequence:', '当前任务中找不到被引用的消息。'],
] as const;

function failure(error: unknown): CallToolResult {
  let message = '操作未完成。请检查项目、任务标识和当前状态；不要自动重新派发。';
  if (error instanceof TeamError) {
    message = error.message;
  } else if (error instanceof Error) {
    message =
      taskFailures.get(error.message) ??
      taskFailurePrefixes.find(([prefix]) => error.message.startsWith(prefix))?.[1] ??
      message;
  }
  return { isError: true, content: [{ type: 'text', text: message }] };
}

function result(data: Record<string, unknown>, meta?: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    _meta: meta,
  };
}

function readDelivery(task: TaskRecord, grants: Grants) {
  const data = detail(task);
  if (task.status !== 'submitted' || !task.delivery) {
    return data;
  }

  let receipt = grants.receipts.get(task.id);
  if (!receipt || receipt.revision !== task.revision || receipt.expires <= Date.now()) {
    receipt = { token: randomUUID(), revision: task.revision, expires: Date.now() + 1800000 };
    grants.receipts.set(task.id, receipt);
  }

  return { ...data, reviewToken: receipt.token };
}

function withActivity(tasks: Project['tasks'], task: TaskRecord, name?: string, avatar?: string) {
  const activity = tasks.activity(task.id, 6);
  const current = activity.task;
  return {
    ...card(current, name, avatar, activity.events, activity),
    nextAction: current.status === 'submitted' ? 'get' : nextAction(current.status),
  };
}

interface MessagePage {
  messages: TaskMessage[];
  nextSequence: number;
  hasMore: boolean;
}

function waitingAction(task: TaskRecord, messages: TaskMessage[]) {
  if (
    (task.status === 'running' || task.status === 'queued') &&
    messages.some(
      (message) =>
        message.sender === 'member' &&
        message.kind === 'question' &&
        message.status === 'acknowledged',
    )
  ) {
    return 'respond';
  }

  return nextAction(task.status);
}

function waitResult(task: TaskRecord, grants: Grants, page: MessagePage) {
  const data =
    task.status === 'running' || task.status === 'queued' ? card(task) : readDelivery(task, grants);

  return { ...data, ...page, nextAction: waitingAction(task, page.messages) };
}

const model = { ui: { visibility: ['model'] } };
const readOnly = { readOnlyHint: true, openWorldHint: false };
const localWrite = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export function registerTaskTools(server: McpServer, current: (meta: Metadata) => Project) {
  const access = new WeakMap<Project['tasks'], Grants>();

  async function call(
    meta: Metadata,
    run: (project: Project, grants: Grants) => CallToolResult | Promise<CallToolResult>,
  ) {
    try {
      const project = current(meta);
      let grants = access.get(project.tasks);
      if (!grants) {
        grants = { cards: new Map(), receipts: new Map(), groups: new Map() };
        access.set(project.tasks, grants);
      }

      return await run(project, grants);
    } catch (error) {
      return failure(error);
    }
  }

  server.registerTool(
    'team_start',
    {
      title: '委派团队成员',
      description:
        '仅按用户明确要求委派一名已引用成员。默认只读，用户要求修改且成员允许才可写。外发可能计费。重试复用 requestId，本轮用 team_wait 等待。',
      inputSchema: startInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      _meta: { ui: { resourceUri: cardUri, visibility: ['model'] } },
    },
    (input, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const { task, memberName, memberAvatar } = tasks.startSelected(input);
        const cardToken = grants.cards.get(task.id) ?? randomUUID();
        grants.cards.set(task.id, cardToken);

        return result(withActivity(tasks, task, memberName, memberAvatar), { cardToken });
      }),
  );

  server.registerTool(
    'team_start_group',
    {
      title: '并行委派团队成员',
      description:
        '用户明确委派多名已引用成员时整批调用一次。每人独立 requestId，重试复用。默认只读，用户要求修改且成员允许才可写。外发可能计费。本轮用 team_wait 批量等待。',
      inputSchema: groupInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      _meta: { ui: { resourceUri: cardUri, visibility: ['model'] } },
    },
    ({ title, tasks: inputs }, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const records = tasks.startGroup(inputs, title);
        const groupToken = randomUUID();
        grants.groups.set(
          groupToken,
          records.map(({ task }) => task.id),
        );

        return result(
          {
            title,
            tasks: records.map(({ task, memberName, memberAvatar }) =>
              withActivity(tasks, task, memberName, memberAvatar),
            ),
          },
          { groupToken },
        );
      }),
  );

  server.registerTool(
    'team_group_progress',
    {
      title: '刷新团队任务卡片',
      description: '仅供原聚合卡片读取各任务的进度和验收摘要。',
      inputSchema: groupProgressInput,
      annotations: readOnly,
      _meta: { ui: { visibility: ['app'] } },
    },
    ({ groupToken, taskIds, afterRevisions }, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const current = groupToken === undefined ? undefined : grants.groups.get(groupToken);
        const ids = current ?? taskIds;
        if (!ids || ids.length !== afterRevisions.length) {
          throw new TeamError('此团队卡片的连接已过期，请在原项目查询任务。');
        }
        if (taskIds && (ids.length !== taskIds.length || ids.some((id, i) => id !== taskIds[i]))) {
          throw new TeamError('无法核对这批任务，请在原项目查询。');
        }

        const progress = current
          ? tasks.progressBatch(ids, afterRevisions, 6)
          : tasks.restoreCard(ids, afterRevisions, 6);
        const updates = progress.flatMap(({ activity }) =>
          activity ? [card(activity.task, undefined, undefined, activity.events, activity)] : [],
        );

        return result({ updates });
      }),
  );

  server.registerTool(
    'team_wait',
    {
      title: '等待成员任务更新',
      description:
        '单项传 taskId，批量传 targets。各项 afterSequence 从 0 起，按 nextSequence 续读。respond 时答疑，本轮继续等到交付或结束。submitted 后独立验收。',
      inputSchema: waitInput,
      annotations: localWrite,
      _meta: model,
    },
    ({ taskId, afterSequence, targets, timeoutMs }, extra) =>
      call(extra._meta, async (project, grants) => {
        if (targets || afterSequence !== undefined) {
          const updates = await project.tasks.waitForUpdates(
            targets ?? [{ taskId: taskId!, afterSequence: afterSequence! }],
            timeoutMs,
          );
          project.assertCurrent();
          const tasks = updates.map(({ task, ...page }) => waitResult(task, grants, page));
          return result(targets ? { tasks } : tasks[0]!);
        }

        const task = await project.tasks.wait(taskId!, timeoutMs);
        project.assertCurrent();
        return result(waitResult(task, grants, project.tasks.messagePage(task.id, 0)));
      }),
  );

  server.registerTool(
    'team_get',
    {
      title: '查看任务',
      description: '查项目任务、验收凭据和消息。回查投递状态时用该消息之前的游标。',
      inputSchema: getInput,
      annotations: readOnly,
      _meta: model,
    },
    ({ taskId, afterSequence, limit }, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const task = tasks.get(taskId);
        const page = tasks.messagePage(taskId, afterSequence, limit);
        return result({
          ...readDelivery(task, grants),
          ...page,
          nextAction: waitingAction(task, page.messages),
        });
      }),
  );

  server.registerTool(
    'team_send_message',
    {
      title: '向成员发送任务消息',
      description:
        '仅原委派对话可发送，不能扩大授权。answer 和 decision 用 replyTo 引用问题序号。已询问用户并等待决定时才发 decision。重试复用 requestId，queued 表示待投递。',
      inputSchema: sendMessageInput,
      annotations: { ...localWrite, idempotentHint: true, openWorldHint: true },
      _meta: model,
    },
    ({ taskId, ...input }, extra) =>
      call(extra._meta, ({ tasks }) => result({ message: tasks.sendMessage(taskId, input) })),
  );

  server.registerTool(
    'team_list',
    {
      title: '查找项目任务',
      description: '分页查项目任务，详情用 team_get。',
      inputSchema: listInput,
      annotations: readOnly,
      _meta: model,
    },
    (input, extra) =>
      call(extra._meta, ({ tasks }) => {
        const rows = tasks.list({ ...input, limit: input.limit + 1 });

        return result({
          items: rows.slice(0, input.limit).map(summary),
          hasMore: rows.length > input.limit,
        });
      }),
  );

  server.registerTool(
    'team_cancel',
    {
      title: '申请取消任务',
      description: '仅按用户要求取消并等待实际回执。',
      inputSchema: taskInput,
      annotations: { ...localWrite, destructiveHint: true },
      _meta: model,
    },
    ({ taskId }, extra) =>
      call(extra._meta, ({ tasks }) => {
        const task = tasks.cancel(taskId);

        return result({
          ...card(task),
          nextAction: task.status === 'submitted' ? 'get' : nextAction(task.status),
        });
      }),
  );

  server.registerTool(
    'team_review',
    {
      title: '提交独立验收',
      description:
        '用当前交付版本及凭据逐项独立验收并提供依据。全通过才 accept，reject 须反馈。部分输出不可验收。',
      inputSchema: reviewInput,
      annotations: localWrite,
      _meta: model,
    },
    ({ taskId, reviewToken, ...input }, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const receipt = grants.receipts.get(taskId);
        if (!receipt || receipt.token !== reviewToken || receipt.expires <= Date.now()) {
          throw new TeamError('当前对话尚未取得有效交付凭据。请用 team_get 重新读取并复核。');
        }
        if (receipt.revision !== input.expectedRevision) {
          throw new TeamError('交付版本不符，请用 team_get 重新核对。');
        }

        const task = tasks.review(taskId, input);
        grants.receipts.delete(taskId);

        return result({ ...card(task), nextAction: 'stop' });
      }),
  );

  server.registerTool(
    'team_progress',
    {
      title: '刷新任务卡片',
      description: '仅供原任务卡片读取进度和验收摘要。',
      inputSchema: progressInput,
      annotations: readOnly,
      _meta: { ui: { visibility: ['app'] } },
    },
    ({ taskId, memberId, cardToken, afterRevision }, extra) =>
      call(extra._meta, ({ tasks }, grants) => {
        const current = cardToken !== undefined && grants.cards.get(taskId) === cardToken;
        if (!current && !memberId) {
          throw new TeamError('此卡片的连接已过期，请在原项目查询任务。');
        }

        const batch = current
          ? tasks.progressBatch([taskId], [afterRevision], 6)
          : tasks.restoreCard([taskId], [afterRevision], 6, memberId);
        const { progress, activity } = batch[0]!;
        if (memberId && progress.memberId !== memberId) {
          throw new TeamError('无法核对该成员的任务，请在原项目查询。');
        }

        if (!activity) {
          const { id, ...fields } = progress;

          return result({ taskId: id, ...fields });
        }

        return result(card(activity.task, undefined, undefined, activity.events, activity));
      }),
  );
}
