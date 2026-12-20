import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type {
  CatalogFolder,
  CatalogFolderItem,
  CatalogFolderPage,
  CatalogFolderService,
} from '../../data/catalog/index.js';
import { catalogWorkKey } from '../../data/catalog/index.js';

type FolderId = string | undefined;
type ReadMode = 'refresh' | 'append';

export interface FolderLibraryPage {
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly page?: CatalogFolderPage;
  readonly removed?: boolean;
  readonly error?: string;
  readonly retryMode?: ReadMode;
}

interface Branch {
  contents: FolderLibraryPage;
  viewers: number;
  stale: boolean;
  path?: readonly CatalogFolder[];
  request?: AbortController;
  disconnected?: boolean;
}

const failedConnection =
  /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.|无法连接作品服务，请检查连接后重试。)$/i;
const pageSize = 50;
const loadingPage: FolderLibraryPage = { loading: true, loadingMore: false };
export const workbenchLibraryName = '作品库';

function itemKey(item: CatalogFolderItem) {
  return item.kind === 'folder' ? 'folder:' + item.folder.folderId : catalogWorkKey(item);
}

export function createFolderLibrary(
  service: CatalogFolderService,
  includeHtmlPages = false,
  includeWorkbooks = false,
  includeDocuments = false,
) {
  const branches = new Map<FolderId, Branch>();
  const listeners = new Map<FolderId, Set<() => void>>();
  let recoveryVersion = 0;
  const kinds = {
    ...(includeHtmlPages && { includeHtmlPages }),
    ...(includeWorkbooks && { includeWorkbooks }),
    ...(includeDocuments && { includeDocuments }),
  };

  async function readPages(
    folderId: FolderId,
    previous: CatalogFolderPage | undefined,
    mode: ReadMode,
    signal: AbortSignal,
  ) {
    let offset = mode === 'append' ? previous?.nextOffset : undefined;
    const minimum = mode === 'refresh' ? (previous?.items.length ?? 0) : 0;
    let lastPage = mode === 'append' ? previous : undefined;
    let items: Map<string, CatalogFolderItem> | undefined;
    let loaded = 0;
    do {
      signal.throwIfAborted();
      const size = minimum - loaded >= pageSize * 2 ? pageSize * 2 : pageSize;
      const page = await service.listFolder({ folderId, pageSize: size, offset, ...kinds }, signal);

      if (page.nextOffset !== undefined && page.nextOffset <= (offset ?? 0)) {
        throw new Error('文件夹分页位置重复。');
      }

      if (lastPage) {
        items ??= new Map(lastPage.items.map((item) => [itemKey(item), item]));
        for (const item of page.items) {
          items.set(itemKey(item), item);
        }
      }
      lastPage = page;
      loaded = items?.size ?? page.items.length;
      offset = page.nextOffset;
    } while (loaded < minimum && offset !== undefined);

    return items ? { ...lastPage, items: [...items.values()] } : lastPage;
  }

  function getBranch(folderId: FolderId) {
    const existing = branches.get(folderId);
    if (existing) {
      return existing;
    }

    const branch: Branch = { contents: loadingPage, viewers: 0, stale: true };
    branches.set(folderId, branch);

    return branch;
  }

  function subscribe(folderId: FolderId, listener: () => void) {
    const group = listeners.get(folderId) ?? new Set<() => void>();
    group.add(listener);
    listeners.set(folderId, group);
    return () => {
      if (group.delete(listener) && group.size === 0) {
        listeners.delete(folderId);
      }
    };
  }

  function publish(folderId: FolderId, branch: Branch, contents: FolderLibraryPage) {
    branch.contents = contents;
    for (const listener of listeners.get(folderId) ?? []) {
      listener();
    }
  }

  function settle(folderId: FolderId, branch: Branch, contents: FolderLibraryPage) {
    branch.request = undefined;
    publish(folderId, branch, contents);
    if (branch.stale && branch.viewers > 0) {
      read(folderId, branch, 'refresh');
    }
  }

  function read(folderId: FolderId, branch: Branch, mode: ReadMode) {
    branch.request?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const startedAtVersion = recoveryVersion;
    branch.request = controller;
    branch.disconnected = false;
    branch.stale = false;
    const previous = branch.contents.page;
    const showProgress = !previous || previous.nextOffset !== undefined || branch.contents.error;
    if (showProgress && branch.contents !== loadingPage) {
      publish(folderId, branch, {
        loading: mode === 'refresh',
        loadingMore: mode === 'append',
        page: previous,
        removed: branch.contents.removed,
      });
    }

    readPages(folderId, previous, mode, signal)
      .then((page) => {
        if (!signal.aborted) {
          branch.path = page.path;
          settle(folderId, branch, { loading: false, loadingMore: false, page });
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          const detail = error instanceof Error ? error.message : '';
          const removed =
            branch.contents.removed ||
            (folderId !== undefined &&
              error instanceof Error &&
              'status' in error &&
              error.status === 404);
          branch.disconnected =
            !removed &&
            error instanceof TypeError &&
            !('status' in error) &&
            failedConnection.test(detail);
          const recoveredDuringRead = branch.disconnected && startedAtVersion !== recoveryVersion;

          if (recoveredDuringRead && !branch.stale && branch.viewers > 0) {
            read(folderId, branch, mode);
            return;
          }

          settle(folderId, branch, {
            loading: false,
            loadingMore: false,
            page: removed ? undefined : previous,
            removed,
            error: removed ? '此文件夹已移至回收站。' : '读取文件夹失败。' + detail,
            retryMode: mode,
          });
        }
      });
  }

  function open(folderId: FolderId) {
    const branch = getBranch(folderId);
    branch.viewers += 1;
    if (branch.stale && !branch.request) {
      read(folderId, branch, 'refresh');
    }

    return () => {
      branch.viewers -= 1;
      if (branch.viewers === 0 && branch.request) {
        branch.request.abort();
        branch.request = undefined;
        branch.stale = true;
      }
    };
  }

  function knownPath(folderId: string) {
    const path = branches.get(folderId)?.path;
    if (path) {
      return path;
    }

    for (const { contents } of branches.values()) {
      const item = contents.page?.items.find(
        (entry) => entry.kind === 'folder' && entry.folder.folderId === folderId,
      );

      if (item?.kind === 'folder' && contents.page) {
        return [...contents.page.path, item.folder];
      }
    }
  }

  async function findReadableAncestor(folderId: string, signal: AbortSignal) {
    const parents = knownPath(folderId)?.slice(0, -1).reverse() ?? [];
    for (const candidate of [...parents.map((parent) => parent.folderId), undefined]) {
      if (signal.aborted) {
        return;
      }

      const branch = getBranch(candidate);
      const close = open(candidate);
      try {
        const contents = await new Promise<FolderLibraryPage | undefined>((resolve) => {
          function finish(value?: FolderLibraryPage) {
            unsubscribe();
            signal.removeEventListener('abort', stop);
            resolve(value);
          }
          function check() {
            if (!branch.request && !branch.stale) {
              finish(branch.contents);
            }
          }
          function stop() {
            finish();
          }

          const unsubscribe = subscribe(candidate, check);
          signal.addEventListener('abort', stop, { once: true });
          check();
        });

        if (contents?.page && !contents.error) {
          return { folderId: candidate, path: contents.page.path };
        }
      } finally {
        close();
      }
    }
  }

  return {
    subscribe,
    getPage(folderId: FolderId) {
      return branches.get(folderId)?.contents ?? loadingPage;
    },
    open,
    knownPath,
    findReadableAncestor,
    loadMore(folderId: FolderId) {
      const branch = branches.get(folderId);
      if (branch && !branch.request && branch.contents.page?.nextOffset !== undefined) {
        read(folderId, branch, 'append');
      }
    },
    retry(folderId: FolderId) {
      const branch = getBranch(folderId);
      read(folderId, branch, branch.contents.retryMode ?? 'refresh');
    },
    recover() {
      recoveryVersion += 1;
      for (const [folderId, branch] of branches) {
        if (!branch.disconnected) {
          continue;
        }

        if (branch.viewers > 0) {
          read(folderId, branch, branch.contents.retryMode ?? 'refresh');
        } else {
          branch.stale = true;
        }
      }
    },
    refresh() {
      for (const [folderId, branch] of branches) {
        branch.stale = true;
        if (branch.viewers > 0 && !branch.request) {
          read(folderId, branch, 'refresh');
        }
      }
    },
    projectFor(folderId?: string) {
      if (!folderId) {
        return;
      }

      const path = branches.get(folderId)?.contents.page?.path;
      if (path) {
        return path.find((folder) => folder.projectId === folder.folderId)?.projectId;
      }

      for (const branch of branches.values()) {
        const page = branch.contents.page;
        const item = page?.items.find(
          (entry) => entry.kind === 'folder' && entry.folder.folderId === folderId,
        );

        if (item?.kind === 'folder') {
          return (
            item.folder.projectId ??
            page?.path.find((folder) => folder.projectId === folder.folderId)?.projectId
          );
        }
      }
    },
    findBoard(boardId: string) {
      for (const branch of branches.values()) {
        const item = branch.contents.page?.items.find(
          (candidate) => candidate.kind === 'board' && candidate.board.boardId === boardId,
        );

        if (item?.kind === 'board') {
          return item.board;
        }
      }
    },
  };
}

