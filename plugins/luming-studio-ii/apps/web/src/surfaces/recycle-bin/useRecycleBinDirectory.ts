import { useEffect, useState } from 'react';
import type { CatalogManagementService, CatalogWorkItem } from '../../data/catalog/index.js';
import { readRecycleWorks, toRecycleTarget } from './recycle-bin-commands.js';

interface DirectorySnapshot {
  readonly works: readonly CatalogWorkItem[];
  readonly nextCursor?: string;
  readonly status: 'loading' | 'ready' | 'failed';
  readonly error?: string;
}

interface DirectoryRequest {
  readonly query: string;
  readonly cursor?: string;
  readonly delay?: number;
}

const pageSize = 60;
const searchDelay = 180;

function mergeWorks(previous: readonly CatalogWorkItem[], incoming: readonly CatalogWorkItem[]) {
  const byId = new Map(previous.map((item) => [toRecycleTarget(item).key, item]));
  for (const item of incoming) {
    byId.set(toRecycleTarget(item).key, item);
  }

  return [...byId.values()];
}

export function useRecycleBinDirectory(
  management: CatalogManagementService,
  initialQuery = '',
  includeHtmlPages = false,
  includeWorkbooks = false,
  includeDocuments = false,
) {
  const [request, setRequest] = useState<DirectoryRequest>(() => ({ query: initialQuery }));
  const [snapshot, setSnapshot] = useState<DirectorySnapshot>({ works: [], status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const { query, cursor, delay } = request;

    function read() {
      Promise.resolve()
        .then(() => {
          signal.throwIfAborted();
          return readRecycleWorks(
            management,
            includeHtmlPages,
            {
              query: query.trim(),
              order: 'recent',
              pageSize,
              cursor,
              ...(includeWorkbooks && { includeWorkbooks }),
              ...(includeDocuments && { includeDocuments }),
            },
            signal,
          );
        })
        .then((page) => {
          if (signal.aborted) {
            return;
          }

          setSnapshot((previous) => ({
            status: 'ready',
            works: cursor ? mergeWorks(previous.works, page.items) : page.items,
            nextCursor: page.nextCursor,
          }));
        })
        .catch((cause: unknown) => {
          if (signal.aborted) {
            return;
          }

          setSnapshot((previous) => ({
            ...previous,
            status: 'failed',
            error: cause instanceof Error ? cause.message : '无法读取回收站。',
          }));
        });
    }

    const timer = delay ? setTimeout(read, delay) : undefined;
    if (!delay) {
      read();
    }

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [management, request, includeHtmlPages, includeWorkbooks, includeDocuments]);

  function changeQuery(query: string) {
    if (query === request.query) {
      return;
    }

    setSnapshot({ works: [], status: 'loading' });
    setRequest({ query, delay: query.trim() ? searchDelay : undefined });
  }

  function refresh(removedIds: readonly string[] = []) {
    const removed = new Set(removedIds);
    setSnapshot((previous) => ({
      works: previous.works.filter((work) => !removed.has(toRecycleTarget(work).key)),
      status: 'loading',
    }));
    setRequest({ query: request.query });
  }

  function loadMore() {
    if (!snapshot.nextCursor || snapshot.status === 'loading') {
      return;
    }

    setSnapshot({ ...snapshot, status: 'loading', error: undefined });
    setRequest({ query: request.query, cursor: snapshot.nextCursor });
  }

  function retry() {
    setSnapshot({ ...snapshot, status: 'loading', error: undefined });
    setRequest({ ...request, delay: undefined });
  }

  return { ...snapshot, query: request.query, changeQuery, refresh, loadMore, retry };
}
