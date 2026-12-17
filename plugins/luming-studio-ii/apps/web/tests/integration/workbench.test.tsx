import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { StudioApp, type StudioAppProps } from '../../src/app/index.js';
import type {
  BoardCatalogService,
  CatalogBoardSummary,
  CatalogFolderPage,
  CatalogManagementService,
} from '../../src/data/catalog/index.js';
import { createHtmlPageService } from '../../src/data/html-pages/index.js';
import { createControlFixture } from '../support/render-control.js';

type CreateCommand = Parameters<BoardCatalogService['createBoard']>[0];
type ListRequest = Parameters<BoardCatalogService['listBoards']>[0];
type VisibilityHandler = (entries: readonly { readonly isIntersecting: boolean }[]) => void;

const existingBoard: CatalogBoardSummary = {
  boardId: 'release-board',
  title: '产品发布工作台',
  pinned: false,
  entryVersion: 1n,
};
const createdBoard: CatalogBoardSummary = {
  ...existingBoard,
  boardId: 'new-board',
  title: '未命名白板',
};
const secondBoard: CatalogBoardSummary = {
  ...existingBoard,
  boardId: 'follow-up-board',
  title: '交付复盘',
};

function observePreviewVisibility() {
  const original = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const registrations = new Set<VisibilityHandler>();

  class VisibilityObserver {
    private readonly listener: VisibilityHandler;

    constructor(listener: VisibilityHandler) {
      this.listener = listener;
    }

    observe() {
      registrations.add(this.listener);
    }

    disconnect() {
      registrations.delete(this.listener);
    }
  }

  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: VisibilityObserver,
  });

  return {
    report(isIntersecting: boolean) {
      for (const listener of registrations) {
        listener([{ isIntersecting }]);
      }
    },
    restore() {
      if (original) {
        Object.defineProperty(window, 'IntersectionObserver', original);
      } else {
        Reflect.deleteProperty(window, 'IntersectionObserver');
      }
    },
  };
}

function click(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent.trim()) === label,
  );

  if (!button) {
    throw new Error('缺少工作台按钮 ' + label);
  }

  return act(async () => {
    button.click();
  });
}

function enterSearch(host: HTMLElement, query: string, label = '搜索作品名称') {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (!input || !descriptor?.set) {
    throw new Error('缺少已展开的搜索输入框');
  }

  return act(async () => {
    descriptor.set?.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 210);
    });
  });
}

function catalogFixture(service: BoardCatalogService) {
  const requests: ListRequest[] = [];
  const catalog: BoardCatalogService = {
    ...service,
    listBoards(request) {
      requests.push(request);
      if (request.pinnedOnly) {
        return Promise.resolve({ boards: [] });
      }
      if (request.query || request.cursor) {
        return Promise.resolve({ boards: [secondBoard] });
      }

      return Promise.resolve({ boards: [existingBoard], nextCursor: 'next' });
    },
  };

  return { catalog, requests };
}

function appMock() {
  const attempts: CreateCommand[] = [];
  const lookup: string[] = [];
  const opened: string[] = [];
  let currentBoard: string | undefined;
  let historyChanged: (() => void) | undefined;
  const props: StudioAppProps = {
    catalog: {
      listBoards: () => Promise.resolve({ boards: [existingBoard] }),
      createBoard(command) {
        attempts.push(command);
        if (attempts.length === 1) {
          return Promise.reject(new Error('连接中断'));
        }

        return Promise.resolve({
          kind: 'created',
          commandId: command.commandId,
          board: createdBoard,
        });
      },
      getReceipt(commandId) {
        lookup.push(commandId);
        return Promise.resolve(undefined);
      },
    },
    service: {
      getScene(boardId) {
        opened.push(boardId);
        return Promise.resolve({
          boardId,
          title: createdBoard.title,
          revision: 0n,
          canEdit: true,
          objects: [],
        });
      },
      getPayloads: () => Promise.resolve([]),
      moveObjects: ({ boardId, commandId }) =>
        Promise.resolve({ kind: 'rejected', boardId, commandId, reason: 'invalidMove' }),
      getReceipt: () => Promise.resolve(undefined),
    },
    navigation: {
      read: () =>
        currentBoard ? { kind: 'whiteboard', boardId: currentBoard } : { kind: 'workbench' },
      write(location) {
        currentBoard = location.kind === 'whiteboard' ? location.boardId : undefined;
      },
      subscribe(listener) {
        historyChanged = listener;
        return () => {
          historyChanged = undefined;
        };
      },
    },
    preferences: {
      layout: 'grid',
      resolvedTheme: 'light',
      rememberLayout: () => undefined,
      rememberTheme: () => undefined,
    },
    createCommandId: () => 'create-release-board',
  };

  function goBackToWorkbench() {
    currentBoard = undefined;
    historyChanged?.();
  }

  return { props, attempts, lookup, opened, goBackToWorkbench };
}