export type FolderLibrary = ReturnType<typeof createFolderLibrary>;

const noSubscription = () => {};

export function useLibraryPaths(library: FolderLibrary | undefined, folderIds: readonly string[]) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const subscriptions = folderIds.map((folderId) => library?.subscribe(folderId, listener));
      return () => subscriptions.forEach((stop) => stop?.());
    },
    [library, folderIds],
  );
  useSyncExternalStore(subscribe, () =>
    JSON.stringify(
      folderIds.map((folderId) => {
        const contents = library?.getPage(folderId);
        return [contents?.page?.path, contents?.error];
      }),
    ),
  );
  useEffect(() => {
    if (library) {
      const close = folderIds.map((folderId) => library.open(folderId));
      return () => close.forEach((stop) => stop());
    }
  }, [library, folderIds]);
}

export function useLibraryPage(
  library: FolderLibrary | undefined,
  folderId: FolderId,
  visible = true,
) {
  const subscribe = useCallback(
    (listener: () => void) => library?.subscribe(folderId, listener) ?? noSubscription,
    [library, folderId],
  );
  const page = useSyncExternalStore(subscribe, () => library?.getPage(folderId) ?? loadingPage);
  useEffect(() => {
    if (visible) {
      return library?.open(folderId);
    }
  }, [library, folderId, visible]);

  return page;
}
