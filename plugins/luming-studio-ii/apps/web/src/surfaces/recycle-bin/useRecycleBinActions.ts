import { useEffect, useRef, useState } from 'react';
import {
  collectPurgeScope,
  describePurgeRejection,
  describeRecycleError,
  manageRecycledDocument,
  purgeRecycleTargets,
  recoverRecycleReceipt,
  type PurgeFailure,
  type PurgeScope,
  type RecycleServices,
  type RecycleTarget,
} from './recycle-bin-commands.js';

type RecycleActivity = 'restoring' | 'preparing' | 'purging';

interface RecycleNotice {
  readonly kind: 'error' | 'success';
  readonly message: string;
}

interface RecycleActionsOptions {
  readonly targets: readonly RecycleTarget[];
  readonly services: RecycleServices;
  readonly createCommandId: () => string;
  readonly refresh: (removedIds?: readonly string[]) => void;
}

export function useRecycleBinActions({
  targets,
  services,
  createCommandId,
  refresh,
}: RecycleActionsOptions) {
  const { management, htmlPages, workbooks, documents } = services;
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [previousTargets, setPreviousTargets] = useState(targets);
  const [confirmation, setConfirmation] = useState<PurgeScope>();
  const [failures, setFailures] = useState<readonly PurgeFailure[]>([]);
  const [notice, setNotice] = useState<RecycleNotice>();
  const [activity, setActivity] = useState<RecycleActivity>();
  const pending = useRef<AbortController>(undefined);

  const visible = targets.filter(({ canManage }) => canManage);
  const selectedTargets = visible.filter(({ key }) => selected.has(key));
  if (targets !== previousTargets) {
    setPreviousTargets(targets);
    setSelected(new Set(selectedTargets.map(({ key }) => key)));
  }

  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
    },
    [management, htmlPages, workbooks, documents],
  );

  function run(nextActivity: RecycleActivity, execute: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setActivity(nextActivity);
    setNotice(undefined);

    execute(signal)
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          setNotice({ kind: 'error', message: describeRecycleError(cause) });
        }
      })
      .finally(() => {
        if (pending.current === controller) {
          pending.current = undefined;
          setActivity(undefined);
        }
      });
  }

  function toggleSelection(targets: readonly RecycleTarget[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const { key } of targets) {
        if (checked) {
          next.add(key);
        } else {
          next.delete(key);
        }
      }

      return next;
    });
  }

  function clearSelection() {
    setSelected(new Set());
  }

  function resetQueryState() {
    clearSelection();
    setFailures([]);
    setNotice(undefined);
  }

  function confirmSelected(targets: readonly RecycleTarget[]) {
    if (pending.current || !targets.length) {
      return;
    }

    setNotice(undefined);
    setConfirmation({ all: false, targets });
  }

  function prepareEmpty(worksOnly: boolean) {
    run('preparing', async (signal) => {
      const targets = await collectPurgeScope(services, signal);
      signal.throwIfAborted();

      if (targets.length) {
        setConfirmation({ all: true, targets });
      } else {
        setNotice({
          kind: 'success',
          message: worksOnly ? '没有可单独清空的作品。' : '回收站已经为空。',
        });
      }
    });
  }

  function deleteConfirmed() {
    if (!confirmation) {
      return;
    }

    const { targets } = confirmation;
    run('purging', async (signal) => {
      const { deleted, failures: nextFailures } = await purgeRecycleTargets(
        services,
        targets,
        createCommandId,
        signal,
      );
      signal.throwIfAborted();

      toggleSelection(targets, false);
      toggleSelection(
        nextFailures.map(({ target }) => target),
        true,
      );
      setFailures(nextFailures);
      setConfirmation(undefined);
      if (deleted.length) {
        setNotice({ kind: 'success', message: '已永久删除 ' + deleted.length + ' 项作品。' });
      }

      refresh(deleted);
    });
  }

  function cancelConfirmation() {
    if (!pending.current) {
      setConfirmation(undefined);
    }
  }

  async function restoreWork(target: RecycleTarget, commandId: string, signal: AbortSignal) {
    if (target.kind !== 'board') {
      await manageRecycledDocument(services, target, commandId, 'restore', signal);

      return;
    }

    const { id: boardId, expectedEntryVersion } = target;
    const receipt = await recoverRecycleReceipt(management, commandId, signal, () =>
      management.manageBoard(
        { commandId, boardId, expectedEntryVersion, operation: { kind: 'restore' } },
        signal,
      ),
    );
    signal.throwIfAborted();

    if (receipt.kind === 'rejected') {
      throw new Error(describePurgeRejection(receipt.reason));
    }
    if (receipt.kind !== 'changed' || receipt.board.boardId !== boardId) {
      throw new Error('恢复结果待确认，请先刷新回收站核对。');
    }
  }

  function restore(target: RecycleTarget) {
    run('restoring', async (signal) => {
      await restoreWork(target, createCommandId(), signal);
      signal.throwIfAborted();
      toggleSelection([target], false);
      setFailures((previous) => previous.filter((failure) => failure.target.key !== target.key));
      setNotice({ kind: 'success', message: '作品已恢复。' });
      refresh([target.key]);
    });
  }

  return {
    visible,
    selectedTargets,
    selected,
    failures,
    notice,
    confirmation,
    activity,
    toggleSelection,
    clearSelection,
    resetQueryState,
    confirmSelected,
    prepareEmpty,
    deleteConfirmed,
    cancelConfirmation,
    restore,
    dismissNotice: () => setNotice(undefined),
  };
}
