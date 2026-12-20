import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  groupInput,
  groupProgressInput,
  listInput,
  progressInput,
  reviewInput,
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

function failure(error: unknown): CallToolResult {
  let message = '操作未完成。请检查项目、任务标识和当前状态；不要自动重新派发。';
  if (error instanceof TeamError) {
    message = error.message;
  } else if (error instanceof Error && error.message.startsWith('Unknown task:')) {
    message = '当前项目中找不到该任务。';
  } else if (error instanceof Error && error.message.startsWith('Task request conflict.')) {
    message = '请求标识已用于不同的委派，请先核对原任务。';
  } else if (error instanceof Error && error.message === 'Selected member unavailable.') {
    message = '所选职位当前不可用，请重新选择已启用的成员。';
  } else if (error instanceof Error && error.message.startsWith('Duplicate group ')) {
    message = '同组请使用不同成员和不同请求标识。';
  } else if (error instanceof Error && error.message === 'Workspace write access denied.') {
    message = '未创建新任务。工作区写入需要 DSH 提供方和成员同时允许，请在鹿鸣团队面板中核对权限。';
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
    return result(data);
  }

  let receipt = grants.receipts.get(task.id);
  if (!receipt || receipt.revision !== task.revision || receipt.expires <= Date.now()) {
    receipt = { token: randomUUID(), revision: task.revision, expires: Date.now() + 1800000 };
    grants.receipts.set(task.id, receipt);
  }

  return result({ ...data, reviewToken: receipt.token });
}

function withActivity(tasks: Project['tasks'], task: TaskRecord, name?: string, avatar?: string) {
  const events = tasks.recentEvents(task.id, 6, task.revision);
  return card(task, name, avatar, events);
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
        '单人委派默认只读。仅用户明确要求修改且所选成员允许时可用 workspace-write。多位成员独立执行时改用 team_start_group。使用成员引用中的 memberId，提供可逐项核对的验收条件。会向外部提供方发送任务，可能计费。重试通信时复用 requestId。返回后在本轮调用 team_wait。',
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

        return result(
          {
            ...withActivity(tasks, task, memberName, memberAvatar),
            nextAction: task.status === 'submitted' ? 'get' : nextAction(task.status),
          },
          { cardToken },
        );
      }),
  );

  server.registerTool(
    'team_start_group',
    {
      title: '并行委派团队成员',
      description:
        '用户明确委派多位已引用成员独立工作时，每批只调用一次本工具，展示一张聚合卡。每人一项任务，默认只读。只有用户明确要求修改且成员允许时才用 workspace-write。使用不同 requestId。会发送给外部提供方并可能计费。分别按返回的 taskId 等待并独立验收。不要再逐人调用 team_start。',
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
            tasks: records.map(({ task, memberName, memberAvatar }) => ({
              ...withActivity(tasks, task, memberName, memberAvatar),
              nextAction: task.status === 'submitted' ? 'get' : nextAction(task.status),
            })),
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
          activity ? [card(activity.task, undefined, undefined, activity.events)] : [],
        );

        return result({ updates });
      }),
  );

  server.registerTool(
    'team_wait',
    {
      title: '等待成员交付',
      description:
        '等待最多 15 秒。仍在排队或执行时，在本轮用同一 taskId 继续等待。收到 submitted 后独立复核交付并调用 team_review。等待不会重新派发。',
      inputSchema: waitInput,
      annotations: localWrite,
      _meta: model,
    },
    ({ taskId, timeoutMs }, extra) =>
      call(extra._meta, async (project, grants) => {
        const task = await project.tasks.wait(taskId, timeoutMs);
        project.assertCurrent();
        if (task.status === 'running' || task.status === 'queued') {
          return result({ ...card(task), nextAction: 'wait' });
        }

        return readDelivery(task, grants);
      }),
  );

  server.registerTool(
    'team_get',
    {
      title: '查看任务',
      description:
        '读取当前项目的任务详情、交付或验收结论。待验收时一并取得当前交付凭据。部分输出不能验收。',
      inputSchema: taskInput,
      annotations: readOnly,
      _meta: model,
    },
    ({ taskId }, extra) =>
      call(extra._meta, ({ tasks }, grants) => readDelivery(tasks.get(taskId), grants)),
  );

  server.registerTool(
    'team_list',
    {
      title: '查找项目任务',
      description: '按成员或状态分页读取当前项目的任务摘要，详情用 team_get。',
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
      description: '只在用户要求停止指定任务时使用。若仍在取消中，继续等待实际回执。',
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
        '用 team_wait 或 team_get 给出的交付版本及 reviewToken 逐项验收。须提供独立核查依据，全部通过才能 accept，reject 需说明未达标项和反馈。',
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

        return result(card(activity.task, undefined, undefined, activity.events));
      }),
  );
}
