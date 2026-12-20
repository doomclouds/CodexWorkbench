import { useEffect, useState } from 'react';
import { Folder } from 'lucide-react';
import type { CatalogFolderLifecycle, DeletedCatalogFolder } from '../../data/catalog/index.js';
import { Button } from '../../ui/base/index.js';
import { describeRecycleError } from './recycle-bin-commands.js';
import {
  RecycleRowActions,
  RecycleRowTime,
  recycleDate,
  recycleFullTime,
  recycleShortTime,
} from './RecycleRows.js';
import type { useRecycleFolderActions } from './useRecycleFolderActions.js';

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
              message: describeRecycleError(error),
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

function describeBatch(batch: DeletedCatalogFolder) {
  const project =
    batch.originalProjectName ?? (batch.originalProjectId ? '名称不可用' : '未归属项目');
  const parents = batch.originalPath.slice(0, -1);
  const parentPath = parents.map(({ name }) => name).join(' / ');
  const originalLocation = parentPath || (batch.originalPath.length ? '资料库根目录' : '未记录');
  const path = parents
    .filter(({ folderId }) => folderId !== batch.originalProjectId)
    .map(({ name }) => name)
    .join(' / ');
  const location = project + ' / ' + (path || (batch.originalPath.length ? '根目录' : '未记录'));
  const date = recycleDate(batch.trashedAtMillis);
  const when = date ? '删除于 ' + recycleFullTime(date) : '删除时间未记录';
  const description = `原项目：${project} · 原位置：${originalLocation} · ${when}`;

  return { batch, location, date, description };
}

export function describeSameNameBatch(
  batch: DeletedCatalogFolder,
  directory: readonly DeletedCatalogFolder[],
) {
  const { name } = batch.folder;
  const others = directory.filter(
    ({ batchId, folder }) => batchId !== batch.batchId && folder.name === name,
  );

  if (!others.length) {
    return undefined;
  }

  const { description } = describeBatch(batch);
  const identical = others.some((other) => describeBatch(other).description === description);

  return description + (identical ? ' · 批次 ' + batch.batchId : '');
}

export function RecycleFolders({
  directory,
  actions,
  busy,
  onPurge,
}: {
  readonly directory: ReturnType<typeof useRecycleFolders>;
  readonly actions: ReturnType<typeof useRecycleFolderActions>;
  readonly busy: boolean;
  readonly onPurge: (batch: DeletedCatalogFolder, trigger: HTMLButtonElement) => void;
}) {
  const { list, matches } = directory;
  const { error, notice } = actions;
  const hasFeedback = Boolean(error || notice);
  if (list.kind === 'ready' && !matches.length && !hasFeedback) {
    return null;
  }

  const rows = matches.map(describeBatch);
  const labelCounts = new Map<string, number>();
  const nameCounts = new Map<string, number>();
  for (const { batch, description } of rows) {
    const label = batch.folder.name + description;
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    nameCounts.set(batch.folder.name, (nameCounts.get(batch.folder.name) ?? 0) + 1);
  }

  return (
    <section className="studio-recycle-folders" aria-label="已回收的文件夹">
      {notice && (
        <p className="studio-recycle-folder-feedback" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="studio-recycle-folder-feedback" role="alert">
          {error}
        </p>
      )}
      {list.kind === 'loading' && !matches.length && (
        <p className="studio-recycle-folder-feedback" role="status">
          正在读取文件夹
        </p>
      )}
      {list.kind === 'error' && (
        <div className="studio-recycle-folder-feedback" role="alert">
          {'读取文件夹失败。' + list.message}{' '}
          <Button label="重新读取文件夹" onActivate={() => directory.refresh()} />
        </div>
      )}
      {rows.map(({ batch, location, date, description }) => {
        const { name } = batch.folder;
        const identical = (labelCounts.get(name + description) ?? 0) > 1;
        const ambiguous = (nameCounts.get(name) ?? 0) > 1;
        const detail = description + (identical ? ' · 批次 ' + batch.batchId : '');
        const compactLocation =
          location +
          (date ? ' · ' + recycleShortTime(date, true) : '') +
          (identical ? ' · ' + batch.batchId : '');
        const displayName = name + (ambiguous ? ' · ' + detail : '');
        return (
          <article className="studio-recycle-folder studio-recycle-list-row" key={batch.batchId}>
            <div className="studio-recycle-folder-name">
              <Folder size={22} aria-hidden="true" />
              <div className="studio-recycle-folder-title">
                <h3 title={name}>{name}</h3>
                {ambiguous && (
                  <span className="studio-recycle-folder-disambiguation" title={detail}>
                    {compactLocation}
                  </span>
                )}
              </div>
              {!batch.recursive && <span className="studio-recycle-folder-kind">已解散</span>}
              {identical && (
                <span className="studio-recycle-folder-kind" title={detail}>
                  {batch.batchId}
                </span>
              )}
            </div>
            <span className="studio-recycle-list-location" title={location}>
              {location}
            </span>
            <RecycleRowTime date={date} includeTime />
            <RecycleRowActions
              name={displayName}
              restoreLabel={'恢复文件夹：' + name + ' · ' + detail}
              purgeLabel={'永久删除文件夹：' + displayName}
              description={detail}
              disabled={busy || list.kind !== 'ready'}
              onRestore={() => actions.restore(batch)}
              onPurge={(trigger) => onPurge(batch, trigger)}
            />
          </article>
        );
      })}
    </section>
  );
}