describe('legacy Workbench creation through the Studio app', () => {
  it('confirms pending searches on Enter or paste without handling composition keys', async () => {
    const { props } = appMock();
    const fixture = createControlFixture();
    const { catalog, requests } = catalogFixture(props.catalog);
    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '搜索作品');
      const field = fixture.host.querySelector<HTMLInputElement>(
        'input[aria-label="搜索作品名称"]',
      );

      if (!field) {
        throw new Error('缺少搜索框');
      }

      const input = (value: string, inputType: string, isComposing = false) =>
        act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
            field,
            value,
          );
          field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, isComposing }));
        });
      const key = (key: string, isComposing = false) =>
        act(async () => {
          field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, isComposing }));
        });
      await input('fupan', 'insertCompositionText', true);
      await key('Enter', true);
      await key('Escape', true);
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe('fupan');
      await input('复盘', 'insertText');
      expect(requests).toHaveLength(1);
      await key('Enter');
      await key('Enter');
      expect(requests.map(({ query }) => query)).toEqual(['', '复盘']);
      await input('交付复盘', 'insertFromPaste');
      expect(requests.map(({ query }) => query)).toEqual(['', '复盘', '交付复盘']);
      expect(document.activeElement).toBe(field);
      await key('Escape');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('搜索作品');
    } finally {
      fixture.dispose();
    }
  });

  it('discards a folder response received after navigating back and retries the failed page', async () => {
    const { props } = appMock();
    const folder = { folderId: 'project', name: '项目' };
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    let finishOpen!: (page: CatalogFolderPage) => void;
    const opened = new Promise<CatalogFolderPage>((resolve) => {
      finishOpen = resolve;
    });
    const offsets: number[] = [];
    let openedSignal: AbortSignal | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      folders: {
        async listFolder({ folderId, offset }, signal) {
          if (folderId) {
            openedSignal = signal;
            return opened;
          }

          if (offset === undefined) {
            return {
              path: [],
              items: [{ kind: 'folder', folder, hasChildFolders: true }],
              nextOffset: 1,
            };
          }

          offsets.push(offset);
          if (offsets.length === 1) {
            throw new Error('读取下一页失败');
          }

          return { path: [], items: [{ kind: 'board', board: secondBoard }] };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };
    const fixture = createControlFixture();
    const host = fixture.host;
    const currentFolder = () => host.querySelector('nav[aria-label="文件夹路径"] [aria-current]');

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      expect(currentFolder()?.textContent).toBe('作品库');
      await click(host, '展开文件夹：作品库');
      await click(host, '打开文件夹：项目');
      expect(host.querySelector('[aria-label="折叠文件夹：项目"]')).not.toBeNull();
      await click(host, '折叠文件夹：项目');
      expect(host.querySelector('[aria-label="展开文件夹：项目"]')).not.toBeNull();
      expect(openedSignal?.aborted).toBe(false);
      await click(host, '打开文件夹：作品库');

      expect(openedSignal?.aborted).toBe(true);
      await act(async () => {
        finishOpen({
          path: [folder],
          items: [
            { kind: 'folder', folder: { folderId: 'rules', name: '规则' }, hasChildFolders: false },
            { kind: 'board', board: existingBoard },
          ],
        });
      });
      expect(currentFolder()?.textContent).toBe('作品库');
      expect(host.textContent).not.toContain(existingBoard.title);

      await click(host, '加载更多');
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('读取下一页失败');
      expect(host.textContent).toContain(folder.name);
      await click(host, '重试');
      expect(offsets).toEqual([1, 1]);
      expect(host.textContent).toContain(folder.name);
      expect(host.textContent).toContain(secondBoard.title);
    } finally {
      fixture.dispose();
    }
  });

  it('retries only a disconnected folder page when the connection returns before the read fails', async () => {
    const { props } = appMock();
    const fixture = createControlFixture();
    const offsets: number[] = [];
    let reconnect: (() => void) | undefined;
    let fail!: (cause: Error) => void;
    const pending = new Promise<CatalogFolderPage>((_resolve, reject) => {
      fail = reject;
    });
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    const catalog: BoardCatalogService = {
      ...props.catalog,
      observeOnline(listener) {
        reconnect = listener;
        return () => {
          reconnect = undefined;
        };
      },
      folders: {
        async listFolder({ offset = 0 }) {
          offsets.push(offset);
          if (offset === 0) {
            return { path: [], items: [{ kind: 'board', board: existingBoard }], nextOffset: 1 };
          }
          if (offsets.length === 2) {
            return pending;
          }
          if (offsets.length === 3) {
            throw new TypeError('响应结构错误');
          }

          return { path: [], items: [{ kind: 'board', board: secondBoard }] };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '加载更多');
      await act(async () => reconnect?.());
      expect(offsets).toEqual([0, 1]);
      await act(async () => fail(new TypeError('Failed to fetch')));
      expect(offsets).toEqual([0, 1, 1]);
      expect(fixture.host.textContent).toContain(existingBoard.title);
      expect(fixture.host.textContent).toContain('响应结构错误');
      await act(async () => reconnect?.());
      expect(offsets).toEqual([0, 1, 1]);
      await click(fixture.host, '重试');
      expect(offsets).toEqual([0, 1, 1, 1]);
      expect(fixture.host.textContent).toContain(secondBoard.title);
    } finally {
      fixture.dispose();
    }
    expect(reconnect).toBeUndefined();
  });

  it('merges overlapping folder pages once and resumes at the last refresh offset', async () => {
    const { props } = appMock();
    const fixture = createControlFixture();
    const offsets: number[] = [];
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    const renamed = { ...existingBoard, title: '更新后' };
    let boards = [existingBoard, secondBoard, createdBoard];
    let cursor = 'catalog:1';
    let notify: ((next: string) => void) | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listBoards: async () => ({ boards: [], catalogCursor: cursor }),
      watchChanges(_cursor, onChange) {
        notify = onChange;
      },
      folders: {
        async listFolder({ offset = 0 }) {
          offsets.push(offset);
          const board = boards[offset];
          if (!board) {
            throw new Error('Unexpected page');
          }

          return {
            path: [],
            items: [{ kind: 'board', board }],
            nextOffset: offset + 1 < boards.length ? offset + 1 : undefined,
          };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '加载更多');
      await click(fixture.host, '加载更多');
      boards = [
        existingBoard,
        renamed,
        secondBoard,
        createdBoard,
        { ...renamed, boardId: 'last', title: '最后一页' },
      ];
      cursor = 'catalog:2';
      await act(async () => notify?.(cursor));
      expect(offsets).toEqual([0, 1, 2, 0, 1, 2, 3]);
      expect(
        [...fixture.host.querySelectorAll('.studio-workbench-card h3')].map((el) => el.textContent),
      ).toEqual([renamed.title, secondBoard.title, createdBoard.title]);
      await click(fixture.host, '加载更多');
      expect(offsets.at(-1)).toBe(4);
      expect(fixture.host.textContent).toContain('最后一页');
    } finally {
      fixture.dispose();
    }
  });

  it('refreshes two open folder pages together and appends the next page on demand', async () => {
    const { props } = appMock();
    const fixture = createControlFixture();
    const requests: [number, number][] = [];
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    let cursor = 'catalog:1';
    let notify: ((next: string) => void) | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listBoards: async () => ({ boards: [], catalogCursor: cursor }),
      watchChanges(_cursor, onChange) {
        notify = onChange;
      },
      folders: {
        async listFolder({ offset = 0, pageSize }) {
          requests.push([offset, pageSize]);
          return {
            path: [],
            items: Array.from({ length: pageSize }, (_, index) => ({
              kind: 'board' as const,
              board: {
                ...existingBoard,
                boardId: String(offset + index),
                title: cursor + '-' + (offset + index),
              },
            })),
            nextOffset: offset + pageSize,
          };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '加载更多');
      const headings = () => fixture.host.querySelectorAll('.studio-workbench-card h3');
      expect(headings()).toHaveLength(100);
      cursor = 'catalog:2';
      await act(async () => notify?.(cursor));
      expect(headings()).toHaveLength(100);
      expect(headings()[99]?.textContent).toBe('catalog:2-99');
      await click(fixture.host, '加载更多');
      expect(headings()).toHaveLength(150);
      expect(requests).toEqual([
        [0, 50],
        [50, 50],
        [0, 100],
        [100, 50],
      ]);
    } finally {
      fixture.dispose();
    }
  });

  it('retries creation in the same folder and restores it after opening the new board', async () => {
    const { props, opened } = appMock();
    const folder = { folderId: 'project', name: '项目' };
    const attempts: CreateCommand[] = [];
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    const catalog: BoardCatalogService = {
      ...props.catalog,
      async createBoard(command) {
        attempts.push(command);
        if (attempts.length === 1) {
          throw new Error('连接中断');
        }

        return {
          kind: 'created',
          commandId: command.commandId,
          board: createdBoard,
          folderId: command.folderId,
        };
      },
      folders: {
        async listFolder({ folderId }) {
          if (folderId) {
            const items =
              attempts.length > 1 ? [{ kind: 'board' as const, board: createdBoard }] : [];

            return { path: [folder], items };
          }

          return { path: [], items: [{ kind: 'folder', folder }] };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };
    const fixture = createControlFixture();
    const host = fixture.host;

    try {
      const preferences = { ...props.preferences, layout: 'list' as const };
      await act(async () =>
        fixture.render(<StudioApp {...props} catalog={catalog} preferences={preferences} />),
      );
      await click(host, '展开文件夹：作品库');
      await click(host, '打开文件夹：项目');
      await click(host, '管理文件夹：项目');
      const menu = host.querySelector<HTMLElement>('[role="menu"][aria-label="管理文件夹：项目"]');
      expect(menu).not.toBeNull();
      if (!menu) {
        throw new Error('缺少文件夹菜单');
      }

      await click(menu, '新建白板');
      await click(host, '重试原创建');
      expect(attempts).toHaveLength(2);
      expect(attempts[0]).toMatchObject({ folderId: folder.folderId });
      expect(attempts[1]).toEqual(attempts[0]);
      expect(opened).toEqual([createdBoard.boardId]);

      await click(host, '返回 Luming Studio II');
      expect(
        host.querySelector('[aria-label="打开文件夹：项目"]')?.getAttribute('aria-current'),
      ).toBe('page');
      expect(host.querySelector('[aria-label="打开白板：未命名白板"]')).not.toBeNull();
      await click(host, '切换为卡片视图');
      const current = host.querySelector('nav[aria-label="文件夹路径"] [aria-current="page"]');
      expect(current?.textContent).toBe(folder.name);
      await click(host, '搜索作品');
      await enterSearch(host, '产品');
      expect(host.querySelector('[aria-label="打开白板：产品发布工作台"]')).not.toBeNull();
      await click(host, '清除搜索');
      expect(host.querySelector('nav[aria-label="文件夹路径"] [aria-current]')?.textContent).toBe(
        folder.name,
      );
    } finally {
      fixture.dispose();
    }
  });

  it('updates the open directory after a catalog event with identical recent board summaries', async () => {
    const { props } = appMock();
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    let cursor = 'initial';
    let notify: ((next: string) => void) | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listBoards: async () => ({ boards: [existingBoard], catalogCursor: cursor }),
      watchChanges(_initial, onChange) {
        notify = onChange;
      },
      folders: {
        async listFolder({ folderId }) {
          const name = cursor === 'initial' ? '项目' : '验收';
          if (!folderId) {
            return {
              path: [],
              items: [{ kind: 'folder', folder: { folderId: 'parent', name: '材料' } }],
            };
          }

          return { path: [], items: [{ kind: 'folder', folder: { folderId: 'folder', name } }] };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
    };
    const fixture = createControlFixture();

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '展开文件夹：作品库');
      await click(fixture.host, '展开文件夹：材料');
      expect(fixture.host.querySelector('[aria-label="打开文件夹：项目"]')).not.toBeNull();
      await act(async () => {
        cursor = 'renamed';
        notify?.(cursor);
      });
      expect(fixture.host.querySelector('[aria-label="打开文件夹：项目"]')).toBeNull();
      expect(fixture.host.querySelector('[aria-label="打开文件夹：验收"]')).not.toBeNull();
    } finally {
      fixture.dispose();
    }
  });

  it('keeps the mounted directory visible while applying an external catalog event', async () => {
    const { props } = appMock();
    type Page = Awaited<ReturnType<BoardCatalogService['listBoards']>>;
    let resolvePage!: (page: Page) => void;
    const pending = new Promise<Page>((resolve) => {
      resolvePage = resolve;
    });
    const requests: ListRequest[] = [];
    let notify: ((cursor: string) => void) | undefined;
    let subscription: AbortSignal | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listBoards(request) {
        requests.push(request);
        return requests.length === 1
          ? Promise.resolve({ boards: [existingBoard], catalogCursor: 'baseline' })
          : pending;
      },
      watchChanges(cursor, onChange, signal) {
        expect(cursor).toBe('baseline');
        notify = onChange;
        subscription = signal;
      },
    };
    const fixture = createControlFixture();

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      const button = () => fixture.host.querySelector('[aria-label="打开白板：产品发布工作台"]');
      const original = button();
      expect(original).not.toBeNull();
      expect(notify).toBeDefined();

      await act(async () => notify?.('baseline'));
      expect(requests).toHaveLength(1);
      await act(async () => notify?.('mutation'));
      expect(requests).toHaveLength(2);
      expect(button()).toBe(original);
      expect(fixture.host.textContent).not.toContain('正在读取作品');
      expect(fixture.host.querySelector('[aria-busy="true"]')).toBeNull();

      await act(async () =>
        resolvePage({ boards: [{ ...existingBoard }, secondBoard], catalogCursor: 'mutation' }),
      );
      expect(button()).toBe(original);
      expect(fixture.host.textContent).toContain(secondBoard.title);
      expect(requests).toHaveLength(2);
    } finally {
      fixture.dispose();
    }

    expect(subscription?.aborted).toBe(true);
  });

  it('reconfirms the catalog cursor once after a failed background read', async () => {
    const { props } = appMock();
    const subscriptions: {
      cursor: string;
      onChange: (cursor: string) => void;
      signal: AbortSignal;
    }[] = [];
    let reads = 0;
    let folderReads = 0;
    const unsupportedMutation = () => Promise.reject(new Error('不应修改目录'));
    const catalog: BoardCatalogService = {
      ...props.catalog,
      folders: {
        async listFolder() {
          folderReads += 1;
          if (folderReads === 2) {
            throw new TypeError('Failed to fetch');
          }

          return { path: [], items: [] };
        },
        createFolder: unsupportedMutation,
        renameFolder: unsupportedMutation,
        moveBoardToFolder: unsupportedMutation,
      },
      async listBoards() {
        reads += 1;
        if (reads === 1) {
          return { boards: [existingBoard], catalogCursor: 'baseline' };
        }
        if (reads <= 3) {
          throw new Error('目录暂时无法读取');
        }

        return { boards: [existingBoard, secondBoard], catalogCursor: 'mutation' };
      },
      watchChanges(cursor, onChange, signal) {
        subscriptions.push({ cursor, onChange, signal });
      },
    };
    const fixture = createControlFixture();
    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      const first = subscriptions[0];
      expect(first?.cursor).toBe('baseline');
      await click(fixture.host, '首页');
      await act(async () => first?.onChange('mutation'));
      const recovery = subscriptions[1];
      expect(first?.signal.aborted).toBe(true);
      expect(recovery?.cursor).toBe('');
      expect(reads).toBe(2);
      expect(fixture.host.textContent).toContain('读取文件夹失败');

      await act(async () => first?.onChange('late'));
      expect(reads).toBe(2);
      await act(async () => recovery?.onChange('mutation'));
      expect(reads).toBe(3);
      expect(subscriptions).toHaveLength(2);
      expect(fixture.host.textContent).toContain(existingBoard.title);
      expect(fixture.host.textContent).not.toContain('正在读取作品');

      await act(async () => recovery?.onChange('mutation'));
      expect(fixture.host.textContent).toContain(secondBoard.title);
      expect(fixture.host.textContent).not.toContain('读取文件夹失败');
      await act(async () => recovery?.onChange('mutation'));
      expect(reads).toBe(4);
      expect(folderReads).toBe(3);
    } finally {
      fixture.dispose();
    }

    expect(subscriptions[1]?.signal.aborted).toBe(true);
  });

  it('discards the recovering directory read after switching filters or leaving the workbench', async () => {
    const { props, opened } = appMock();
    type Page = Awaited<ReturnType<BoardCatalogService['listBoards']>>;
    let resolveRecovery!: (page: Page) => void;
    const pending = new Promise<Page>((resolve) => {
      resolveRecovery = resolve;
    });
    const requests: { query: string; signal?: AbortSignal }[] = [];
    const subscriptions: { onChange: (cursor: string) => void; signal: AbortSignal }[] = [];
    const catalog: BoardCatalogService = {
      ...props.catalog,
      async listBoards({ query }, signal) {
        requests.push({ query, signal });
        if (query) {
          return { boards: [secondBoard], catalogCursor: 'mutation' };
        }
        if (requests.length === 1) {
          return { boards: [existingBoard], catalogCursor: 'baseline' };
        }
        if (requests.length === 2) {
          throw new Error('目录暂时无法读取');
        }

        return pending;
      },
      watchChanges(_cursor, onChange, signal) {
        subscriptions.push({ onChange, signal });
      },
    };
    const fixture = createControlFixture();
    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await act(async () => subscriptions[0]?.onChange('mutation'));
      const recovery = subscriptions[1];
      await act(async () => recovery?.onChange('mutation'));
      const delayed = requests[2];
      expect(delayed?.query).toBe('');

      await click(fixture.host, '搜索作品');
      await enterSearch(fixture.host, '复盘');
      expect(delayed?.signal?.aborted).toBe(true);
      expect(requests[3]?.query).toBe('复盘');
      await act(async () =>
        resolveRecovery({ boards: [existingBoard], catalogCursor: 'mutation' }),
      );
      expect(fixture.host.textContent).not.toContain(existingBoard.title);
      expect(fixture.host.textContent).toContain(secondBoard.title);
      await act(async () => recovery?.onChange('mutation'));
      expect(requests).toHaveLength(4);

      await click(fixture.host, '打开白板：' + secondBoard.title);
      expect(opened).toContain(secondBoard.boardId);
      expect(recovery?.signal.aborted).toBe(true);
      await act(async () => recovery?.onChange('closed'));
      expect(requests).toHaveLength(4);
      expect(subscriptions).toHaveLength(2);
    } finally {
      fixture.dispose();
    }
  });

  it('keeps board and HTML thumbnails visible across a revision refresh', async () => {
    const { props } = appMock();
    const fixture = createControlFixture();
    const first = 'data:image/svg+xml;base64,PHN2Zy8+';
    const second = 'data:image/svg+xml;base64,PHN2ZyAvPg==';
    let finish!: (value: string) => void;
    const next = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const read = async ({ revision }: { revision?: bigint }) => (revision === 1n ? first : next);
    let revision = 1n;
    let notify: ((cursor: string) => void) | undefined;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      getBoardThumbnail: read,
      async listWorks() {
        return {
          catalogCursor: String(revision),
          items: [
            { kind: 'board', board: { ...existingBoard, previewRevision: revision } },
            {
              kind: 'htmlPage',
              page: {
                pageId: 'page',
                title: '活动',
                pinned: false,
                canManage: true,
                entryVersion: 1n,
                headRevision: revision,
              },
            },
          ],
        };
      },
      watchChanges(_cursor, listener) {
        notify = listener;
      },
    };
    const htmlPages = createHtmlPageService(async () => new Uint8Array());
    htmlPages.getThumbnail = read;
    try {
      await act(async () =>
        fixture.render(<StudioApp {...props} catalog={catalog} htmlPages={htmlPages} />),
      );
      const images = () => [...fixture.host.querySelectorAll('.studio-workbench-preview img')];
      const original = images();
      expect(original.map((item) => item.getAttribute('src'))).toEqual([first, first]);
      revision = 2n;
      await act(async () => notify?.('2'));
      expect(images()).toHaveLength(2);
      for (const [index, image] of images().entries()) {
        expect(image).toBe(original[index]);
        expect(image.getAttribute('src')).toBe(first);
      }
      expect(fixture.host.querySelector('[data-preview-pending]')).toBeNull();
      await act(async () => finish(second));
      expect(original.map((item) => item.getAttribute('src'))).toEqual([second, second]);
    } finally {
      fixture.dispose();
    }
  });

  it('lazily reads the HTML source revision, retries failures and keeps older entries usable', async () => {
    const { props } = appMock();
    const visibility = observePreviewVisibility();
    const fixture = createControlFixture();
    const page = {
      pageId: 'html-a',
      title: '活动',
      entryVersion: 7n,
      canManage: true,
      pinned: false,
    };
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listWorks: async () => ({
        items: [
          { kind: 'htmlPage', page: { ...page, headRevision: 0n } },
          { kind: 'htmlPage', page: { ...page, pageId: 'legacy' } },
          {
            kind: 'htmlPage',
            page: { ...page, pageId: 'restricted', canManage: false, headRevision: 0n },
          },
        ],
      }),
    };
    const requests: unknown[] = [];
    const htmlPages = createHtmlPageService(async () => new Uint8Array());
    htmlPages.getThumbnail = async (input) => {
      requests.push(input);
      if (requests.length === 1) {
        throw new Error('暂时无法生成');
      }

      return 'data:image/png;base64,iVBORw0KGgo=';
    };

    try {
      await act(async () =>
        fixture.render(<StudioApp {...props} catalog={catalog} htmlPages={htmlPages} />),
      );
      await act(async () => visibility.report(false));
      expect(requests).toEqual([]);
      await act(async () => visibility.report(true));
      expect(requests).toEqual([{ pageId: 'html-a', revision: 0n }]);
      expect(fixture.host.textContent).toContain('预览暂不可用');
      await click(fixture.host, '重试生成缩略图：活动');
      await act(async () => visibility.report(true));
      expect(requests).toHaveLength(2);
      expect(fixture.host.querySelectorAll('.studio-workbench-html-preview img')).toHaveLength(1);
      expect(fixture.host.querySelector('iframe')).toBeNull();
    } finally {
      fixture.dispose();
      visibility.restore();
    }
  });

  it('loads only listed thumbnail revisions and reuses them when returning to the card layout', async () => {
    const { props } = appMock();
    const visibility = observePreviewVisibility();
    const thumbnailRequests: { boardId: string; revision: bigint; trashed: boolean }[] = [];
    const image = 'data:image/svg+xml;base64,PHN2Zy8+';
    const catalog: BoardCatalogService = {
      ...props.catalog,
      listBoards: async () => ({
        boards: [{ ...existingBoard, previewRevision: 2n }, secondBoard],
      }),
      getBoardThumbnail: async (request) => {
        thumbnailRequests.push(request);
        return image;
      },
    };
    const fixture = createControlFixture();

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await act(async () => visibility.report(false));
      expect(thumbnailRequests).toEqual([]);
      await act(async () => visibility.report(true));
      expect(fixture.host.querySelector('.studio-workbench-preview img')?.getAttribute('src')).toBe(
        image,
      );
      expect(thumbnailRequests).toEqual([
        { boardId: existingBoard.boardId, revision: 2n, trashed: false },
      ]);

      await click(fixture.host, '切换为列表视图');
      expect(fixture.host.querySelector('.studio-workbench-preview img')).toBeNull();
      await click(fixture.host, '切换为卡片视图');
      await act(async () => visibility.report(true));
      expect(fixture.host.querySelector('.studio-workbench-preview img')?.getAttribute('src')).toBe(
        image,
      );
      expect(thumbnailRequests).toHaveLength(1);
    } finally {
      fixture.dispose();
      visibility.restore();
    }
  });

  it('retries a failed page at the same cursor and preserves rows already read', async () => {
    const { props } = appMock();
    const requests: ListRequest[] = [];
    let failed = false;
    const catalog: BoardCatalogService = {
      ...props.catalog,
      async listBoards(request) {
        requests.push(request);
        if (!request.cursor) {
          return { boards: [existingBoard], nextCursor: 'next' };
        }

        if (!failed) {
          failed = true;
          throw new Error('目录连接中断');
        }

        return { boards: [secondBoard] };
      },
    };
    const fixture = createControlFixture();

    try {
      await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
      await click(fixture.host, '加载更多');
      expect(fixture.host.textContent).toContain('目录连接中断');
      expect(fixture.host.textContent).toContain(existingBoard.title);

      await click(fixture.host, '重试');
      expect(requests.map(({ cursor }) => cursor)).toEqual([undefined, 'next', 'next']);
      expect(fixture.host.textContent).toContain(existingBoard.title);
      expect(fixture.host.textContent).toContain(secondBoard.title);
    } finally {
      fixture.dispose();
    }
  });

  it('opens a confirmed board after checking and retrying the same create command', async () => {
    const { props, attempts, lookup, opened } = appMock();
    const fixture = createControlFixture();
    try {
      await act(async () => {
        fixture.render(<StudioApp {...props} />);
      });

      expect(fixture.host.querySelector('h1')?.textContent).toBe('Luming Studio II');
      expect(
        fixture.host.querySelector('button[aria-label="打开白板：产品发布工作台"]'),
      ).not.toBeNull();

      await click(fixture.host, '新建作品');
      await click(fixture.host, '白板');

      expect(opened).toEqual([]);
      expect(lookup).toEqual(['create-release-board']);
      expect(fixture.host.textContent).toContain('创建结果未知');
      expect(
        fixture.host.querySelector<HTMLButtonElement>('button[aria-label="新建白板"]')?.disabled,
      ).toBe(true);

      await click(fixture.host, '重试原创建');

      expect(opened).toEqual(['new-board']);
      expect(attempts).toEqual([
        { commandId: 'create-release-board', title: '未命名白板' },
        { commandId: 'create-release-board', title: '未命名白板' },
      ]);
    } finally {
      fixture.dispose();
    }
  });

  it('keeps search, fixed scope, pagination and display switches in the original controls', async () => {
    const { props } = appMock();
    const { catalog, requests } = catalogFixture(props.catalog);
    const fixture = createControlFixture();
    try {
      await act(async () => {
        fixture.render(<StudioApp {...props} catalog={catalog} />);
      });

      await click(fixture.host, '加载更多');
      expect(requests.at(-1)).toMatchObject({ cursor: 'next', order: 'recent', pageSize: 60 });
      expect(fixture.host.textContent).toContain('产品发布工作台');
      expect(fixture.host.textContent).toContain('交付复盘');

      await click(fixture.host, '查看已固定');
      expect(requests.at(-1)).toMatchObject({ order: 'recent', pinnedOnly: true });
      expect(fixture.host.querySelector('h1')?.textContent).toBe('已固定');
      expect(fixture.host.textContent).toContain('还没有固定作品');
      await click(fixture.host, '返回 Luming Studio II');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('搜索作品');
      expect(requests.at(-1)?.pinnedOnly).toBeUndefined();

      await click(fixture.host, '搜索作品');
      await enterSearch(fixture.host, '交付');
      expect(requests.at(-1)).toMatchObject({ query: '交付', order: 'recent' });
      expect(fixture.host.textContent).not.toContain('产品发布工作台');

      await click(fixture.host, '切换为列表视图');
      await click(fixture.host, '切换为暗色主题');
      expect(fixture.host.querySelector('.studio-workbench-cards-list')).not.toBeNull();
      expect(
        fixture.host.querySelector('.studio-workbench[data-studio-theme="dark"]'),
      ).not.toBeNull();
    } finally {
      fixture.dispose();
    }
  });

  it.each(['board button', 'browser history'] as const)(
    'restores the search and pinned scope when returning from a board via %s',
    async (entry) => {
      const { props, opened, goBackToWorkbench } = appMock();
      const requests: ListRequest[] = [];
      const catalog: BoardCatalogService = {
        ...props.catalog,
        listBoards(request) {
          requests.push(request);
          return Promise.resolve({ boards: [{ ...existingBoard, pinned: true }] });
        },
      };
      const fixture = createControlFixture();

      try {
        await act(async () => fixture.render(<StudioApp {...props} catalog={catalog} />));
        await click(fixture.host, '查看已固定');
        await click(fixture.host, '搜索作品');
        await enterSearch(fixture.host, '产品发布');
        await click(fixture.host, '打开白板：产品发布工作台');
        expect(opened).toEqual([existingBoard.boardId]);

        if (entry === 'board button') {
          await click(fixture.host, '返回 Luming Studio II');
        } else {
          await act(async () => goBackToWorkbench());
        }
        expect(fixture.host.querySelector('h1')?.textContent).toBe('已固定');
        expect(fixture.host.querySelector('input[aria-label="搜索作品名称"]')).toHaveProperty(
          'value',
          '产品发布',
        );
        expect(requests.at(-1)).toMatchObject({ query: '产品发布', order: 'recent' });
        expect(requests.at(-1)?.pinnedOnly).toBe(true);
      } finally {
        fixture.dispose();
      }
    },
  );

  it('shares the directory search across history navigation and resets it only on recycle-bin return', async () => {
    const { props } = appMock();
    const { catalog, requests } = catalogFixture(props.catalog);
    const trashedRequests: ListRequest[] = [];
    const catalogManagement: CatalogManagementService = {
      async listTrashedBoards(request) {
        trashedRequests.push(request);
        return { boards: [] };
      },
      manageBoard: async () => {
        throw new Error('Unexpected board management');
      },
      purgeBoards: async () => {
        throw new Error('Unexpected board purge');
      },
      getReceipt: async () => undefined,
    };
    type Location = ReturnType<StudioAppProps['navigation']['read']>;
    let location: Location = { kind: 'workbench' };
    let historyChanged: (() => void) | undefined;
    const navigation: StudioAppProps['navigation'] = {
      read: () => location,
      write: (next) => {
        location = next;
      },
      subscribe(listener) {
        historyChanged = listener;
        return () => {
          historyChanged = undefined;
        };
      },
    };
    const fixture = createControlFixture();

    async function visitHistory(target: Location) {
      await act(async () => {
        location = target;
        historyChanged?.();
      });
    }

    try {
      await act(async () =>
        fixture.render(
          <StudioApp
            {...props}
            catalog={catalog}
            catalogManagement={catalogManagement}
            navigation={navigation}
          />,
        ),
      );
      await click(fixture.host, '查看已固定');
      await click(fixture.host, '搜索作品');
      await enterSearch(fixture.host, 'Alpha');
      await click(fixture.host, '打开回收站');

      const trashSearch = () => fixture.host.querySelector('input[aria-label="搜索回收站名称"]');
      const workbenchSearch = () => fixture.host.querySelector('input[aria-label="搜索作品名称"]');
      expect(trashSearch()).toHaveProperty('value', 'Alpha');
      expect(trashSearch()).not.toBe(document.activeElement);
      expect(trashedRequests.at(-1)).toMatchObject({ query: 'Alpha' });

      await enterSearch(fixture.host, 'Beta', '搜索回收站名称');
      await visitHistory({ kind: 'workbench' });
      expect(workbenchSearch()).toHaveProperty('value', 'Beta');
      expect(requests.at(-1)).toMatchObject({ query: 'Beta', pinnedOnly: true });
      await visitHistory({ kind: 'recycle-bin' });
      expect(trashSearch()).toHaveProperty('value', 'Beta');

      await click(fixture.host, '切换为列表视图');
      await click(fixture.host, '切换为暗色主题');
      await click(fixture.host, '返回 Luming Studio II');
      expect(fixture.host.querySelector('h1')?.textContent).toBe('Luming Studio II');
      expect(workbenchSearch()).toHaveProperty('value', '');
      expect(requests.at(-1)).toMatchObject({ query: '', order: 'recent' });
      expect(requests.at(-1)?.pinnedOnly).toBeUndefined();
      expect(
        fixture.host.querySelector('.studio-workbench[data-studio-theme="dark"]'),
      ).not.toBeNull();
      expect(fixture.host.querySelector('.studio-workbench-cards-list')).not.toBeNull();
    } finally {
      fixture.dispose();
    }
  });
});
