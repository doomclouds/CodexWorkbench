import { useEffect, useRef, useState } from 'react';
import { Folder, RotateCcw } from 'lucide-react';
import type { CatalogFolderLifecycle, DeletedCatalogFolder } from '../../data/catalog/index.js';
import { Button } from '../../ui/base/index.js';

type FolderList = { batches: readonly DeletedCatalogFolder[] } & (
  | { kind: 'ready' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
);

const initialList: FolderList = { kind: 'loading', batches: [] };

async function readBatches(service: CatalogFolderLifecycle, signal: AbortSignal) {
  const batches = new Map<string, DeletedCatalogFolder>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    signal.throwIfAborted();
    const page = await service.list(
      { pageSize: 50, ...(cursor !== undefined && { cursor }) },
      signal,
    );

    for (const batch of page.batches) {
      batches.set(batch.batchId, batch);
    }

    cursor = page.nextCursor;
    if (cursor !== undefined) {
      if (cursors.has(cursor)) {
        throw new Error('文件夹回收记录的分页位置重复。');
      }

      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  return [...batches.values()];
}

export function useRecycleFolders(query: string, service?: CatalogFolderLifecycle) {
  const [snapshot, setSnapshot] = useState<{
    service?: CatalogFolderLifecycle;
    list: FolderList;
  }>();
  const [generation, setGeneration] = useState(0);
  const list = snapshot?.service === service ? (snapshot?.list ?? initialList) : initialList;
  useEffect(() => {
    if (!service) {
      return;
    }

    const controller = new AbortController();
    readBatches(service, controller.signal)
      .then((batches) => {
        if (!controller.signal.aborted) {
          setSnapshot({ service, list: { kind: 'ready', batches } });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSnapshot((previous) => ({
            service,
            list: {
              kind: 'error',
              batches: previous?.service === service ? previous.list.batches : [],
              message: error instanceof Error ? error.message : String(error),
            },
          }));
        }
      });

    return () => controller.abort();
  }, [service, generation]);

  function refresh(restoredBatchId?: string) {
    setSnapshot({
      service,
      list: {
        kind: 'loading',
        batches: list.batches.filter(({ batchId }) => batchId !== restoredBatchId),
      },
    });
    setGeneration((value) => value + 1);
  }

  const term = query.trim().toLocaleLowerCase();
  const matches = list.batches.filter(({ folder }) =>
    folder.name.toLocaleLowerCase().includes(term),
  );

  return { list, matches, refresh };
}

const deletionTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hourCycle: 'h23',
});

function describeBatch(batch: DeletedCatalogFolder) {
  const project =
    batch.originalProjectName ?? (batch.originalProjectId ? '名称不可用' : '未归属项目');
  const parentPath = batch.originalPath
    .slice(0, -1)
    .map(({ name }) => name)
    .join(' / ');
  const position = parentPath || (batch.originalPath.length ? '资料库根目录' : '未记录');
  const date = new Date(Number(batch.trashedAtMillis));
  const timestamp = Number.isNaN(date.getTime()) ? undefined : date;
  const when = timestamp ? '删除于 ' + deletionTime.format(timestamp) : '删除时间未记录';
  const location = `原项目：${project} · 原位置：${position}`;

  return {
    batch,
    location,
    when,
    dateTime: timestamp?.toISOString(),
    label: `恢复文件夹：${batch.folder.name} · ${location} · ${when}`,
  };
}

export function RecycleFolders({
  service,
  createCommandId,
  directory,
  onRestored,
}: {
  readonly service: CatalogFolderLifecycle;
  readonly createCommandId: () => string;
  readonly directory: ReturnType<typeof useRecycleFolders>;
  readonly onRestored: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const pending = useRef<AbortController>(undefined);
  const commands = useRef(new Map<string, string>());
  useEffect(() => () => pending.current?.abort(), []);

  async function restore(batch: DeletedCatalogFolder) {
    if (pending.current) {
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const commandId = commands.current.get(batch.batchId) ?? createCommandId();
      commands.current.set(batch.batchId, commandId);
      const folder = await service.restore(
        { batchId: batch.batchId, commandId },
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }
      if (folder.folderId !== batch.folder.folderId) {
        throw new Error('恢复回执与选中的文件夹不符。');
      }

      commands.current.delete(batch.batchId);
      setNotice('已恢复文件夹「' + folder.name + '」。');
      directory.refresh(batch.batchId);
      onRestored();
    } catch (cause) {
      if (!controller.signal.aborted) {
        const status = cause instanceof Error && 'status' in cause ? cause.status : undefined;
        if (status === 404 || status === 409) {
          directory.refresh();
        }
        const detail =
          status === 403 ? '当前权限无法恢复此文件夹。' : restoreFailureDetail(status, cause);
        setError('恢复文件夹失败。' + detail);
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = undefined;
        setBusy(false);
      }
    }
  }
  const { list, matches } = directory;

  const feedback = notice || error;
  if (list.kind === 'ready' && !matches.length && !feedback) {
    return null;
  }

  const rows = matches.map(describeBatch);
  const labelCounts = new Map<string, number>();
  for (const { label } of rows) {
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }

  return (
    <section className="studio-recycle-folders" aria-label="已回收的文件夹">
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {list.kind === 'loading' && <p role="status">正在读取文件夹</p>}
      {list.kind === 'error' && (
        <div role="alert">
          {'读取文件夹失败。' + list.message}{' '}
          <Button label="重新读取文件夹" onActivate={() => directory.refresh()} />
        </div>
      )}
      {rows.map(({ batch, location, when, dateTime, label }) => {
        const batchLabel = (labelCounts.get(label) ?? 0) > 1 ? ` · 批次 ${batch.batchId}` : '';
        return (
          <article className="studio-recycle-folder" key={batch.batchId}>
            <Folder size={19} />
            <div>
              <strong>{batch.folder.name}</strong>
              <p>{location}</p>
              <p>
                {dateTime ? <time dateTime={dateTime}>{when}</time> : when}
                {batchLabel}
              </p>
              <p>
                {batch.recursive
                  ? batch.counts.folders +
                    ' 个子文件夹 · ' +
                    (batch.counts.boards + batch.counts.htmlPages) +
                    ' 件作品'
                  : '已解散，内容保留在上一级'}
              </p>
            </div>
            <Button
              label={label + batchLabel}
              icon={<RotateCcw size={16} />}
              iconOnly
              disabled={busy || list.kind !== 'ready'}
              onActivate={() => void restore(batch)}
            />
          </article>
        );
      })}
    </section>
  );
}

function restoreFailureDetail(status: unknown, cause: unknown) {
  if (status === 409) {
    return '原位置或成员可能已变化。请确认父文件夹已恢复，并检查原位置的同名文件夹和成员位置。';
  }
  if (status === 404) {
    return '找不到这次删除记录。请在回收站核对当前记录。';
  }

  return cause instanceof Error ? cause.message : String(cause);
}
