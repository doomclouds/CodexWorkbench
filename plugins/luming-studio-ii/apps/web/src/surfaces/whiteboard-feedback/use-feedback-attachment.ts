import { useEffect, useRef, useState } from 'react';
import type { FeedbackOperation } from '../../data/feedback/index.js';
import type { WhiteboardFeedbackSurfaceProps } from './contracts.js';

interface AttachmentTarget {
  readonly threadId: string;
  readonly threadVersion: bigint;
}

interface PendingAttachment extends AttachmentTarget {
  readonly commandId: string;
  readonly saved: boolean;
  readonly resetRequestId?: string;
  resetCommandId?: string;
  cancelCommandId?: string;
  cancelling?: boolean;
  requestId?: string;
  claimId?: string;
  claimAccepted?: boolean;
  confirmId?: string;
  delivered?: boolean;
}

type AttachOptions = Pick<
  WhiteboardFeedbackSurfaceProps,
  'boardId' | 'createCommandId' | 'onAttachThread' | 'service'
> & { readonly onChanged: () => void };

function failureMessage(error: unknown) {
  return error instanceof Error ? error.message : '未收到附加确认。';
}

export function useFeedbackAttachment({
  boardId,
  createCommandId,
  onAttachThread,
  service,
  onChanged,
}: AttachOptions) {
  const [pending, setPending] = useState<Readonly<PendingAttachment>>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const active = useRef<AbortController>(undefined);

  useEffect(() => () => active.current?.abort(), [boardId]);

  async function applyReceipt(
    commandId: string,
    operation: FeedbackOperation,
    signal: AbortSignal,
  ) {
    const receipt = await service.apply({ boardId, commandId, operation }, signal);
    signal.throwIfAborted();
    return receipt;
  }

  async function apply(commandId: string, operation: FeedbackOperation, signal: AbortSignal) {
    const receipt = await applyReceipt(commandId, operation, signal);
    if (receipt.kind === 'rejected') {
      if (receipt.reason === 'attachmentClaimed') {
        throw new Error(
          '这条备注已有待确认的附加操作。请先核对 Codex 草稿，原操作开始两分钟后可重新附加。',
        );
      }

      throw new Error('备注已发生变化或附加权限不可用。请重新打开这条备注。');
    }
  }

  async function deliver(attachment: PendingAttachment, signal: AbortSignal) {
    const { threadId, threadVersion, commandId } = attachment;
    if (attachment.resetRequestId) {
      const id = (attachment.resetCommandId ??= createCommandId());
      await apply(
        id,
        { kind: 'resetAttachmentClaim', threadId, requestId: attachment.resetRequestId },
        signal,
      );
    }
    await apply(
      commandId,
      { kind: 'requestAttachment', threadId, expectedVersion: threadVersion },
      signal,
    );
    onChanged();
    if (!onAttachThread) {
      return '已请求房主在 Codex 中附加。';
    }

    const { thread } = await service.getThread({ boardId, threadId, pageSize: 1 }, signal);
    signal.throwIfAborted();
    const queued = thread.attachment;
    if (!queued || queued.threadVersion !== threadVersion) {
      throw new Error('找不到这次待附加请求。请重新打开备注。');
    }
    if (queued.state === 'attached') {
      return '已附加到 Codex 对话。';
    }

    const { requestId } = queued;
    attachment.requestId = requestId;
    const claimId = (attachment.claimId ??= createCommandId());
    await apply(claimId, { kind: 'claimAttachment', threadId, requestId }, signal);
    attachment.claimAccepted = true;
    if (!attachment.delivered) {
      await onAttachThread({ boardId, threadId, threadVersion, commandId: requestId, signal });
      attachment.delivered = true;
    }
    const confirmId = (attachment.confirmId ??= createCommandId());
    await apply(confirmId, { kind: 'confirmAttachment', threadId, requestId, claimId }, signal);
    onChanged();

    return '已附加到 Codex 对话。';
  }

  async function release(attachment: PendingAttachment, signal: AbortSignal) {
    const { threadId, requestId, claimId, delivered } = attachment;
    if (!requestId || !claimId) {
      return '已放弃本次附加。';
    }

    if (delivered) {
      const confirmId = (attachment.confirmId ??= createCommandId());
      const receipt = await applyReceipt(
        confirmId,
        { kind: 'confirmAttachment', threadId, requestId, claimId },
        signal,
      );

      if (receipt.kind === 'rejected') {
        if (receipt.reason === 'notFound' || receipt.reason === 'attachmentClaimed') {
          onChanged();
          return '已附加到 Codex 草稿，原备注或待附加请求已变化，无需再次附加。';
        }
        throw new Error('备注已附加，暂未确认附加状态，请重试。');
      }
      onChanged();
      return '已确认备注附加到 Codex 对话，无需再次附加。';
    }

    if (!attachment.claimAccepted) {
      const receipt = await applyReceipt(
        claimId,
        { kind: 'claimAttachment', threadId, requestId },
        signal,
      );

      if (receipt.kind === 'rejected') {
        if (receipt.reason === 'attachmentClaimed') {
          onChanged();
          return '已放弃本次附加尝试，其他面板的处理状态保留。';
        }
        if (receipt.reason === 'notFound' || receipt.reason === 'versionChanged') {
          onChanged();
          return '已放弃本次附加，原备注或待附加请求已变化。';
        }
        throw new Error('未能确认放弃附加，请重试。');
      }
      attachment.claimAccepted = true;
    }

    const cancelId = (attachment.cancelCommandId ??= createCommandId());
    const receipt = await applyReceipt(
      cancelId,
      { kind: 'resetAttachmentClaim', threadId, requestId, claimId },
      signal,
    );

    if (receipt.kind === 'rejected') {
      if (receipt.reason === 'attachmentClaimed') {
        onChanged();
        return '已放弃本次附加尝试，其他面板的处理状态保留。';
      }
      if (receipt.reason === 'notFound') {
        onChanged();
        return '已放弃本次附加，原备注或待附加请求已变化。';
      }
      throw new Error('未能确认放弃附加，请重试。');
    }
    onChanged();
    return '已放弃本次附加，备注仍待处理。请核对 Codex 草稿后再附加。';
  }

  function run(input: Readonly<PendingAttachment>) {
    if (active.current) {
      return;
    }

    const attachment = { ...input };
    const controller = new AbortController();
    active.current = controller;
    setPending({ ...attachment });
    setBusy(true);
    setFailure(undefined);
    setNotice(undefined);
    const { signal } = controller;
    const operation = attachment.cancelling ? release : deliver;
    operation(attachment, signal)
      .then((result) => {
        if (!signal.aborted) {
          setNotice(result);
          setPending(undefined);
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          setPending({ ...attachment });
          setFailure(failureMessage(error));
        }
      })
      .finally(() => {
        if (!signal.aborted) {
          active.current = undefined;
          setBusy(false);
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          setPending({ ...attachment });
          setFailure(failureMessage(error));
        }
      });
  }

  function request(target: AttachmentTarget, saved = false, resetRequestId?: string) {
    if (active.current || pending) {
      return;
    }

    try {
      run({ ...target, commandId: createCommandId(), saved, resetRequestId });
    } catch (error) {
      setFailure(failureMessage(error));
    }
  }

  function retry() {
    if (pending) {
      run(pending);
    }
  }

  function cancel() {
    if (!active.current) {
      if (pending) {
        run({ ...pending, cancelling: true });
      }
    }
  }

  return {
    canDeliver: onAttachThread !== undefined,
    actionLabel: onAttachThread ? '附加到 Codex 对话' : '请求房主附加到 Codex',
    notice,
    busy,
    failure,
    pending,
    request,
    retry,
    cancel,
  };
}

export type FeedbackAttachment = ReturnType<typeof useFeedbackAttachment>;
