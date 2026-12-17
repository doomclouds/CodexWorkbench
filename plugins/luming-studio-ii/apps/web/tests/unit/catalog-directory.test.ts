import { expect, it, vi } from 'vitest';
import {
  createCatalogDirectory,
  type BoardCatalogService,
  type CatalogListRequest,
  type CatalogWorkPage,
} from '../../src/data/catalog/index.js';

it('notifies folder readers of changes even when the flat catalog stays the same', async () => {
  let cursor = 'initial';
  let notify: ((next: string) => void) | undefined;
  const service: BoardCatalogService = {
    listBoards: () => Promise.resolve({ boards: [], catalogCursor: cursor }),
    watchChanges(_cursor, onChange) {
      notify = onChange;
    },
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  };
  const directory = createCatalogDirectory(service);
  const changed = vi.fn();
  const unsubscribe = directory.subscribeChanges?.(changed);
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(notify).toBeTypeOf('function'));
    notify?.(cursor);
    expect(changed).not.toHaveBeenCalled();

    cursor = 'board-relocated';
    notify?.(cursor);
    expect(changed).toHaveBeenCalledTimes(1);

    unsubscribe?.();
    notify?.('folder-renamed');
    expect(changed).toHaveBeenCalledTimes(1);
  } finally {
    close();
  }
});

it.each(['receipt first', 'watch first'])(
  'refreshes once for a tag write with %s',
  async (order) => {
    let cursor = 'catalog:1';
    let notify: ((next: string) => void) | undefined;
    const listBoards = vi.fn(async () => ({ boards: [], catalogCursor: cursor }));
    const directory = createCatalogDirectory({
      listBoards,
      watchChanges(_cursor, onChange) {
        notify = onChange;
      },
      createBoard: () => Promise.reject(new Error('Unexpected creation.')),
      getReceipt: () => Promise.resolve(undefined),
    });
    const changed = vi.fn();
    const unsubscribe = directory.subscribeChanges?.(changed);
    const close = directory.open();
    try {
      await vi.waitFor(() => expect(notify).toBeTypeOf('function'));
      cursor = 'catalog:2';
      if (order === 'receipt first') {
        directory.refreshAfterChange?.(cursor);
        notify?.(cursor);
      } else {
        notify?.(cursor);
        directory.refreshAfterChange?.(cursor);
      }
      expect(changed).toHaveBeenCalledTimes(1);
      expect(listBoards).toHaveBeenCalledTimes(2);

      await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
      cursor = 'catalog:4';
      notify?.(cursor);
      directory.refreshAfterChange?.('catalog:3');
      expect(changed).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(listBoards).toHaveBeenCalledTimes(3));
    } finally {
      close();
      unsubscribe?.();
    }
  },
);

it('notifies local readers after a write when there is no catalog watch', async () => {
  const listBoards = vi.fn(async () => ({ boards: [] }));
  const directory = createCatalogDirectory({
    listBoards,
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const changed = vi.fn();
  const unsubscribe = directory.subscribeChanges?.(changed);
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    directory.refreshAfterChange?.();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(listBoards).toHaveBeenCalledTimes(2);
  } finally {
    close();
    unsubscribe?.();
  }
});

it('discards an in-flight cursor from the previous label match when the filter changes', async () => {
  let finishPreviousPage!: (page: CatalogWorkPage) => void;
  const previousPage = new Promise<CatalogWorkPage>((resolve) => {
    finishPreviousPage = resolve;
  });
  const scope = { projectId: 'studio', workKind: 'htmlPage' } as const;
  const listWorks = vi.fn((input: CatalogListRequest): Promise<CatalogWorkPage> => {
    if (input.cursor) {
      return previousPage;
    }

    const filter = input.tagFilter;
    const nextCursor = filter && 'match' in filter ? filter.match + '-more' : undefined;
    return Promise.resolve({ items: [], nextCursor });
  });
  const directory = createCatalogDirectory(
    {
      listWorks,
      listBoards: () => Promise.reject(new Error('Unexpected board-only listing.')),
      createBoard: () => Promise.reject(new Error('Unexpected creation.')),
      getReceipt: () => Promise.resolve(undefined),
    },
    false,
    true,
  );
  directory.setLibraryFilter?.({ ...scope, tagFilter: { ids: ['a', 'b'], match: 'all' } });
  const close = directory.open();

  try {
    await vi.waitFor(() => expect(directory.getSnapshot().nextCursor).toBe('all-more'));
    directory.setLibraryFilter?.({ ...scope, tagFilter: { ids: ['a', 'b'], match: 'all' } });
    expect(listWorks).toHaveBeenCalledTimes(1);

    directory.loadMore();
    expect(listWorks).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'all-more', tagFilter: { ids: ['a', 'b'], match: 'all' } }),
      expect.any(AbortSignal),
    );

    const tagFilter = { ids: ['a', 'b'], match: 'any' } as const;
    directory.setLibraryFilter?.({ ...scope, tagFilter });
    expect(listWorks).toHaveBeenLastCalledWith(
      expect.objectContaining({ ...scope, tagFilter }),
      expect.any(AbortSignal),
    );
    expect(listWorks.mock.lastCall?.[0].cursor).toBeUndefined();

    finishPreviousPage({ items: [], nextCursor: 'stale-cursor' });
    await vi.waitFor(() =>
      expect(directory.getSnapshot()).toMatchObject({ kind: 'ready', tagFilter }),
    );
    expect(directory.getSnapshot().nextCursor).toBe('any-more');
  } finally {
    close();
  }
});

