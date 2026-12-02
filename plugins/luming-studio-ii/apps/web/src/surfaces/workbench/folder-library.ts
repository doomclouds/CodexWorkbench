import { useEffect, useSyncExternalStore } from 'react';
import type {
  CatalogFolderItem,
  CatalogFolderPage,
  CatalogFolderService,
} from '../../data/catalog/index.js';
import { workKey } from './work.js';

type FolderId = string | undefined;
type ReadMode = 'refresh' | 'append';

export interface FolderLibraryPage {
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly page?: CatalogFolderPage;
  readonly error?: string;
  readonly retryMode?: ReadMode;
}

interface Branch {
  contents: FolderLibraryPage;
  viewers: number;
  stale: boolean;
  request?: AbortController;
}

const pageSize = 50;
const loadingPage: FolderLibraryPage = { loading: true, loadingMore: false };
export const workbenchLibraryName = '作品库';

function itemKey(item: CatalogFolderItem) {
  return item.kind === 'folder' ? 'folder:' + item.folder.folderId : workKey(item);
}

function appendPage(prior: CatalogFolderPage | undefined, page: CatalogFolderPage) {
  if (!prior) {
    return page;
  }

  const items = new Map(prior.items.map((item) => [itemKey(item), item]));
  for (const item of page.items) {
    items.set(itemKey(item), item);
  }

  return { ...page, items: [...items.values()] };
}

async function readPages(
  service: CatalogFolderService,
  folderId: FolderId,
  previous: CatalogFolderPage | undefined,
  mode: ReadMode,
  signal: AbortSignal,
  includeHtmlPages: boolean,
) {
  let offset = mode === 'append' ? previous?.nextOffset : undefined;
  const minimum = mode === 'refresh' ? (previous?.items.length ?? 0) : 0;
  let result = mode === 'append' ? previous : undefined;
  do {
    signal.throwIfAborted();
    const page = await service.listFolder(
      { folderId, pageSize, offset, ...(includeHtmlPages && { includeHtmlPages: true }) },
      signal,
    );

    if (page.nextOffset !== undefined && page.nextOffset <= (offset ?? 0)) {
      throw new Error('文件夹分页位置重复。');
    }

    result = appendPage(result, page);
    offset = page.nextOffset;
  } while (result.items.length < minimum && offset !== undefined);

  return result;
}

export function createFolderLibrary(service: CatalogFolderService, includeHtmlPages = false) {
  const branches = new Map<FolderId, Branch>();
  const listeners = new Set<() => void>();

  function getBranch(folderId: FolderId) {
    const existing = branches.get(folderId);
    if (existing) {
      return existing;
    }

    const branch: Branch = { contents: loadingPage, viewers: 0, stale: true };
    branches.set(folderId, branch);

    return branch;
  }

  function publish(branch: Branch, contents: FolderLibraryPage) {
    branch.contents = contents;
    for (const listener of listeners) {
      listener();
    }
  }

  function settle(folderId: FolderId, branch: Branch, contents: FolderLibraryPage) {
    branch.request = undefined;
    publish(branch, contents);
    if (branch.stale && branch.viewers > 0) {
      read(folderId, branch, 'refresh');
    }
  }

  function read(folderId: FolderId, branch: Branch, mode: ReadMode) {
    branch.request?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    branch.request = controller;
    branch.stale = false;
    const previous = branch.contents.page;
    publish(branch, {
      loading: mode === 'refresh',
      loadingMore: mode === 'append',
      page: previous,
    });

    readPages(service, folderId, previous, mode, signal, includeHtmlPages)
      .then((page) => {
        if (!signal.aborted) {
          settle(folderId, branch, { loading: false, loadingMore: false, page });
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          const detail = error instanceof Error ? error.message : '';
          settle(folderId, branch, {
            loading: false,
            loadingMore: false,
            page: previous,
            error: '读取文件夹失败。' + detail,
            retryMode: mode,
          });
        }
      });
  }

  return {
    subscribe(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getPage(folderId: FolderId) {
      return branches.get(folderId)?.contents ?? loadingPage;
    },
    open(folderId: FolderId) {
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
    },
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
    refresh() {
      for (const [folderId, branch] of branches) {
        branch.stale = true;
        if (branch.viewers > 0 && !branch.request) {
          read(folderId, branch, 'refresh');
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

export function useLibraryPage(library: FolderLibrary, folderId: FolderId, visible = true) {
  const page = useSyncExternalStore(library.subscribe, () => library.getPage(folderId));
  useEffect(() => {
    if (visible) {
      return library.open(folderId);
    }
  }, [library, folderId, visible]);

  return page;
}
