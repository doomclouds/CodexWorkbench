import { useEffect, useRef, useState } from 'react';
import type {
  CatalogFolderLifecycle,
  DeletedCatalogFolder,
  FolderPurgePreview,
} from '../../data/catalog/index.js';
import { describeRecycleError } from './recycle-bin-commands.js';

type FolderPurgeConfirmation = { readonly batch: DeletedCatalogFolder } & (
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly error: string; readonly retryable: boolean }
  | { readonly kind: 'ready'; readonly preview: FolderPurgePreview; readonly error?: string }
);

type FolderActivity = 'restoring' | 'previewing' | 'purging';

function errorStatus(error: unknown) {
  return error instanceof Error && 'status' in error ? error.status : undefined;
}

function restoreFailureDetail(cause: unknown, status: unknown) {
  if (status === 403) {
    return '当前权限无法恢复此文件夹。';
  }
  if (status === 409) {
    return '原位置或成员可能已变化。请确认父文件夹已恢复，并检查原位置的同名文件夹和成员位置。';
  }
  if (status === 404) {
    return '找不到这次删除记录。请在回收站核对当前记录。';
  }

  return describeRecycleError(cause);
}

export function useRecycleFolderActions({
  service,
  createCommandId,
  refreshFolders,
  refreshWorks,
}: {
  readonly service?: CatalogFolderLifecycle;
  readonly createCommandId: () => string;
  readonly refreshFolders: (settledBatchId?: string) => void;
  readonly refreshWorks: () => void;
}) {
  const [activity, setActivity] = useState<FolderActivity>();
  const [confirmation, setConfirmation] = useState<FolderPurgeConfirmation>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const pending = useRef<AbortController>(undefined);
  const restoreCommands = useRef(new Map<string, string>());
  const purgeCommands = useRef(new Map<string, { version: string; commandId: string }>());
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
    },
    [service],
  );

  function run(
    nextActivity: FolderActivity,
    execute: (service: CatalogFolderLifecycle, signal: AbortSignal) => Promise<void>,
  ) {
    if (pending.current || !service) {
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setActivity(nextActivity);
    setError(undefined);
    setNotice(undefined);
    execute(service, controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(describeRecycleError(cause));
        }
      })
      .finally(() => {
        if (pending.current === controller) {
          pending.current = undefined;
          setActivity(undefined);
        }
      });
  }

  function finishBatch(batchId: string, message: string) {
    restoreCommands.current.delete(batchId);
    purgeCommands.current.delete(batchId);
    setNotice(message);
    refreshFolders(batchId);
    refreshWorks();
  }

  function restore(batch: DeletedCatalogFolder) {
    return run('restoring', async (current, signal) => {
      try {
        const commandId = restoreCommands.current.get(batch.batchId) ?? createCommandId();
        restoreCommands.current.set(batch.batchId, commandId);
        const folder = await current.restore({ batchId: batch.batchId, commandId }, signal);
        signal.throwIfAborted();
        if (folder.folderId !== batch.folder.folderId) {
          throw new Error('恢复回执与选中的文件夹不符。');
        }

        finishBatch(batch.batchId, '已恢复文件夹「' + folder.name + '」。');
      } catch (cause) {
        if (!signal.aborted) {
          const status = errorStatus(cause);
          if (status === 404 || status === 409) {
            refreshFolders();
          }
          setError('恢复文件夹失败。' + restoreFailureDetail(cause, status));
        }
      }
    });
  }

  function previewPurge(batch: DeletedCatalogFolder) {
    return run('previewing', async (current, signal) => {
      setConfirmation({ kind: 'loading', batch });
      try {
        const preview = await current.previewPurge({ batchId: batch.batchId }, signal);
        signal.throwIfAborted();
        setConfirmation({ kind: 'ready', batch, preview });
      } catch (cause) {
        if (!signal.aborted) {
          const status = errorStatus(cause);
          if (status === 409) {
            refreshFolders(batch.batchId);
            refreshWorks();
          } else if (status === 404) {
            refreshFolders(batch.batchId);
          }
          setConfirmation({
            kind: 'failed',
            batch,
            error:
              status === 409
                ? '该文件夹已恢复。'
                : '读取删除范围失败。' + describeRecycleError(cause),
            retryable: status !== 403 && status !== 404 && status !== 409,
          });
        }
      }
    });
  }

  function confirmPurge() {
    if (confirmation?.kind !== 'ready') {
      return;
    }

    const { batch, preview } = confirmation;
    const { batchId } = batch;
    const expectedVersion = preview.version;
    return run('purging', async (current, signal) => {
      setConfirmation({ kind: 'ready', batch, preview });
      try {
        const previous = purgeCommands.current.get(batchId);
        const commandId =
          previous?.version === expectedVersion ? previous.commandId : createCommandId();
        purgeCommands.current.set(batchId, { version: expectedVersion, commandId });
        await current.purge({ batchId, commandId, expectedVersion }, signal);
        signal.throwIfAborted();

        finishBatch(batchId, '已永久删除文件夹「' + batch.folder.name + '」。');
        setConfirmation(undefined);
      } catch (cause) {
        if (signal.aborted) {
          return;
        }

        const status = errorStatus(cause);
        if (status === 409 || status === 404) {
          purgeCommands.current.delete(batchId);
          refreshFolders();
          refreshWorks();
          setConfirmation({
            kind: 'failed',
            batch,
            error:
              status === 409
                ? '删除范围已变化，请重新读取并确认。'
                : '找不到这次删除记录，请核对回收站。',
            retryable: status === 409,
          });
        } else if (status === 403) {
          setConfirmation({
            kind: 'failed',
            batch,
            error: '当前权限无法永久删除此文件夹。',
            retryable: false,
          });
        } else {
          setConfirmation({
            kind: 'ready',
            batch,
            preview,
            error: '永久删除结果待确认，请重试。' + describeRecycleError(cause),
          });
        }
      }
    });
  }

  function closePurge() {
    if (activity === 'purging') {
      return;
    }

    pending.current?.abort();
    pending.current = undefined;
    setActivity(undefined);
    setConfirmation(undefined);
  }

  return { activity, confirmation, error, notice, restore, previewPurge, confirmPurge, closePurge };
}
