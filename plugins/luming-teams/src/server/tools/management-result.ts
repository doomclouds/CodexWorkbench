import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { TeamError } from '../context.ts';

const reasons: [RegExp, string][] = [
  [/revision conflict/iu, '配置版本冲突，请重新读取最新版本并核对草稿。'],
  [/UNIQUE constraint failed: members/iu, '已存在同名成员，请换一个职位名。'],
  [/UNIQUE constraint failed: providers/iu, '已存在同名提供方，请换一个名称。'],
  [/existing members/iu, '此提供方仍有关联成员，请先处理成员引用。'],
  [/existing (session bindings|tasks)/iu, '已有项目会话或任务历史，不能删除或更换关联。可以停用。'],
  [/^Unknown member:/u, '未找到成员，请刷新目录。'],
  [/^Unknown provider:/u, '未找到提供方，请刷新目录。'],
  [/^Unknown task:/u, '当前项目中找不到该任务。'],
  [
    /^Provider launch settings cannot contain inline credentials\./u,
    '启动设置不能直接包含凭据，请使用外部配置。',
  ],
  [
    /does not point to a file|entry path|absolute path|ENOENT/iu,
    '请检查提供方的本机绝对路径和文件是否可用。',
  ],
  [/timeout|timed out/iu, '连接超时，请检查提供方和超时设置。'],
  [/resume|close|protocol version/iu, '提供方的协议版本或会话能力不满足要求。'],
];

export async function managed(
  run: () => CallToolResult | Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const reason =
      error instanceof TeamError
        ? message
        : reasons.find(([pattern]) => pattern.test(message))?.[1];

    return {
      isError: true,
      content: [{ type: 'text', text: reason ?? '操作未完成，请检查团队配置和提供方状态。' }],
    };
  }
}
