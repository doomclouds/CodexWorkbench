import {
  parseDelivery,
  type TaskPhase,
  type TaskRecord,
  type TaskRequest,
} from '../../contracts/task.ts';
import type { ProviderKind } from '../../contracts/configuration.ts';
import { parseDshModel } from '../../contracts/dsh.ts';
import { ProviderExecutionError, type ProviderReply } from '../../contracts/provider.ts';
import { SessionBusyError } from '../ports/sessions.ts';
import type { ExecutionObserver, TaskChange, TaskRuntime, TaskStore } from '../ports/tasks.ts';
import { isActive, phaseChange, stop, transition } from './lifecycle.ts';
import { taskChannel } from './communication.ts';

function completed(task: TaskRecord, reply: ProviderReply): TaskChange {
  const { stopReason, text } = reply;
  if (stopReason === 'cancelled') {
    const result = transition(task, 'cancelled', 'finished', '提供方已确认取消');
    result.state.stopReason = stopReason;
    result.state.partialOutput = text || null;

    return result;
  }
  if (stopReason !== 'end_turn' || !text.trim()) {
    const code = stopReason === 'end_turn' ? 'empty_delivery' : stopReason;
    const result = stop(task, 'failed', code, '未收到完整交付');
    result.state.stopReason = stopReason;
    result.state.partialOutput = text || null;

    return result;
  }

  const result = transition(task, 'submitted', 'awaiting_review', '等待主代理验收');
  result.state.submittedAt = result.state.updatedAt;
  result.state.stopReason = stopReason;
  result.delivery = parseDelivery({
    content: text,
    summary: null,
    artifacts: [],
    evidence: [],
    limitations: [],
    submittedAt: result.state.updatedAt,
  });

  return result;
}

function providerFailure(error: unknown, task: TaskRecord, providerKind?: ProviderKind) {
  while (error instanceof SuppressedError) {
    error = error.suppressed;
  }
  if (!(error instanceof ProviderExecutionError)) {
    return null;
  }

  const duration = error.timeoutMs === undefined ? '' : `（${error.timeoutMs / 1000} 秒）`;
  const officialDsh =
    providerKind === 'deepseek-harness' &&
    parseDshModel(task.snapshot?.modelId ?? '')?.source === 'deepseek-official';
  const reasons = {
    provider_timeout: `已达到任务总时限${duration}，请检查提供方和会话配置`,
    provider_control_timeout: `提供方控制请求超时${duration}，请检查提供方和会话配置`,
    provider_disconnected: '与提供方失去连接，请检查提供方和会话配置',
    provider_update_failed: '处理提供方进度失败，请检查提供方和会话配置',
    provider_auth_required: officialDsh
      ? '提供方需要认证，请检查当前系统账户中的 DeepSeek API Key 和提供方配置'
      : '提供方需要认证，请核对所选模型的凭据和提供方认证方式',
    provider_model_unavailable: officialDsh
      ? 'DeepSeek Harness 未提供或未应用所选 DeepSeek API 模型，请检查当前系统账户中的 DeepSeek API Key，刷新模型目录并核对成员配置'
      : '提供方未提供或未应用所选模型，请刷新模型目录并核对成员配置',
    provider_reasoning_effort_unavailable:
      '提供方未提供或未应用所选推理强度，请刷新模型目录并重新选择成员的推理强度',
    credential_unavailable: '无法取得系统凭据，请检查当前系统账户中的 DeepSeek API Key 设置后重试',
    credential_untrusted: '启动入口未获系统凭据授权，请在提供方中核对 DSH 安装并重新设置 API Key',
    provider_request_failed: '提供方请求失败，请检查提供方和会话配置',
  };

  return { code: error.code, message: reasons[error.code] };
}

function failure(
  task: TaskRecord,
  error: unknown,
  partialOutput: string | null,
  providerKind?: ProviderKind,
) {
  if (!isActive(task)) {
    return null;
  }

  const reason = providerFailure(error, task, providerKind);
  if (task.dispatchStartedAt !== null) {
    const outcome =
      task.cancelRequestedAt === null
        ? '未能确认执行结果，请先检查现场'
        : '取消结果未确认，请先检查现场';
    const result = stop(
      task,
      'interrupted',
      reason?.code ?? 'outcome_unknown',
      reason ? `${reason.message}，${outcome}` : outcome,
    );
    result.state.partialOutput = partialOutput;

    return result;
  }
  if (task.cancelRequestedAt !== null) {
    return transition(task, 'cancelled', 'finished', '已在派发前取消');
  }
  if (error instanceof Error && error.message === 'Workspace write access denied.') {
    return stop(
      task,
      'failed',
      'write_denied',
      '写入权限已变更，未派发任务。请核对成员及提供方的权限。',
    );
  }
  if (error instanceof SessionBusyError) {
    return stop(task, 'failed', 'member_busy', '另一进程正在使用该成员会话');
  }
  if (reason) {
    return stop(task, 'failed', reason.code, reason.message);
  }

  return stop(task, 'failed', 'preparation_failed', '准备任务失败，请检查成员、提供方和会话配置');
}

