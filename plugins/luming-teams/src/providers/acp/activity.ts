import type { SessionNotification, ToolCall } from '@agentclientprotocol/sdk';
import type { PromptActivity } from '../../core/ports/provider.ts';

const toolNames = new Map([
  ['read', '读取文件'],
  ['read_image', '读取图片'],
  ['write', '写入文件'],
  ['edit', '编辑文件'],
  ['str_replace_editor', '文件编辑器'],
  ['apply_patch', '应用补丁'],
  ['grep', '搜索文本'],
  ['glob', '搜索文件'],
  ['bash', '运行命令'],
  ['pwsh', '运行 PowerShell 命令'],
  ['web_search', '网页搜索'],
  ['web_fetch', '读取网页'],
]);

const toolKinds = new Map([
  ['read', '读取文件'],
  ['edit', '编辑文件'],
  ['delete', '删除文件'],
  ['move', '移动文件'],
  ['search', '搜索'],
  ['execute', '运行命令'],
  ['think', '分析'],
  ['fetch', '获取资料'],
  ['switch_mode', '切换模式'],
]);

const fileFields = new Map([
  ['read', 'file_path'],
  ['read_image', 'file_path'],
  ['write', 'file_path'],
  ['edit', 'file_path'],
  ['str_replace_editor', 'path'],
]);

function safeFilename(call: ToolCall) {
  const field = fileFields.get(call.title);
  const input = call.rawInput;
  if (!field || !input || typeof input !== 'object') {
    return null;
  }
  if (!Object.hasOwn(input, field)) {
    return null;
  }

  const path = (input as Record<string, unknown>)[field];
  if (typeof path !== 'string' || !/^(?:[A-Za-z]:)?[\p{L}\p{N}\p{M}_. /\\-]+$/u.test(path)) {
    return null;
  }

  const filename = path.split(/[\\/]/u).at(-1) ?? '';
  if (
    filename.length > 80 ||
    !/^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_. -]*\.[A-Za-z][A-Za-z0-9]{0,11}$/u.test(filename)
  ) {
    return null;
  }

  return filename;
}

function toolLabel(call: ToolCall) {
  const name = toolNames.get(call.title) ?? toolKinds.get(call.kind ?? '') ?? '使用工具';
  const filename = safeFilename(call);
  return filename ? `${name} ${filename}` : name;
}

type Update = SessionNotification['update'];
type ActivityKind = PromptActivity['kind'];

const heartbeatIntervalMs = 15_000;

export function createActivityTracker() {
  const tools = new Map<string, { label: string; finished: boolean }>();
  let activeTools = 0;
  let lastKind: ActivityKind | undefined;
  let lastAt = 0;

  function activity(kind: ActivityKind, message: string): PromptActivity {
    if (kind !== 'heartbeat') {
      lastKind = kind;
    }
    lastAt = Date.now();
    return { kind, message, toolsActive: activeTools > 0 };
  }

  function heartbeat(message: string) {
    return Date.now() - lastAt >= heartbeatIntervalMs ? [activity('heartbeat', message)] : [];
  }

  function textActivity(kind: 'analysis' | 'reply', message: string) {
    return lastKind === kind ? heartbeat(message) : [activity(kind, message)];
  }

  function observe(update: Update): PromptActivity[] {
    if (
      update.sessionUpdate === 'agent_thought_chunk' ||
      update.sessionUpdate === 'agent_message_chunk'
    ) {
      if (update.content.type === 'text' && !update.content.text.trim()) {
        return [];
      }

      return update.sessionUpdate === 'agent_thought_chunk'
        ? textActivity('analysis', '正在分析任务')
        : textActivity('reply', '正在生成回复');
    }

    if (update.sessionUpdate !== 'tool_call' && update.sessionUpdate !== 'tool_call_update') {
      return [];
    }

    const events: PromptActivity[] = [];
    if (update.sessionUpdate === 'tool_call' && !tools.has(update.toolCallId)) {
      const label = toolLabel(update);
      tools.set(update.toolCallId, { label, finished: false });
      activeTools += 1;
      events.push(activity('tool_started', `开始${label}`));
    }
    const tool = tools.get(update.toolCallId);
    if (!tool || tool.finished) {
      return events;
    }

    if (update.status === 'completed' || update.status === 'failed') {
      tool.finished = true;
      activeTools -= 1;
      events.push(
        update.status === 'completed'
          ? activity('tool_completed', `${tool.label}已完成`)
          : activity('tool_failed', `${tool.label}失败`),
      );
    } else if (events.length === 0 && update.status === 'in_progress') {
      return heartbeat(`正在${tool.label}`);
    }

    return events;
  }

  return { observe };
}
