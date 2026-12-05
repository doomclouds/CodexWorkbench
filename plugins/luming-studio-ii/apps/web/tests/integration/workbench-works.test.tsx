import { act } from 'react';
import { expect, it } from 'vitest';
import type {
  BoardCatalogService,
  CatalogFolderService,
  CatalogHtmlPageActions,
  CatalogManagementService,
  CatalogWorkItem,
} from '../../src/data/catalog/index.js';
import { RecycleBinSurface } from '../../src/surfaces/recycle-bin/index.js';
import { WorkbenchSurface } from '../../src/surfaces/workbench/index.js';
import { createControlFixture } from '../support/render-control.js';

type FolderRead = Parameters<CatalogFolderService['listFolder']>[0];
type ManageBoard = Parameters<CatalogManagementService['manageBoard']>[0];
type ManagePage = Parameters<CatalogHtmlPageActions['manage']>[0];

const board = {
  boardId: 'shared-id',
  title: '工作白板',
  pinned: false,
  entryVersion: 1n,
  canManage: true,
};
const page = {
  pageId: 'shared-id',
  title: '交互清单',
  pinned: true,
  entryVersion: 2n,
  canManage: true,
};
const preferences = {
  layout: 'list' as const,
  resolvedTheme: 'light' as const,
  onLayoutChange: () => undefined,
  onThemeChange: () => undefined,
};
const creation = {
  state: { kind: 'idle' as const },
  blocked: false,
  createBusy: false,
  create: () => undefined,
  duplicate: () => undefined,
  query: () => undefined,
  retry: () => undefined,
};

const unexpected = async () => {
  throw new Error('不应触发此操作');
};