it('restarts at the first page on directory or depth changes and restores the scope when reopened', async () => {
  let deliverOldPage!: (page: CatalogWorkPage) => void;
  const oldPage = new Promise<CatalogWorkPage>((resolve) => {
    deliverOldPage = resolve;
  });
  const listWorks = vi.fn((input: CatalogListRequest, _signal?: AbortSignal) => {
    if (input.cursor) {
      return oldPage;
    }

    const nextCursor = input.folderId
      ? input.folderId + (input.includeDescendants ? '-tree' : '-direct')
      : 'library';

    return Promise.resolve({ items: [], nextCursor });
  });
  const directory = createCatalogDirectory(
    {
      listWorks,
      listBoards: () => Promise.reject(new Error('Unexpected board listing.')),
      createBoard: () => Promise.reject(new Error('Unexpected creation.')),
      getReceipt: () => Promise.resolve(undefined),
    },
    false,
    true,
  );
  const scope = {
    projectId: 'studio',
    folderId: 'checkout',
    includeDescendants: false,
    tagFilter: { untaggedOnly: true },
  } as const;
  directory.setLibraryFilter?.(scope);
  let close = directory.open();
  try {
    await vi.waitFor(() =>
      expect(directory.getSnapshot()).toMatchObject({ ...scope, nextCursor: 'checkout-direct' }),
    );
    directory.setLibraryFilter?.({ ...scope });
    expect(listWorks).toHaveBeenCalledTimes(1);
    directory.loadMore();
    const pending = listWorks.mock.lastCall;
    expect(pending?.[0]).toMatchObject({ ...scope, cursor: 'checkout-direct' });
    const recursive = { ...scope, includeDescendants: true };
    directory.setLibraryFilter?.(recursive);
    expect(pending?.[1]?.aborted).toBe(true);
    expect(listWorks.mock.lastCall?.[0].cursor).toBeUndefined();
    await vi.waitFor(() =>
      expect(directory.getSnapshot()).toMatchObject({ ...recursive, nextCursor: 'checkout-tree' }),
    );

    const other = { ...recursive, folderId: 'orders' };
    directory.setLibraryFilter?.(other);
    expect(listWorks.mock.lastCall?.[0]).toMatchObject(other);
    expect(listWorks.mock.lastCall?.[0].cursor).toBeUndefined();
    deliverOldPage({ items: [], nextCursor: 'stale' });
    await vi.waitFor(() =>
      expect(directory.getSnapshot()).toMatchObject({ ...other, nextCursor: 'orders-tree' }),
    );
    close();
    close = directory.open();
    expect(listWorks.mock.lastCall?.[0]).toMatchObject(other);
    expect(directory.getSnapshot()).toMatchObject(other);
    directory.setLibraryFilter?.({});
    await vi.waitFor(() => expect(directory.getSnapshot().nextCursor).toBe('library'));
    expect(directory.getSnapshot().folderId).toBeUndefined();
    expect(directory.getSnapshot().includeDescendants).toBeUndefined();
    expect(directory.getSnapshot().tagFilter).toBeUndefined();
  } finally {
    close();
  }
});

