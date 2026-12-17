import { catalogWorkKey as workKey, catalogWorkSummary as workSummary } from './work-identities.js';
import type {
  BoardCatalogService,
  CatalogListRequest,
  CatalogSortOrder,
  CatalogTagFilter,
  CatalogWorkItem,
  CatalogWorkPage,
} from './contracts.js';

type LibraryFilter = Pick<
  CatalogListRequest,
  'projectId' | 'folderId' | 'includeDescendants' | 'tagFilter' | 'workKind' | 'unassignedOnly'
>;

export interface CatalogDirectorySnapshot extends LibraryFilter {
  readonly kind: 'idle' | 'loading' | 'ready' | 'failed';
  readonly query: string;
  readonly order: CatalogSortOrder;
  readonly pinnedOnly: boolean;
  readonly works: readonly CatalogWorkItem[];
  readonly loadingMore: boolean;
  readonly nextCursor?: string;
  readonly error?: string;
}

export interface CatalogDirectory {
  readonly subscribe: (listener: () => void) => () => void;
  readonly subscribeChanges?: (listener: () => void) => () => void;
  readonly subscribeRecovery?: (listener: () => void) => () => void;
  readonly getSnapshot: () => CatalogDirectorySnapshot;
  readonly open: () => () => void;
  readonly setLibraryFilter?: (scope: LibraryFilter, view?: 'folder') => void;
  readonly setQuery: (query: string, intent?: 'confirmed') => void;
  readonly setOrder: (order: CatalogSortOrder) => void;
  readonly setPinnedOnly: (pinnedOnly: boolean, clearQuery?: boolean) => void;
  readonly loadMore: () => void;
  readonly reload: () => void;
  readonly refreshAfterChange?: (cursor?: string) => void;
}

const pageSize = 60;
const refreshPageSize = 100;
const searchDelayMs = 180;

type ReadMode = 'replace' | 'append' | 'refresh';
type ReadDelay = number | 'afterScopeChange';

function includesChange(current: string | undefined, cursor: string) {
  if (current === cursor) {
    return true;
  }

  const before = current?.match(/^(.*):(\d+)$/u);
  const next = cursor.match(/^(.*):(\d+)$/u);
  return Boolean(
    before?.[2] && next?.[2] && before[1] === next[1] && BigInt(before[2]) >= BigInt(next[2]),
  );
}

function sameTagFilter(left?: CatalogTagFilter, right?: CatalogTagFilter): boolean {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  if ('untaggedOnly' in left || 'untaggedOnly' in right) {
    return 'untaggedOnly' in left && 'untaggedOnly' in right;
  }

  return (
    left.match === right.match &&
    left.ids.length === right.ids.length &&
    left.ids.every((id, index) => id === right.ids[index])
  );
}

function loading(
  query: string,
  order: CatalogSortOrder,
  pinnedOnly: boolean,
): CatalogDirectorySnapshot {
  return { kind: 'loading', query, order, pinnedOnly, works: [], loadingMore: false };
}

function indexWorks(works: readonly CatalogWorkItem[]) {
  return new Map(works.map((work) => [workKey(work), work]));
}

function addWorks(byId: Map<string, CatalogWorkItem>, page: readonly CatalogWorkItem[]) {
  for (const work of page) {
    const key = workKey(work);
    const known = byId.get(key);
    if (!known || workSummary(known).entryVersion <= workSummary(work).entryVersion) {
      byId.set(key, work);
    }
  }

  return byId;
}

function previewRevision(summary: ReturnType<typeof workSummary>) {
  return 'boardId' in summary ? summary.previewRevision : summary.headRevision;
}

