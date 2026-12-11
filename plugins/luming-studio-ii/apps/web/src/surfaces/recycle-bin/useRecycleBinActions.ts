import { useEffect, useRef, useState } from 'react';
import type {
  CatalogHtmlPageActions,
  CatalogDocumentActions,
  CatalogWorkbookActions,
  CatalogManagementService,
  CatalogWorkItem,
} from '../../data/catalog/index.js';
import {
  collectPurgeScope,
  describePurgeRejection,
  describeRecycleError,
  manageRecycledDocument,
  purgeRecycleTargets,
  recoverRecycleReceipt,
  toRecycleTarget,
  type PurgeFailure,
  type PurgeScope,
  type RecycleTarget,
} from './recycle-bin-commands.js';

type RecycleActivity = 'restoring' | 'preparing' | 'purging';

interface RecycleNotice {
  readonly kind: 'error' | 'success';
  readonly message: string;
}

interface RecycleActionsOptions {
  readonly works: readonly CatalogWorkItem[];
  readonly management: CatalogManagementService;
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly workbooks?: CatalogWorkbookActions;
  readonly documents?: CatalogDocumentActions;
  readonly createCommandId: () => string;
  readonly refresh: (removedIds?: readonly string[]) => void;
}

function selectionWithin(
  works: readonly CatalogWorkItem[],
  selected: ReadonlySet<string>,
): ReadonlySet<string> {
  const visible = works
    .map(toRecycleTarget)
    .filter(({ canManage, key }) => canManage && selected.has(key));

  return new Set(visible.map(({ key }) => key));
}

export function useRecycleBinActions({
  works,
  management,
  htmlPages,
  workbooks,
  documents,
  createCommandId,
  refresh,
}: RecycleActionsOptions) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [previousWorks, setPreviousWorks] = useState(works);
  const [confirmation, setConfirmation] = useState<PurgeScope>();
  const [failures, setFailures] = useState<readonly PurgeFailure[]>([]);
  const [notice, setNotice] = useState<RecycleNotice>();
  const [activity, setActivity] = useState<RecycleActivity>();
  const pending = useRef<AbortController>(undefined);

  if (works !== previousWorks) {
    setPreviousWorks(works);
    setSelected(selectionWithin(works, selected));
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

  function prepareEmpty() {
    run('preparing', async (signal) => {
      const targets = await collectPurgeScope(
        management,
        Boolean(htmlPages),
        signal,
        Boolean(workbooks),
        Boolean(documents),
      );
      signal.throwIfAborted();

      if (targets.length) {
        setConfirmation({ all: true, targets });
      } else {
        setNotice({ kind: 'success', message: '回收站已经为空。' });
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
        management,
        htmlPages,
        targets,
        createCommandId,
        signal,
        workbooks,
        documents,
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
      await manageRecycledDocument(
        htmlPages,
        target,
        commandId,
        'restore',
        signal,
        workbooks,
        documents,
      );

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