it('requests only the final scope when switching between pinned and unassigned works', async () => {
  const requests: CatalogListRequest[] = [];
  const directory = createCatalogDirectory({
    async listBoards(input) {
      requests.push(input);
      return { boards: [] };
    },
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const close = directory.open();
  try {
    directory.setPinnedOnly(true, true);
    expect(directory.getSnapshot().pinnedOnly).toBe(true);
    await Promise.resolve();
    expect(requests).toHaveLength(2);
    directory.setPinnedOnly(false);
    directory.setLibraryFilter?.({ unassignedOnly: true });
    await Promise.resolve();
    expect(requests).toHaveLength(3);
    expect(requests.at(-1)?.unassignedOnly).toBe(true);
    expect(requests.at(-1)?.pinnedOnly).toBeUndefined();
    directory.setQuery('旧条件');
    directory.setPinnedOnly(true, true);
    directory.setLibraryFilter?.({});
    await Promise.resolve();
    expect(requests).toHaveLength(4);
    expect(requests.at(-1)).toMatchObject({ query: '', pinnedOnly: true });
    expect(requests.at(-1)?.unassignedOnly).toBeUndefined();
    directory.setPinnedOnly(false);
  } finally {
    close();
  }
  await Promise.resolve();
  expect(requests).toHaveLength(4);
});

it('flushes a confirmed query once, cancels its timer and drops late results after a paste', async () => {
  vi.useFakeTimers();
  const requests: string[] = [];
  let finish!: (page: CatalogWorkPage) => void;
  const pending = new Promise<CatalogWorkPage>((resolve) => {
    finish = resolve;
  });
  const directory = createCatalogDirectory(
    {
      async listWorks({ query }) {
        requests.push(query);
        return query === 'ab' ? pending : { items: [] };
      },
      listBoards: () => Promise.reject(new Error('Unexpected board listing.')),
      createBoard: () => Promise.reject(new Error('Unexpected creation.')),
      getReceipt: () => Promise.resolve(undefined),
    },
    false,
    true,
  );
  const close = directory.open();
  try {
    directory.setQuery('a');
    await vi.advanceTimersByTimeAsync(100);
    directory.setQuery('ab');
    await vi.advanceTimersByTimeAsync(100);
    expect(requests).toEqual(['']);
    directory.setQuery('ab', 'confirmed');
    directory.setQuery('ab', 'confirmed');
    expect(requests).toEqual(['', 'ab']);
    directory.setQuery('粘贴标题', 'confirmed');
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toEqual(['', 'ab', '粘贴标题']);
    finish({ items: [], nextCursor: 'late' });
    await vi.advanceTimersByTimeAsync(300);
    expect(directory.getSnapshot()).toMatchObject({ kind: 'ready', query: '粘贴标题' });
    expect(directory.getSnapshot().nextCursor).toBeUndefined();
    expect(requests).toHaveLength(3);
    directory.setQuery('abc');
    await vi.advanceTimersByTimeAsync(179);
    expect(requests).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests.at(-1)).toBe('abc');
  } finally {
    close();
    vi.useRealTimers();
  }
});

it('keeps the live cursor through folder browsing and reads the latest scope on demand', async () => {
  const reads: CatalogListRequest[] = [];
  let notify!: (next: string) => void;
  let cursor = 'live:1';
  const directory = createCatalogDirectory({
    async listBoards(input) {
      reads.push(input);
      return { boards: [], catalogCursor: cursor };
    },
    watchChanges(_cursor, change) {
      notify = change;
    },
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const changes = vi.fn();
  const unsubscribe = directory.subscribeChanges?.(changes);
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    const project = { projectId: 'studio' };
    const folder = { ...project, folderId: 'details' };
    directory.setLibraryFilter?.(project, 'folder');
    directory.setLibraryFilter?.(folder, 'folder');
    expect(reads).toHaveLength(1);
    expect(directory.getSnapshot()).toMatchObject({ ...folder, kind: 'idle' });
    cursor = 'live:2';
    notify(cursor);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(reads).toHaveLength(2);
    expect(reads.at(-1)).toMatchObject(folder);
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    directory.setLibraryFilter?.(project, 'folder');
    directory.setLibraryFilter?.(folder, 'folder');
    directory.setQuery('检查', 'confirmed');
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    expect(reads).toHaveLength(3);
    expect(reads.at(-1)).toMatchObject({ ...folder, query: '检查' });
    directory.setLibraryFilter?.(project, 'folder');
    expect(reads).toHaveLength(4);
    expect(reads.at(-1)?.folderId).toBeUndefined();
    expect(reads.at(-1)?.query).toBe('检查');
  } finally {
    close();
    unsubscribe?.();
  }
});

it('establishes the catalog watch on initial folder entry and resumes a deferred list', async () => {
  const listBoards = vi.fn(async (_input: CatalogListRequest) => ({
    boards: [],
    catalogCursor: 'live:1',
  }));
  const watchChanges = vi.fn();
  const directory = createCatalogDirectory({
    listBoards,
    watchChanges,
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const project = { projectId: 'current' };
  directory.setLibraryFilter?.(project, 'folder');
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    expect(listBoards.mock.lastCall?.[0]).toMatchObject(project);
    expect(watchChanges).toHaveBeenCalledTimes(1);
    const nested = { ...project, folderId: 'nested' };
    directory.setLibraryFilter?.(nested, 'folder');
    expect(listBoards).toHaveBeenCalledTimes(1);
    directory.setLibraryFilter?.(nested);
    expect(listBoards).toHaveBeenCalledTimes(2);
    expect(listBoards.mock.lastCall?.[0]).toMatchObject(nested);
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    expect(watchChanges).toHaveBeenCalledTimes(1);
  } finally {
    close();
  }
});

it('limits scoped searches to boards even without other work kinds enabled', async () => {
  const listWorks = vi.fn(async (_input: CatalogListRequest) => ({ items: [] }));
  const listBoards = vi.fn(async () => ({ boards: [] }));
  const directory = createCatalogDirectory({
    listWorks,
    listBoards,
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  directory.setLibraryFilter?.({ folderId: 'orders' });
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    expect(listWorks.mock.lastCall?.[0]).toMatchObject({ folderId: 'orders', workKind: 'board' });
    expect(listBoards).not.toHaveBeenCalled();
    directory.setLibraryFilter?.({});
    expect(listBoards).toHaveBeenCalledTimes(1);
  } finally {
    close();
  }
});

it('publishes changed tag colors when the work entry version is unchanged', async () => {
  let color = '#64748B';
  let cursor = 'initial';
  let notify: ((next: string) => void) | undefined;
  const directory = createCatalogDirectory({
    listBoards: () =>
      Promise.resolve({
        boards: [
          {
            boardId: 'ppt',
            title: 'PPT',
            pinned: false,
            entryVersion: 1n,
            purposes: [{ purposeId: 'review', name: '待评审', retired: false, version: 1n, color }],
          },
        ],
        catalogCursor: cursor,
      }),
    watchChanges(_cursor, onChange) {
      notify = onChange;
    },
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(notify).toBeTypeOf('function'));
    color = '#C2410C';
    cursor = 'tag-recolored';
    notify?.(cursor);
    await vi.waitFor(() =>
      expect(directory.getSnapshot().works[0]).toMatchObject({
        board: { entryVersion: 1n, purposes: [{ color }] },
      }),
    );
  } finally {
    close();
  }
});

it('keeps a settled search visible during an explicit reload without a change feed', async () => {
  let rejectReload!: (cause: Error) => void;
  const pendingReload = new Promise<CatalogWorkPage>((_resolve, reject) => {
    rejectReload = reject;
  });
  const listWorks = vi
    .fn<() => Promise<CatalogWorkPage>>()
    .mockResolvedValueOnce({ items: [] })
    .mockReturnValueOnce(pendingReload)
    .mockResolvedValueOnce({ items: [] });
  const directory = createCatalogDirectory(
    {
      listWorks,
      listBoards: () => Promise.reject(new Error('Unexpected board-only listing.')),
      createBoard: () => Promise.reject(new Error('Unexpected creation.')),
      getReceipt: () => Promise.resolve(undefined),
    },
    false,
    true,
  );
  const projectId = 'studio';
  directory.setLibraryFilter?.({ projectId, tagFilter: { untaggedOnly: true } });
  const close = directory.open();

  try {
    expect(directory.getSnapshot().kind).toBe('loading');
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    const ready = directory.getSnapshot();

    directory.reload();
    expect(directory.getSnapshot()).toBe(ready);
    rejectReload(new Error('读取失败'));
    await vi.waitFor(() =>
      expect(directory.getSnapshot()).toMatchObject({ kind: 'failed', error: '读取失败' }),
    );

    directory.setLibraryFilter?.({ projectId });
    expect(directory.getSnapshot().kind).toBe('loading');
    expect(directory.getSnapshot().tagFilter).toBeUndefined();
    expect(directory.getSnapshot().error).toBeUndefined();
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
  } finally {
    close();
  }
});

it('refreshes both loaded pages after loading more interrupts a reload', async () => {
  const board = { boardId: 'one', title: '原型', pinned: false, entryVersion: 1n };
  const second = { ...board, boardId: 'two', title: '评审' };
  const listBoards = vi
    .fn<BoardCatalogService['listBoards']>()
    .mockResolvedValueOnce({ boards: [board], nextCursor: 'next' })
    .mockImplementationOnce(
      (_input, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    )
    .mockResolvedValueOnce({ boards: [second] })
    .mockResolvedValueOnce({ boards: [{ ...board, title: '新版原型' }, second] });
  const directory = createCatalogDirectory({
    listBoards,
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const close = directory.open();

  try {
    await vi.waitFor(() => expect(directory.getSnapshot().nextCursor).toBe('next'));
    directory.reload();
    expect(directory.getSnapshot().nextCursor).toBe('next');
    directory.loadMore();
    expect(listBoards.mock.calls[1]?.[1]?.aborted).toBe(true);

    await vi.waitFor(() =>
      expect(directory.getSnapshot().works).toEqual([
        { kind: 'board', board: { ...board, title: '新版原型' } },
        { kind: 'board', board: second },
      ]),
    );
    expect(listBoards.mock.calls.map(([input]) => input.cursor)).toEqual([
      undefined,
      undefined,
      'next',
      undefined,
    ]);
  } finally {
    close();
  }
});

it('batches a background refresh without changing the next visible page boundary', async () => {
  const requests: [number, number][] = [];
  let title = '初版';
  const directory = createCatalogDirectory({
    async listBoards({ cursor, pageSize }) {
      const offset = Number(cursor ?? 0);
      requests.push([offset, pageSize]);
      return {
        boards: Array.from({ length: pageSize }, (_, i) => ({
          boardId: String(offset + i),
          title,
          entryVersion: 1n,
          pinned: false,
        })),
        nextCursor: String(offset + pageSize),
      };
    },
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().works).toHaveLength(60));
    directory.loadMore();
    await vi.waitFor(() => expect(directory.getSnapshot().works).toHaveLength(120));
    title = '新版';
    directory.reload();
    await vi.waitFor(() =>
      expect(directory.getSnapshot().works.at(-1)).toMatchObject({ board: { title } }),
    );
    expect(directory.getSnapshot().nextCursor).toBe('120');
    directory.loadMore();
    await vi.waitFor(() => expect(directory.getSnapshot().works).toHaveLength(180));
    expect(requests).toEqual([
      [0, 60],
      [60, 60],
      [0, 100],
      [100, 20],
      [120, 60],
    ]);
  } finally {
    close();
  }
});

it('continues refreshing past a stale duplicate until all visible works are covered', async () => {
  const first = { boardId: 'one', title: '第一份', entryVersion: 1n, pinned: false };
  const last = { ...first, boardId: 'two', title: '第二份' };
  const latest = { ...first, entryVersion: 2n, title: '第一份修订' };
  const listBoards = vi
    .fn<BoardCatalogService['listBoards']>()
    .mockResolvedValueOnce({ boards: [first, last] })
    .mockResolvedValueOnce({ boards: [latest], nextCursor: 'overlap' })
    .mockResolvedValueOnce({ boards: [first], nextCursor: 'last' })
    .mockResolvedValueOnce({ boards: [last], nextCursor: 'more' });
  const directory = createCatalogDirectory({
    listBoards,
    createBoard: () => Promise.reject(new Error('Unexpected creation.')),
    getReceipt: () => Promise.resolve(undefined),
  });
  const close = directory.open();
  try {
    await vi.waitFor(() => expect(directory.getSnapshot().kind).toBe('ready'));
    const unchanged = directory.getSnapshot().works[1];
    directory.reload();
    await vi.waitFor(() => expect(directory.getSnapshot().nextCursor).toBe('more'));
    expect(directory.getSnapshot().works).toEqual([
      { kind: 'board', board: latest },
      { kind: 'board', board: last },
    ]);
    expect(directory.getSnapshot().works[1]).toBe(unchanged);
    expect(
      listBoards.mock.calls.slice(2).map(([{ cursor, pageSize }]) => [cursor, pageSize]),
    ).toEqual([
      ['overlap', 1],
      ['last', 1],
    ]);
  } finally {
    close();
  }
});