function equalWork(previous: CatalogWorkItem, next: CatalogWorkItem) {
  const left = workSummary(previous);
  const right = workSummary(next);
  return (
    left.title === right.title &&
    left.pinned === right.pinned &&
    left.entryVersion === right.entryVersion &&
    left.updatedAtMillis === right.updatedAtMillis &&
    left.canManage === right.canManage &&
    left.projectId === right.projectId &&
    left.projectName === right.projectName &&
    left.folderId === right.folderId &&
    (left.purposes?.length ?? 0) === (right.purposes?.length ?? 0) &&
    (left.purposes ?? []).every((purpose, index) => {
      const next = right.purposes?.[index];
      return (
        next?.purposeId === purpose.purposeId &&
        next.name === purpose.name &&
        next.color === purpose.color &&
        next.retired === purpose.retired &&
        next.version === purpose.version &&
        next.affectedWorks === purpose.affectedWorks
      );
    }) &&
    previewRevision(left) === previewRevision(right)
  );
}

function reuseWorks(prior: readonly CatalogWorkItem[], page: readonly CatalogWorkItem[]) {
  const previous = indexWorks(prior);
  const updated = page.map((work) => {
    const known = previous.get(workKey(work));
    return known && equalWork(known, work) ? known : work;
  });

  return updated.length === prior.length && updated.every((work, index) => work === prior[index])
    ? prior
    : updated;
}

async function readVisiblePages(
  readWorkPage: (input: CatalogListRequest, signal: AbortSignal) => Promise<CatalogWorkPage>,
  input: CatalogListRequest,
  count: number,
  signal: AbortSignal,
): Promise<CatalogWorkPage> {
  const size = Math.min(refreshPageSize, Math.max(count, input.pageSize));
  const first = await readWorkPage({ ...input, pageSize: size }, signal);
  let { nextCursor } = first;
  let loaded = first.items.length;
  let works: Map<string, CatalogWorkItem> | undefined;
  const cursors = new Set<string>();
  while (loaded < count && nextCursor) {
    signal.throwIfAborted();
    if (cursors.has(nextCursor)) {
      throw new Error('目录分页游标重复。');
    }

    cursors.add(nextCursor);
    const page = await readWorkPage(
      { ...input, pageSize: Math.min(refreshPageSize, count - loaded), cursor: nextCursor },
      signal,
    );
    works = addWorks(works ?? indexWorks(first.items), page.items);
    loaded = works.size;
    nextCursor = page.nextCursor;
  }

  return works ? { ...first, items: [...works.values()], nextCursor } : first;
}