function createObserver(store: TaskStore, id: string, runtime: TaskRuntime) {
  const controller = new AbortController();
  const communication = taskChannel(store, id, controller.signal, () => runtime.newId());
  let timer: ReturnType<typeof setInterval> | undefined;
  let partialOutput: string | null = null;
  let providerKind: ProviderKind | undefined;

  function beforeSend(decide: (task: TaskRecord) => TaskChange) {
    const current = store.change(id, (task) => {
      if (!isActive(task)) {
        return null;
      }
      if (task.cancelRequestedAt !== null) {
        return transition(task, 'cancelled', 'finished', '已在派发前取消');
      }

      return decide(task);
    });

    if (current.status !== 'running') {
      throw new Error('Task is no longer active.');
    }
  }

  function progress(phase: TaskPhase, message: string) {
    store.change(id, (task) => {
      if (task.status !== 'running' || task.phase === 'cancelling') {
        return null;
      }
      if (task.phase === phase) {
        return null;
      }

      return phaseChange(task, phase, message);
    });
  }

  function checkCancellation() {
    if (store.progress(id).phase === 'cancelling') {
      controller.abort();
    }
  }

  const observer: ExecutionObserver = {
    channel: communication.channel,
    signal: controller.signal,
    start(member, provider) {
      providerKind = provider.kind;
      beforeSend((task) => {
        const update = transition(task, 'running', 'preparing', '准备执行');
        update.state.startedAt = update.state.updatedAt;
        update.state.providerId = provider.id;
        update.state.snapshot = {
          memberName: member.name,
          memberAvatar: member.avatar,
          memberRevision: member.revision,
          memberInstructions: member.instructions,
          providerName: provider.name,
          providerRevision: provider.revision,
          modelId: member.modelId,
          reasoningEffort: member.reasoningEffort,
          actualModelId: null,
          actualModelName: null,
          actualReasoningEffort: null,
        };

        return update;
      });
    },
    connecting() {
      beforeSend((task) => phaseChange(task, 'connecting', '连接提供方'));
    },
    opening(previous) {
      beforeSend((task) =>
        previous
          ? phaseChange(task, 'resuming_session', '恢复成员会话')
          : phaseChange(task, 'creating_session', '创建成员会话'),
      );
    },
    configuring(binding) {
      beforeSend((task) => {
        const result = phaseChange(task, 'configuring', '应用成员配置');
        result.state.sessionId = binding.sessionId;

        return result;
      });
    },
    dispatch(options) {
      beforeSend((task) => {
        const result = phaseChange(task, 'prompting', '发送任务');
        if (!task.snapshot) {
          throw new Error('Missing execution snapshot.');
        }

        const model = options.find((item) => item.id === 'model');
        const selected = model?.choices.find((choice) => choice.value === model.currentValue);
        result.state.dispatchStartedAt = result.state.updatedAt;
        result.state.snapshot = {
          ...task.snapshot,
          communication: communication.available(),
          actualModelId: model?.currentValue ?? null,
          actualModelName: selected?.name.trim() ? selected.name : null,
          actualReasoningEffort:
            options.find((item) => item.id === 'reasoning_effort')?.currentValue ?? null,
        };

        return result;
      });
      timer = setInterval(() => {
        try {
          checkCancellation();
        } catch (error) {
          controller.abort(error);
        }
      }, 200);
    },
    onActivity(activity) {
      store.change(id, (task) => {
        if (task.status !== 'running' || task.phase === 'cancelling') {
          return null;
        }

        const phase = activity.toolsActive ? 'tool_call' : 'working';
        const update = phaseChange(task, phase, activity.message);
        update.kind = activity.kind;

        return update;
      });
    },
    onPartial(text) {
      partialOutput = text || null;
    },
    completed(reply) {
      clearInterval(timer);
      progress('delivering', '正在接收结果');
      store.change(id, (task) => {
        if (
          reply.stopReason === 'cancelled' &&
          controller.signal.aborted &&
          task.cancelRequestedAt === null
        ) {
          const result = stop(
            task,
            'failed',
            'control_read_failed',
            '读取取消请求失败，提供方已停止',
          );
          result.state.stopReason = reply.stopReason;
          result.state.partialOutput = reply.text || null;

          return result;
        }

        return completed(task, reply);
      });
    },
  };

  return {
    observer,
    partialOutput: () => partialOutput,
    providerKind: () => providerKind,
    dispose: () => {
      clearInterval(timer);
      controller.abort();
    },
  };
}

export async function executeTask(
  store: TaskStore,
  runtime: TaskRuntime,
  id: string,
  request: TaskRequest,
) {
  const { observer, partialOutput, providerKind, dispose } = createObserver(store, id, runtime);
  const { objective, instructions, scope, references, acceptanceCriteria, title } = request;
  const text = JSON.stringify({
    title,
    objective,
    instructions,
    scope,
    references,
    acceptanceCriteria,
  });

  try {
    await runtime.run(request.memberId, text, observer, scope.access);
  } catch (error) {
    store.change(id, (current) => failure(current, error, partialOutput(), providerKind()));
  } finally {
    dispose();
  }
}
