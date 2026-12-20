import { useEffect, useRef, useState } from 'react';
import type {
  BoardFeedbackService,
  FeedbackCommand,
  FeedbackOperation,
  FeedbackReceipt,
  FeedbackRejection,
} from '../../data/feedback/index.js';

type AppliedFeedback = Extract<FeedbackReceipt, { readonly kind: 'applied' }>;

interface FeedbackCommandOptions {
  readonly boardId: string;
  readonly service: BoardFeedbackService;
  readonly createCommandId: () => string;
  readonly onApplied: (
    result: AppliedFeedback,
    operation: FeedbackOperation,
    attach: boolean,
  ) => void;
}

interface FeedbackSubmission {
  readonly command: FeedbackCommand;
  readonly attach: boolean;
}

type FeedbackProgress =
  | { readonly kind: 'saving' }
  | { readonly kind: 'unknown'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string; readonly reason: FeedbackRejection };

const rejectionText: Record<FeedbackRejection, string> = {
  invalidText: '备注内容为空或超过长度上限。',
  invalidAnchor: '备注位置已不可用，请重新选择。',
  targetChanged: '目标位置已变化，请重新选择后再提交。',
  notFound: '此备注或回复已不存在。',
  forbidden: '当前权限无法执行此操作。',
  versionChanged: '其他成员已修改这条备注，请刷新后再编辑。',
  commandIdReuse: '本次操作与已有回执不一致，请重新提交。',
  attachmentClaimed: '这条备注已有附加操作，请先核对当前对话草稿。',
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : '未收到保存确认。';
}

export function useFeedbackCommand({
  boardId,
  service,
  createCommandId,
  onApplied,
}: FeedbackCommandOptions) {
  const [progress, setProgress] = useState<FeedbackProgress>();
  const request = useRef<FeedbackSubmission | undefined>(undefined);
  const active = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => active.current?.abort(), []);

  function accept(
    result: FeedbackReceipt | undefined,
    submission: FeedbackSubmission,
    message: string,
  ) {
    if (!result) {
      setProgress({ kind: 'unknown', message });
      return;
    }

    request.current = undefined;
    if (result.kind === 'rejected') {
      setProgress({ kind: 'error', message: rejectionText[result.reason], reason: result.reason });
      return;
    }

    setProgress(undefined);
    onApplied(result, submission.command.operation, submission.attach);
  }

  function run(mode: 'send' | 'lookup') {
    const submission = request.current;
    if (active.current || !submission) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setProgress({ kind: 'saving' });

    function unknown(error: unknown) {
      if (!signal.aborted) {
        setProgress({ kind: 'unknown', message: errorText(error) });
      }
    }

    const checkReceipt = async (message: string) => {
      const { boardId, commandId } = submission.command;
      try {
        const result = await service.getReceipt(boardId, commandId, signal);
        signal.throwIfAborted();
        accept(result, submission, message);
      } catch (error) {
        unknown(error);
      }
    };

    const send = async () => {
      try {
        const result = await service.apply(submission.command, signal);
        signal.throwIfAborted();
        accept(result, submission, '');
      } catch (error) {
        if (!signal.aborted) {
          await checkReceipt(errorText(error));
        }
      }
    };

    const pending = mode === 'send' ? send() : checkReceipt('暂无此操作的保存回执。');
    pending
      .finally(() => {
        if (active.current === controller) {
          active.current = undefined;
        }
      })
      .catch(unknown);
  }

  function submit(operation: FeedbackOperation, attach = false) {
    if (!request.current) {
      const command = { boardId, commandId: createCommandId(), operation };
      request.current = { command, attach };
      run('send');
    }
  }

  function clearError() {
    if (!request.current) {
      setProgress(undefined);
    }
  }

  return { progress, submit, clearError, retry: () => run('send'), check: () => run('lookup') };
}
