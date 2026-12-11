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
  'projectId' | 'tagFilter' | 'workKind' | 'unassignedOnly'
>;

export interface CatalogDirectorySnapshot extends LibraryFilter {
  readonly kind: 'loading' | 'ready' | 'failed';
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
  readonly getSnapshot: () => CatalogDirectorySnapshot;
  readonly open: () => () => void;
  readonly setLibraryFilter?: (scope: LibraryFilter) => void;
  readonly setQuery: (query: string) => void;
  readonly setOrder: (order: CatalogSortOrder) => void;
  readonly setPinnedOnly: (pinnedOnly: boolean, clearQuery?: boolean) => void;
  readonly loadMore: () => void;
  readonly reload: () => void;
  readonly refreshAfterChange?: (cursor?: string) => void;
}

const pageSize = 60;
const searchDelayMs = 180;

type ReadMode = 'replace' | 'append' | 'refresh';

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

function mergeWorks(prior: readonly CatalogWorkItem[], page: readonly CatalogWorkItem[]) {
  const byId = new Map(prior.map((work) => [workKey(work), work]));
  for (const work of page) {
    const key = workKey(work);
    const known = byId.get(key);
    if (!known || workSummary(known).entryVersion <= workSummary(work).entryVersion) {
      byId.set(key, work);
    }
  }

  return [...byId.values()];
}

function sameDetails(previous: CatalogWorkItem, next: CatalogWorkItem) {
  if (previous.kind === 'board' && next.kind === 'board') {
    return previous.board.previewRevision === next.board.previewRevision;
  }
  if (previous.kind === 'htmlPage' && next.kind === 'htmlPage') {
    return previous.page.headRevision === next.page.headRevision;
  }
  if (previous.kind === 'document' && next.kind === 'document') {
    return previous.documentEntry.headRevision === next.documentEntry.headRevision;
  }

  return (
    previous.kind === 'workbook' &&
    next.kind === 'workbook' &&
    previous.workbook.headRevision === next.workbook.headRevision
  );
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
    sameDetails(previous, next)
  );
}

function reuseWorks(prior: readonly CatalogWorkItem[], page: readonly CatalogWorkItem[]) {
  const previous = new Map(prior.map((work) => [workKey(work), work]));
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
  const first = await readWorkPage(input, signal);
  let { items, nextCursor } = first;
  const cursors = new Set<string>();
  while (items.length < count && nextCursor) {
    signal.throwIfAborted();
    if (cursors.has(nextCursor)) {
      throw new Error('目录分页游标重复。');
    }

    cursors.add(nextCursor);
    const page = await readWorkPage(
      { ...input, pageSize: Math.min(pageSize, count - items.length), cursor: nextCursor },
      signal,
    );
    items = mergeWorks(items, page.items);
    nextCursor = page.nextCursor;
  }

  return { ...first, items, nextCursor };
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
  let filter: LibraryFilter = {};
  let snapshot = loading('', 'recent', initialPinnedOnly);
  let owner: symbol | undefined;
  let active: AbortController | undefined;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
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
    clearTimeout(scheduled);
    scheduled = undefined;
    request?.abort();
  }

  function currentInput(): CatalogListRequest {
    const { query, order, pinnedOnly } = snapshot;
    return { ...filter, query, order, pageSize, ...(pinnedOnly ? { pinnedOnly: true } : {}) };
  }

  function refreshIfReady() {
    const ready = owner && snapshot.kind === 'ready';
    if (!refreshRequested || active || !ready) {
      return;
    }

    refreshRequested = false;
    startRead(snapshot, currentInput(), 'refresh', 0);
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
      refreshRecoveryAttempted = false;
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
    if (includesNonBoardWorks && service.listWorks) {
      return service.listWorks(
        {
          ...input,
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
        ? mergeWorks(snapshot.works, page.items)
        : reuseWorks(snapshot.works, page.items);

    if (mode !== 'append') {
      recordCatalogPage(page.catalogCursor);
    }
    const unchanged =
      mode === 'refresh' && works === snapshot.works && page.nextCursor === snapshot.nextCursor;

    if (unchanged && !snapshot.error) {
      refreshIfReady();
      return;
    }

    publish({
      ...snapshot,
      kind: 'ready',
      loadingMore: false,
      error: undefined,
      works,
      nextCursor: page.nextCursor,
    });
    refreshIfReady();
  }

  function startRead(
    next: CatalogDirectorySnapshot,
    input: CatalogListRequest,
    mode: ReadMode,
    delay: number,
  ) {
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

    if (delay > 0) {
      scheduled = setTimeout(start, delay);

      return;
    }

    start();
  }

  function replace(query: string, order: CatalogSortOrder, pinnedOnly: boolean, delay = 0) {
    const input = {
      ...filter,
      query,
      order,
      pageSize,
      ...(pinnedOnly ? { pinnedOnly: true } : {}),
    };
    startRead({ ...loading(query, order, pinnedOnly), ...filter }, input, 'replace', delay);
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
      currentInput(),
      'replace',
      0,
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

  return {
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    subscribeChanges(listener) {
      changeListeners.add(listener);

      return () => {
        changeListeners.delete(listener);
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
    setLibraryFilter(next) {
      const filterChanged =
        next.workKind !== filter.workKind || !sameTagFilter(next.tagFilter, filter.tagFilter);
      const scopeChanged =
        next.projectId !== filter.projectId || next.unassignedOnly !== filter.unassignedOnly;

      if (filterChanged || scopeChanged) {
        filter = next;
        replace(snapshot.query, snapshot.order, snapshot.pinnedOnly);
      }
    },
    setQuery(query) {
      if (query !== snapshot.query) {
        replace(query, snapshot.order, snapshot.pinnedOnly, query.trim() ? searchDelayMs : 0);
      }
    },
    setOrder(order) {
      if (order !== snapshot.order) {
        replace(snapshot.query, order, snapshot.pinnedOnly);
      }
    },
    setPinnedOnly(pinnedOnly, clearQuery = false) {
      const query = clearQuery ? '' : snapshot.query;
      if (pinnedOnly !== snapshot.pinnedOnly || query !== snapshot.query) {
        replace(query, 'recent', pinnedOnly);
      }
    },
    loadMore() {
      const { kind, loadingMore, nextCursor, query, order, pinnedOnly } = snapshot;
      if (kind !== 'ready' || loadingMore || nextCursor === undefined) {
        return;
      }

      if (active) {
        refreshRequested = true;
      }
      startRead(
        { ...snapshot, loadingMore: true, error: undefined },
        {
          ...filter,
          query,
          order,
          pageSize,
          cursor: nextCursor,
          ...(pinnedOnly ? { pinnedOnly: true } : {}),
        },
        'append',
        0,
      );
    },
    refreshAfterChange,
    reload,
  };
}
