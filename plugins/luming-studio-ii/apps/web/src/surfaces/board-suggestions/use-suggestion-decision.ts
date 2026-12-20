import { useEffect, useRef, useState } from 'react';
import type {
  AcceptSuggestionCommand,
  BoardSuggestion,
  RejectSuggestionCommand,
  SuggestionReviewReceipt,
  SuggestionService,
} from '../../data/suggestions/index.js';
import type { BoardSuggestionsSurfaceProps, SuggestionNotice } from './contracts.js';
import {
  rejectionMessage,
  requestFailure,
  reviewConflict,
  withdrawalConflict,
} from './review-messages.js';

type Decision =
  | {
      readonly kind: 'accept';
      readonly command: AcceptSuggestionCommand;
      readonly wasActive: boolean;
    }
  | { readonly kind: 'reject'; readonly command: RejectSuggestionCommand };

type ReviewAction = 'submit' | 'check' | 'retry';

interface DecisionOptions extends Pick<
  BoardSuggestionsSurfaceProps,
  'boardId' | 'service' | 'createCommandId' | 'onApplied'
> {
  readonly refresh: () => void;
  readonly onConflict: (
    proposalId: string,
    version: bigint,
    optionId: string,
    revision: bigint | undefined,
  ) => void;
}

async function checkAcceptance(
  service: SuggestionService,
  { boardId, commandId }: AcceptSuggestionCommand,
  signal: AbortSignal,
) {
  const receipt = await service.getAcceptReceipt(boardId, commandId, signal);
  signal.throwIfAborted();
  if (receipt?.kind === 'rejected' && receipt.reason === 'forbidden') {
    throw new Error('当前身份无法核对原接受回执。');
  }

  return receipt;
}

async function runAcceptance(
  service: SuggestionService,
  command: AcceptSuggestionCommand,
  action: ReviewAction,
  signal: AbortSignal,
) {
  if (action === 'check') {
    return checkAcceptance(service, command, signal);
  }

  if (action === 'retry') {
    const recorded = await checkAcceptance(service, command, signal);
    if (recorded) {
      return recorded;
    }
  }

  try {
    signal.throwIfAborted();
    return await service.acceptSuggestion(command, signal);
  } catch (error) {
    signal.throwIfAborted();
    const recorded = await checkAcceptance(service, command, signal);
    if (recorded) {
      return recorded;
    }

    throw error;
  }
}

async function review(
  service: SuggestionService,
  decision: Decision,
  action: ReviewAction,
  signal: AbortSignal,
) {
  if (decision.kind === 'reject') {
    await service.rejectSuggestion(decision.command, signal);
    return;
  }

  return await runAcceptance(service, decision.command, action, signal);
}

export function useSuggestionDecision({
  boardId,
  service,
  createCommandId,
  onApplied,
  refresh,
  onConflict,
}: DecisionOptions) {
  const active = useRef<AbortController>(undefined);
  const [recovery, setRecovery] = useState<Decision>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SuggestionNotice>();

  useEffect(() => () => active.current?.abort(), []);

  function finish(attempt: AbortController) {
    if (active.current !== attempt || attempt.signal.aborted) {
      return false;
    }

    active.current = undefined;
    setBusy(false);

    return true;
  }

  function handleResult(decision: Decision, receipt: SuggestionReviewReceipt | undefined) {
    if (decision.kind === 'reject') {
      setRecovery(undefined);
      setNotice({ tone: 'success', message: '已清除建议，保留已应用内容。' });
    } else if (!receipt) {
      setNotice({ tone: 'error', message: '尚未查到原命令回执。' });
      return;
    } else {
      setRecovery(undefined);
      if (receipt.kind === 'applied') {
        setNotice({
          tone: 'success',
          message: decision.wasActive ? '已撤回方案并保存白板。' : '已应用方案并保存白板。',
        });
        onApplied(receipt);
      } else {
        if (receipt.kind === 'conflict') {
          const { proposalId, expectedProposalVersion, optionId } = decision.command;
          onConflict(proposalId, expectedProposalVersion, optionId, receipt.revision);
        }
        const conflictMessage = decision.wasActive ? withdrawalConflict : reviewConflict;
        setNotice({
          tone: 'error',
          message: receipt.kind === 'conflict' ? conflictMessage : rejectionMessage(receipt.reason),
        });
      }
    }

    refresh();
  }

  function start(decision: Decision, action: ReviewAction) {
    if (active.current) {
      return;
    }

    const attempt = new AbortController();
    active.current = attempt;
    setRecovery(decision);
    setBusy(true);
    setNotice(undefined);
    review(service, decision, action, attempt.signal)
      .then((receipt) => {
        if (finish(attempt)) {
          handleResult(decision, receipt);
        }
      })
      .catch((error: unknown) => {
        if (!attempt.signal.aborted) {
          const message = finish(attempt) ? '审阅结果待确认。' : '审阅已确认，界面未能更新。';
          setNotice({ tone: 'error', message: requestFailure(error, message) });
        }
      });
  }

  function handleDecide(proposal: BoardSuggestion, optionId?: string) {
    if (active.current || recovery || proposal.rejected) {
      return;
    }

    try {
      const commandId = createCommandId();
      const command = {
        boardId,
        commandId,
        proposalId: proposal.proposalId,
        expectedProposalVersion: proposal.proposalVersion,
      };
      const decision: Decision = optionId
        ? {
            kind: 'accept',
            command: { ...command, optionId },
            wasActive: proposal.activeOptionIds.includes(optionId),
          }
        : { kind: 'reject', command };
      start(decision, 'submit');
    } catch (error) {
      setNotice({ tone: 'error', message: requestFailure(error, '无法创建审阅命令。') });
    }
  }

  function handleCheck() {
    if (recovery?.kind === 'accept') {
      start(recovery, 'check');
    }
  }

  function handleRetry() {
    if (recovery) {
      start(recovery, 'retry');
    }
  }

  return { busy, recovery, notice, handleDecide, handleCheck, handleRetry };
}