function button(host: HTMLElement, label: string) {
  const match = [...host.querySelectorAll('button')].find(
    (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === label,
  );

  if (!match) {
    throw new Error('缺少作品按钮 ' + label);
  }

  return match;
}

function click(host: HTMLElement, label: string) {
  return act(async () => button(host, label).click());
}

function menuItems(host: HTMLElement) {
  return [...host.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim());
}

it('opens parallel works and lets the workbench organize existing pages without authoring them', async () => {
  const fixture = createControlFixture();
  const folder = { folderId: 'project', name: '项目' };
  const folderReads: FolderRead[] = [];
  const catalog: BoardCatalogService = {
    listBoards: async () => ({ boards: [board] }),
    listWorks: async () => ({
      items: [
        { kind: 'board', board },
        { kind: 'htmlPage', page },
      ],
    }),
    createBoard: unexpected,
    getReceipt: unexpected,
    folders: {
      async listFolder(request) {
        folderReads.push(request);
        if (request.folderId) {
          return {
            path: [folder],
            items: [
              { kind: 'board', board },
              { kind: 'htmlPage', page },
            ],
          };
        }

        return { path: [], items: [{ kind: 'folder', folder }] };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
  };
  const pageRequests: ManagePage[] = [];
  const openedBoards: string[] = [];
  const openedPages: string[] = [];
  const htmlPages: CatalogHtmlPageActions = {
    async manage(request) {
      pageRequests.push(request);
    },
  };

  try {
    await act(async () =>
      fixture.render(
        <WorkbenchSurface
          catalog={catalog}
          creation={creation}
          createCommandId={() => 'workbench-1'}
          preferences={preferences}
          onOpenBoard={(id) => openedBoards.push(id)}
          onOpenHtmlPage={(id) => openedPages.push(id)}
          htmlPages={htmlPages}
        />,
      ),
    );
    await click(fixture.host, '打开文件夹：项目');
    expect(folderReads.at(-1)).toMatchObject({ folderId: 'project', includeHtmlPages: true });
    await click(fixture.host, '筛选作品');
    await click(fixture.host, '最近作品');
    await click(fixture.host, '筛选作品');
    await click(fixture.host, '全部作品');
    expect(button(fixture.host, '打开文件夹：项目').getAttribute('aria-current')).toBe('page');
    await click(fixture.host, '打开白板：工作白板');
    await click(fixture.host, '打开 HTML 页面：交互清单');
    expect(openedBoards).toEqual([board.boardId]);
    expect(openedPages).toEqual([page.pageId]);

    expect(button(fixture.host, '新建白板')).toBeDefined();
    expect(fixture.host.querySelector('input[accept*=".html"]')).toBeNull();
    await click(fixture.host, '新建作品');
    expect(menuItems(fixture.host)).toEqual(['白板', '导入作品']);
    await click(fixture.host, '新建作品');

    await click(fixture.host, '管理文件夹：项目');
    expect(menuItems(fixture.host)).toEqual(['新建白板', '新建子文件夹', '重命名']);
    await click(fixture.host, '管理文件夹：项目');

    await click(fixture.host, '管理作品：交互清单');
    await click(fixture.host, '取消固定');
    expect(pageRequests).toEqual([
      {
        commandId: 'workbench-1',
        pageId: page.pageId,
        expectedEntryVersion: page.entryVersion,
        operation: { kind: 'pinned', pinned: false },
      },
    ]);
  } finally {
    fixture.dispose();
  }
});

it('routes recovery of a page to its own service when a board shares its identifier', async () => {
  const fixture = createControlFixture();
  let works: CatalogWorkItem[] = [
    { kind: 'board', board, trashedAtMillis: 120n },
    { kind: 'htmlPage', page, trashedAtMillis: 100n },
  ];
  const boardRequests: ManageBoard[] = [];
  const management: CatalogManagementService = {
    listTrashedBoards: unexpected,
    listTrashedWorks: async () => ({ items: works }),
    async manageBoard(input) {
      boardRequests.push(input);

      return unexpected();
    },
    purgeBoards: unexpected,
    getReceipt: unexpected,
  };
  const pageRequests: ManagePage[] = [];
  const htmlPages: CatalogHtmlPageActions = {
    async manage(input) {
      pageRequests.push(input);
      works = works.filter(({ kind }) => kind === 'board');
    },
  };

  try {
    await act(async () =>
      fixture.render(
        <RecycleBinSurface
          management={management}
          htmlPages={htmlPages}
          createCommandId={() => 'restore-page-1'}
          preferences={preferences}
          onBack={() => undefined}
        />,
      ),
    );
    await click(fixture.host, '恢复作品：交互清单');
    expect(pageRequests).toEqual([
      {
        pageId: page.pageId,
        commandId: 'restore-page-1',
        expectedEntryVersion: page.entryVersion,
        operation: { kind: 'restore' },
      },
    ]);
    expect(boardRequests).toEqual([]);
    expect(button(fixture.host, '恢复作品：工作白板')).toBeDefined();
    expect(fixture.host.querySelector('[aria-label="恢复作品：交互清单"]')).toBeNull();
  } finally {
    fixture.dispose();
  }
});

it('retries an uncertain HTML creation with the same command and opens the saved page once', async () => {
  const fixture = createControlFixture();
  const catalog: BoardCatalogService = {
    listBoards: async () => ({ boards: [] }),
    listWorks: async () => ({ items: [] }),
    createBoard: unexpected,
    getReceipt: unexpected,
  };
  const commands: string[] = [];
  const openedPages: string[] = [];
  let sequence = 0;

  try {
    await act(async () =>
      fixture.render(
        <WorkbenchSurface
          catalog={catalog}
          creation={creation}
          createCommandId={() => 'create-' + ++sequence}
          preferences={preferences}
          onOpenBoard={() => undefined}
          onOpenHtmlPage={(id) => openedPages.push(id)}
          createHtmlPage={async (commandId, folderId) => {
            expect(folderId).toBeUndefined();
            commands.push(commandId);
            if (commands.length === 1) {
              throw new Error('连接中断');
            }

            return 'new-html-page';
          }}
        />,
      ),
    );
    await act(async () => {
      const createPage = button(fixture.host, '新建 HTML 页面');
      createPage.click();
      createPage.click();
    });
    expect(commands).toEqual(['create-1']);
    expect(openedPages).toEqual([]);
    expect(fixture.host.querySelector('[role="alert"]')?.textContent).toContain(
      '新建 HTML 页面失败。连接中断',
    );

    await click(fixture.host, '新建 HTML 页面');
    expect(commands).toEqual(['create-1', 'create-1']);
    expect(openedPages).toEqual(['new-html-page']);
  } finally {
    fixture.dispose();
  }
});
