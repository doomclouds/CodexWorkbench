import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ParsedCommand } from '../../contracts/admin.ts';
import { ProviderExecutionError, type ProviderFailureCode } from '../../contracts/provider.ts';
import { TeamError } from '../context.ts';

const reasons: [RegExp, string][] = [
  [/^DSH model channel disabled\.$/u, '原渠道已停用，请重新选择 DeepSeek API 模型。'],
  [/workspace write|workspace-write/iu, '请先核对 DSH 提供方的权限上限和成员默认权限。'],
  [/^ACP authentication required$/u, '请核对所选模型的凭据和提供方认证方式后重新检测。'],
  [
    /^DeepSeek Harness entry not found\.$/u,
    '未找到 DeepSeek Harness，请检查安装或手动指定启动入口。',
  ],
  [/provider diagnostic is already in progress/iu, '已有检测正在进行，结果会自动更新。'],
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

const providerReasons: Partial<Record<ProviderFailureCode, string>> = {
  provider_model_unavailable:
    '提供方未提供或未应用所选模型，请核对提供方凭据，刷新模型目录并重新选择。',
  provider_reasoning_effort_unavailable:
    '提供方未提供或未应用所选推理强度，请刷新模型目录并重新选择。',
  credential_unavailable: '无法取得系统凭据，请检查当前系统账户中的 DeepSeek API Key 设置后重试。',
  credential_untrusted: '启动入口未获系统凭据授权，请在提供方中核对 DSH 安装并重新设置 API Key。',
};

export function revisionConflictMessage(action?: ParsedCommand['action']) {
  if (action === 'deleteMember' || action === 'deleteProvider') {
    const target = action === 'deleteMember' ? '成员' : '提供方';
    return `${target}未删除。目标配置已变更，请核对最新信息后重新确认删除。`;
  }
  return '配置版本冲突，请重新读取最新版本并核对草稿。';
}

function failureMessage(error: unknown, action?: ParsedCommand['action']) {
  const message = error instanceof Error ? error.message : '';
  if (error instanceof TeamError) {
    return message;
  }
  if (error instanceof ProviderExecutionError && providerReasons[error.code]) {
    return providerReasons[error.code];
  }
  if (/revision conflict/iu.test(message)) {
    return revisionConflictMessage(action);
  }

  return reasons.find(([pattern]) => pattern.test(message))?.[1];
}

export async function managed(
  run: () => CallToolResult | Promise<CallToolResult>,
  action?: ParsedCommand['action'],
): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    const reason = failureMessage(error, action);
    return {
      isError: true,
      content: [{ type: 'text', text: reason ?? '操作未完成，请检查团队配置和提供方状态。' }],
    };
  }
}