export function createCatalogDirectory(
  service: BoardCatalogService,
  initialPinnedOnly = false,
  includeHtmlPages = false,
  includeWorkbooks = false,
  includeDocuments = false,
): CatalogDirectory {
  const listeners = new Set<() => void>();
  const changeListeners = new Set<() => void>();
  const recoveryListeners = new Set<() => void>();
  let filter: LibraryFilter = {};
  let snapshot = loading('', 'recent', initialPinnedOnly);
  let owner: symbol | undefined;
  let active: AbortController | undefined;
  let scheduled: { timer: ReturnType<typeof setTimeout>; start: () => void } | undefined;
  let catalogCursor: string | undefined;
  let catalogWatch: AbortController | undefined;
  let refreshRequested = false;
  let refreshRecoveryAttempted = false;

  function publish(next: CatalogDirectorySnapshot) {
    snapshot = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function cancelRead() {
    const request = active;
    active = undefined;
    clearTimeout(scheduled?.timer);
    scheduled = undefined;
    request?.abort();
  }

  function refreshIfReady() {
    const ready = owner && (snapshot.kind === 'ready' || snapshot.kind === 'idle');
    if (!refreshRequested || active || !ready) {
      return;
    }

    refreshRequested = false;
    startRead(snapshot, 'refresh');
  }

  function observedChange(cursor: string) {
    if (!includesChange(catalogCursor, cursor)) {
      catalogCursor = cursor;
      refreshRequested = true;
      notifyChangeListeners();
    }
    refreshIfReady();
  }

  function notifyChangeListeners() {
    refreshRecoveryAttempted = false;
    for (const listener of changeListeners) {
      listener();
    }
  }

  function refreshAfterChange(cursor?: string) {
    if (cursor && catalogWatch) {
      observedChange(cursor);
      return;
    }

    notifyChangeListeners();
    reload();
  }

  function watchCatalog(cursor: string) {
    catalogWatch?.abort();
    const subscription = new AbortController();
    catalogWatch = subscription;
    service.watchChanges?.(
      cursor,
      (next) => {
        if (!subscription.signal.aborted) {
          observedChange(next);
        }
      },
      subscription.signal,
    );
  }

  function recordCatalogPage(cursor: string | undefined) {
    if (!cursor || !owner || !service.watchChanges) {
      return;
    }

    if (catalogCursor === undefined) {
      catalogCursor = cursor;
      watchCatalog(cursor);
    }
    if (cursor === catalogCursor) {
      refreshRequested = false;
      const recovered = refreshRecoveryAttempted;
      refreshRecoveryAttempted = false;
      if (recovered) {
        for (const listener of recoveryListeners) {
          listener();
        }
      }
    }
  }

  function failPage(request: AbortController, mode: ReadMode, cause: unknown) {
    if (request !== active) {
      return;
    }

    active = undefined;
    if (mode === 'refresh' && catalogCursor !== undefined) {
      refreshRequested = true;
      if (catalogWatch && !refreshRecoveryAttempted) {
        refreshRecoveryAttempted = true;
        watchCatalog('');
      }

      return;
    }

    if (mode === 'refresh') {
      refreshRequested = false;
    }
    publish({
      ...snapshot,
      kind: mode === 'append' ? 'ready' : 'failed',
      loadingMore: false,
      nextCursor: mode === 'refresh' ? undefined : snapshot.nextCursor,
      error: cause instanceof Error ? cause.message : '无法读取白板列表。',
    });
  }

  async function readWorkPage(
    input: CatalogListRequest,
    signal: AbortSignal,
  ): Promise<CatalogWorkPage> {
    const includesNonBoardWorks = includeHtmlPages || includeWorkbooks || includeDocuments;
    if ((includesNonBoardWorks || input.folderId !== undefined) && service.listWorks) {
      return service.listWorks(
        {
          ...input,
          ...(!includesNonBoardWorks && { workKind: 'board' as const }),
          ...(includeWorkbooks && { includeWorkbooks }),
          ...(includeDocuments && { includeDocuments }),
        },
        signal,
      );
    }

    const { boards, ...page } = await service.listBoards(input, signal);
    return { ...page, items: boards.map((board) => ({ kind: 'board', board })) };
  }

  async function readPage(input: CatalogListRequest, request: AbortController, mode: ReadMode) {
    const page =
      mode === 'refresh'
        ? await readVisiblePages(readWorkPage, input, snapshot.works.length, request.signal)
        : await readWorkPage(input, request.signal);

    if (request !== active) {
      return;
    }

    active = undefined;
    const works =
      mode === 'append'
        ? [...addWorks(indexWorks(snapshot.works), page.items).values()]
        : reuseWorks(snapshot.works, page.items);

    if (mode !== 'append') {
      recordCatalogPage(page.catalogCursor);
    }
    const unchanged =
      mode === 'refresh' &&
      snapshot.kind === 'ready' &&
      works === snapshot.works &&
      page.nextCursor === snapshot.nextCursor;

    if (!unchanged || snapshot.error) {
      publish({
        ...snapshot,
        kind: 'ready',
        loadingMore: false,
        error: undefined,
        works,
        nextCursor: page.nextCursor,
      });
    }
    refreshIfReady();
  }

  function startRead(next: CatalogDirectorySnapshot, mode: ReadMode, delay: ReadDelay = 0) {
    const { query, order, pinnedOnly, nextCursor } = next;
    const input = {
      ...filter,
      query,
      order,
      pageSize,
      ...(mode === 'append' && { cursor: nextCursor }),
      ...(pinnedOnly && { pinnedOnly }),
    };
    cancelRead();
    const request = owner === undefined ? undefined : new AbortController();
    active = request;
    if (mode !== 'refresh') {
      publish(next);
    }
    if (!request || request !== active) {
      return;
    }

    function start() {
      if (!request || request !== active) {
        return;
      }

      scheduled = undefined;
      readPage(input, request, mode).catch((cause: unknown) => failPage(request, mode, cause));
    }

    if (delay === 'afterScopeChange') {
      queueMicrotask(start);
      return;
    }

    if (delay > 0) {
      scheduled = { timer: setTimeout(start, delay), start };

      return;
    }

    start();
  }

  function replace(
    query: string,
    order: CatalogSortOrder,
    pinnedOnly: boolean,
    delay: ReadDelay = 0,
  ) {
    startRead({ ...loading(query, order, pinnedOnly), ...filter }, 'replace', delay);
  }

  function reload() {
    const { query, order, pinnedOnly } = snapshot;
    if (snapshot.kind === 'ready') {
      refreshRequested = true;
      refreshIfReady();
      return;
    }

    startRead(
      { ...loading(query, order, pinnedOnly), ...filter, works: snapshot.works },
      'replace',
    );
  }

  function close() {
    catalogWatch?.abort();
    catalogWatch = undefined;
    owner = undefined;
    catalogCursor = undefined;
    refreshRequested = false;
    refreshRecoveryAttempted = false;
    cancelRead();
  }

  function subscribeTo(group: Set<() => void>, listener: () => void) {
    group.add(listener);
    return () => {
      group.delete(listener);
    };
  }

  return {
    subscribe: (listener) => subscribeTo(listeners, listener),
    subscribeChanges: (listener) => subscribeTo(changeListeners, listener),
    subscribeRecovery(listener) {
      const stopOnline = service.observeOnline?.(listener);
      const stopRecovery = subscribeTo(recoveryListeners, listener);
      return () => {
        stopOnline?.();
        stopRecovery();
      };
    },
    getSnapshot: () => snapshot,
    open() {
      close();
      const lifetime = Symbol();
      owner = lifetime;
      reload();

      return () => {
        if (owner === lifetime) {
          close();
        }
      };
    },
    setLibraryFilter(next, view) {
      const filterChanged =
        next.workKind !== filter.workKind || !sameTagFilter(next.tagFilter, filter.tagFilter);
      const scopeChanged =
        next.projectId !== filter.projectId ||
        next.unassignedOnly !== filter.unassignedOnly ||
        next.folderId !== filter.folderId ||
        next.includeDescendants !== filter.includeDescendants;

      const filtering = snapshot.query.trim() || next.tagFilter || next.workKind;
      const browsing = view === 'folder' && !filtering;
      const canDefer = browsing && catalogWatch && !active;
      if (scopeChanged && !filterChanged && canDefer) {
        filter = next;
        const { query, order, pinnedOnly } = snapshot;
        publish({ ...loading(query, order, pinnedOnly), ...filter, kind: 'idle' });
        return;
      }

      const resume = snapshot.kind === 'idle' && !browsing;
      if (filterChanged || scopeChanged || resume) {
        filter = next;
        replace(snapshot.query, snapshot.order, snapshot.pinnedOnly);
      }
    },
    setQuery(query, intent) {
      if (query === snapshot.query) {
        if (intent === 'confirmed' && scheduled) {
          clearTimeout(scheduled.timer);
          scheduled.start();
        }
        return;
      }

      const debounce = query.trim() && intent !== 'confirmed';
      replace(
        query,
        snapshot.order,
        snapshot.pinnedOnly,
        debounce ? searchDelayMs : 'afterScopeChange',
      );
    },
    setOrder(order) {
      if (order !== snapshot.order) {
        replace(snapshot.query, order, snapshot.pinnedOnly);
      }
    },
    setPinnedOnly(pinnedOnly, clearQuery = false) {
      const query = clearQuery ? '' : snapshot.query;
      if (pinnedOnly !== snapshot.pinnedOnly || query !== snapshot.query) {
        replace(query, 'recent', pinnedOnly, 'afterScopeChange');
      }
    },
    loadMore() {
      const { kind, loadingMore, nextCursor } = snapshot;
      if (kind !== 'ready' || loadingMore || nextCursor === undefined) {
        return;
      }

      if (active) {
        refreshRequested = true;
      }
      startRead({ ...snapshot, loadingMore: true, error: undefined }, 'append');
    },
    refreshAfterChange,
    reload,
  };
}
