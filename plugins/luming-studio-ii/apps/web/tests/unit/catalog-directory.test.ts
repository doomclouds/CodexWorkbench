import { expect, it, vi } from 'vitest';
import { createCatalogDirectory, type BoardCatalogService } from '../../src/data/catalog/index.js';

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
