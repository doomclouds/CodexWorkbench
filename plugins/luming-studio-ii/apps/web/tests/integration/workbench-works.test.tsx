import { act, Profiler } from 'react';
import { expect, it } from 'vitest';
import type {
  BoardCatalogService,
  CatalogFolderService,
  CatalogHtmlPageActions,
  CatalogManagementService,
  CatalogWork,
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
  return [...host.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].map((item) =>
    item.textContent.trim(),
  );
}

it('retains stable previews while updating card actions and a replacement preview renderer', async () => {
  const fixture = createControlFixture();
  const catalog: BoardCatalogService = {
    listBoards: async () => ({ boards: [{ ...board, previewRevision: 1n }] }),
    createBoard: unexpected,
    getReceipt: unexpected,
  };
  const rendered: string[] = [];
  const opened: string[] = [];
  function preview(name: string) {
    return () => {
      rendered.push(name);
      return <span>{name}</span>;
    };
  }
  function render(action: string, renderer: ReturnType<typeof preview>) {
    return act(async () =>
      fixture.render(
        <WorkbenchSurface
          catalog={catalog}
          creation={creation}
          createCommandId={() => 'workbench-previews'}
          preferences={{ ...preferences, layout: 'grid' }}
          onOpenBoard={(id) => opened.push(action + id)}
          renderThumbnail={renderer}
        />,
      ),
    );
  }

  try {
    const original = preview('first');
    await render('initial-', original);
    await render('updated-', original);
    await click(fixture.host, '打开白板：工作白板');
    expect(opened).toEqual(['updated-' + board.boardId]);
    expect(rendered).toEqual(['first']);
    await render('updated-', preview('second'));
    expect(rendered).toEqual(['first', 'second']);
    expect(fixture.host.textContent).toContain('second');
  } finally {
    fixture.dispose();
  }
});

it('keeps a complete folder static until a refresh resolves and updates only changed previews', async () => {
  const fixture = createControlFixture();
  let cursor = 'catalog:1';
  let notify: ((cursor: string) => void) | undefined;
  let finish!: () => void;
  const refreshing = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const catalog: BoardCatalogService = {
    listBoards: async () => ({ boards: [], catalogCursor: cursor }),
    watchChanges(_cursor, onChange) {
      notify = onChange;
    },
    createBoard: unexpected,
    getReceipt: unexpected,
    folders: {
      async listFolder() {
        if (cursor !== 'catalog:1') {
          await refreshing;
        }
        const title = cursor === 'catalog:1' ? board.title : '改名后';
        const headRevision = cursor === 'catalog:3' ? 2n : 1n;
        return {
          path: [],
          items: [
            { kind: 'board', board: { ...board, title, previewRevision: 1n } },
            {
              kind: 'htmlPage',
              page: { ...page, headRevision, canManage: cursor !== 'catalog:4' },
            },
          ],
        };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
  };
  const previews: string[] = [];
  let commits = 0;
  const renderPreview = (name: string) => {
    previews.push(name);
    return <span>{name}</span>;
  };

  try {
    await act(async () =>
      fixture.render(
        <Profiler
          id="folder"
          onRender={() => {
            commits += 1;
          }}
        >
          <WorkbenchSurface
            catalog={catalog}
            creation={creation}
            createCommandId={() => 'folder-previews'}
            preferences={{ ...preferences, layout: 'grid' }}
            onOpenBoard={() => undefined}
            renderThumbnail={({ revision }) => renderPreview('board-' + revision)}
            renderHtmlThumbnail={({ revision }) => renderPreview('page-' + revision)}
          />
        </Profiler>,
      ),
    );
    expect(previews).toEqual(['board-1', 'page-1']);
    const initial = commits;
    cursor = 'catalog:2';
    await act(async () => notify?.(cursor));
    expect.soft(commits - initial).toBe(0);
    const title = button(fixture.host, '打开白板：工作白板').querySelector('h3');
    expect(title?.textContent).toBe('工作白板');
    await act(async () => finish());
    expect(button(fixture.host, '打开白板：改名后').querySelector('h3')).toBe(title);
    expect(title?.textContent).toBe('改名后');
    expect(title?.title).toBe('改名后');
    cursor = 'catalog:3';
    await act(async () => notify?.(cursor));
    expect(previews).toEqual(['board-1', 'page-1', 'page-2']);
    cursor = 'catalog:4';
    await act(async () => notify?.(cursor));
    expect(fixture.host.textContent).not.toContain('page-2');
    expect(fixture.host.textContent).not.toContain('page-1');
  } finally {
    finish();
    fixture.dispose();
  }
});

it.each(['grid', 'list'] as const)(
  'shows direct works when browsing folders in %s layout',
  async (layout) => {
    const fixture = createControlFixture();
    const { host } = fixture;
    const project = { folderId: 'project', projectId: 'project', name: 'CodexWorkbench' };
    const child = { folderId: 'studio', projectId: project.projectId, name: 'Studio II' };
    const location = { folderId: project.folderId, projectId: project.projectId };
    const workEntry = {
      ...location,
      pinned: false,
      entryVersion: 1n,
      canManage: true,
    };
    const works: CatalogWork[] = [
      { kind: 'board', board: { ...board, ...location, previewRevision: 1n } },
      { kind: 'htmlPage', page: { ...page, ...location } },
      {
        kind: 'workbook',
        workbook: { ...workEntry, workbookId: 'feature-map', title: '功能地图' },
      },
      {
        kind: 'document',
        documentEntry: {
          ...workEntry,
          documentId: 'manual',
          title: '项目手册',
          preview: { lines: [{ kind: 'text', text: '使用说明' }] },
        },
      },
    ];
    const nestedWork = {
      ...board,
      projectId: project.projectId,
      boardId: 'nested',
      title: '内部走查',
      folderId: child.folderId,
    };
    const catalog: BoardCatalogService = {
      listBoards: async () => ({ boards: [] }),
      listWorks: async () => ({ items: [...works, { kind: 'board', board: nestedWork }] }),
      createBoard: unexpected,
      getReceipt: unexpected,
      folders: {
        async listFolder({ folderId }) {
          if (folderId === child.folderId) {
            return { path: [project, child], items: [{ kind: 'board', board: nestedWork }] };
          }
          if (folderId === project.folderId) {
            return {
              path: [project],
              items: [{ kind: 'folder', folder: child, hasChildFolders: false }, ...works],
            };
          }

          return {
            path: [],
            items: [{ kind: 'folder', folder: project, hasChildFolders: true }],
          };
        },
        createFolder: unexpected,
        renameFolder: unexpected,
        moveBoardToFolder: unexpected,
      },
    };
    const opened: string[] = [];
    const openNestedWork = '打开目录中的白板：内部走查';
    const prepared: string[] = [];
    const editorModules = {
      workbook: () => prepared.push('workbook'),
      document: (text: boolean) => prepared.push('document/' + String(text)),
    };
    const nestedCard = '[aria-label="打开白板：内部走查"]';

    try {
      await act(async () =>
        fixture.render(
          <WorkbenchSurface
            catalog={catalog}
            creation={creation}
            createCommandId={() => 'workbench-tree'}
            editorModules={editorModules}
            preferences={{ ...preferences, layout }}
            onOpenBoard={(id) => opened.push('board/' + id)}
            onOpenHtmlPage={(id) => opened.push('page/' + id)}
            onOpenWorkbook={(id) => opened.push('workbook/' + id)}
            onOpenDocument={(id) => opened.push('document/' + id)}
            htmlPages={{ manage: unexpected }}
            workbooks={{ manage: unexpected }}
            documents={{ manage: unexpected }}
            renderThumbnail={() => <img alt="" src="/thumbnail.svg" />}
          />,
        ),
      );
      const tree = host.querySelector<HTMLElement>('nav[aria-label="作品库目录"]');
      if (!tree) {
        throw new Error('缺少作品库目录');
      }

      await click(tree, '打开项目：CodexWorkbench');
      expect(button(tree, '打开文件夹：Studio II').textContent).toBe('Studio II');
      expect(button(host, '进入文件夹：Studio II')).toBeDefined();
      expect(tree.querySelector('[aria-label="' + openNestedWork + '"]')).toBeNull();
      expect(host.querySelector(nestedCard)).toBeNull();
      const press = (target: HTMLElement, pointerType = 'mouse', button = 0) => {
        act(() => {
          target.dispatchEvent(
            new PointerEvent('pointerdown', { bubbles: true, pointerType, button }),
          );
        });
      };
      const manual = button(host, '打开文档：项目手册');
      press(manual, 'touch');
      press(manual, 'mouse', 2);
      press(button(tree, '打开目录中的白板：工作白板'));
      press(button(tree, '打开目录中的HTML 页面：交互清单'));
      expect(prepared).toEqual([]);
      press(manual);
      const workbook = button(tree, '打开目录中的表格工作簿：功能地图');
      press(workbook);
      expect(prepared).toEqual(['document/true']);
      await new Promise(window.requestAnimationFrame.bind(window));
      expect(prepared).toEqual(['document/true']);
      expect(opened).toEqual([]);
      await click(tree, '打开目录中的白板：工作白板');
      await click(tree, '打开目录中的HTML 页面：交互清单');
      await click(tree, '打开目录中的表格工作簿：功能地图');
      await click(tree, '打开目录中的文档：项目手册');
      expect(opened).toEqual([
        'board/shared-id',
        'page/shared-id',
        'workbook/feature-map',
        'document/manual',
      ]);
      expect(
        button(tree, '打开项目：CodexWorkbench').querySelector('span:not([aria-hidden])')
          ?.textContent,
      ).toBe('CodexWorkbench');
      expect(document.activeElement).toBe(button(tree, '所有空间'));

      const boardCard = button(host, '打开白板：工作白板').closest('article');
      expect(boardCard?.closest('.studio-workbench-cards-' + layout)).toBeTruthy();
      expect(tree.contains(boardCard)).toBe(false);
      if (layout === 'grid') {
        expect(boardCard?.querySelector('img[src="/thumbnail.svg"]')).toBeTruthy();
      }

      await click(tree, '展开文件夹：Studio II');
      expect(host.querySelector(nestedCard)).toBeNull();
      await click(tree, openNestedWork);
      expect(opened.at(-1)).toBe('board/nested');
      await click(tree, '折叠文件夹：Studio II');
      expect(tree.querySelector('[aria-label="' + openNestedWork + '"]')).toBeNull();
      await click(tree, '所有空间');
      expect(tree.querySelector('[aria-label="打开目录中的白板：工作白板"]')).toBeNull();
      expect(button(tree, '全部作品').getAttribute('aria-current')).toBe('page');
      expect(document.activeElement).toBe(button(tree, '打开项目：CodexWorkbench'));
      expect(button(host, '打开白板：工作白板')).toBeDefined();
      expect(button(host, '打开白板：内部走查')).toBeDefined();

      await click(tree, '打开项目：CodexWorkbench');
      await click(tree, '打开文件夹：Studio II');
      expect(button(tree, '打开文件夹：Studio II').getAttribute('aria-current')).toBe('page');
      expect(button(host, '打开白板：内部走查')).toBeDefined();
      expect(host.querySelector('[aria-label="打开白板：工作白板"]')).toBeNull();
    } finally {
      fixture.dispose();
    }
  },
);

it('opens unassigned works and ordinary folders directly without adding a second root level', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const project = { folderId: 'project', projectId: 'project', name: '设计' };
  const folder = { folderId: 'reports', name: '评审记录' };
  const standalone: CatalogWork = { kind: 'board', board };
  const assigned: CatalogWork = {
    kind: 'htmlPage',
    page: {
      ...page,
      projectId: project.projectId,
      folderId: project.folderId,
      projectName: project.name,
    },
  };
  const catalog: BoardCatalogService = {
    listBoards: unexpected,
    listWorks: async ({ unassignedOnly }) => ({
      items: unassignedOnly ? [standalone] : [standalone, assigned],
    }),
    createBoard: unexpected,
    getReceipt: unexpected,
    projects: { resolve: unexpected, list: unexpected, managePurpose: unexpected },
    folders: {
      async listFolder({ folderId }) {
        if (folderId) {
          return { path: [folder], items: [] };
        }

        return {
          path: [],
          items: [{ kind: 'folder', folder: project }, { kind: 'folder', folder }, standalone],
        };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
  };
  const opened: string[] = [];
  try {
    await act(async () =>
      fixture.render(
        <WorkbenchSurface
          catalog={catalog}
          creation={creation}
          preferences={preferences}
          createCommandId={() => 'unassigned'}
          onOpenBoard={(id) => opened.push(id)}
          onOpenHtmlPage={(id) => opened.push(id)}
          htmlPages={{ manage: unexpected }}
        />,
      ),
    );
    expect(host.querySelectorAll('article')).toHaveLength(2);
    expect(host.querySelector('[aria-label="打开文件夹：作品库"]')).toBeNull();
    expect(button(host, '展开文件夹：作品库').getAttribute('aria-expanded')).toBe('false');
    expect(button(host, '管理文件夹：作品库')).toBeDefined();
    await click(host, '查看未归入项目');
    expect(button(host, '查看未归入项目').getAttribute('aria-current')).toBe('page');
    expect(button(host, '折叠文件夹：作品库').getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[aria-label="进入项目：设计"]')).toBeNull();
    expect(host.querySelectorAll('article')).toHaveLength(1);
    expect(button(host, '打开白板：工作白板')).toBeDefined();
    await click(host, '打开目录中的白板：工作白板');
    expect(opened).toEqual([board.boardId]);
    await click(host, '折叠文件夹：作品库');
    expect(host.querySelector('[aria-label="打开目录中的白板：工作白板"]')).toBeNull();
    await click(host, '进入文件夹：评审记录');
    expect(button(host, '打开文件夹：评审记录').getAttribute('aria-current')).toBe('page');
  } finally {
    fixture.dispose();
  }
});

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
    await click(fixture.host, '展开文件夹：作品库');
    await click(fixture.host, '打开文件夹：项目');
    expect(folderReads.at(-1)).toMatchObject({ folderId: 'project', includeHtmlPages: true });
    await click(fixture.host, '首页');
    expect(button(fixture.host, '首页').getAttribute('aria-current')).toBe('page');
    expect(fixture.host.textContent).toContain('继续你的创作');
    await click(fixture.host, '查看已固定');
    expect(fixture.host.querySelector('h1')?.textContent).toBe('已固定');
    await click(fixture.host, '打开文件夹：项目');
    expect(button(fixture.host, '打开文件夹：项目').getAttribute('aria-current')).toBe('page');
    expect(fixture.host.textContent).not.toContain('继续你的创作');
    await click(fixture.host, '首页');
    expect(button(fixture.host, '筛选作品').hasAttribute('data-active')).toBe(false);
    await click(fixture.host, '筛选作品');
    expect(menuItems(fixture.host)).toEqual(['全部形式', '仅白板', '仅 HTML 页面']);
    await click(fixture.host, '筛选作品');
    await click(fixture.host, '返回 Luming Studio II');
    expect(button(fixture.host, '打开文件夹：作品库').getAttribute('aria-current')).toBe('page');
    await click(fixture.host, '打开文件夹：项目');
    expect(button(fixture.host, '打开文件夹：项目').getAttribute('aria-current')).toBe('page');
    await click(fixture.host, '打开白板：工作白板');
    await click(fixture.host, '打开 HTML 页面：交互清单');
    expect(openedBoards).toEqual([board.boardId]);
    expect(openedPages).toEqual([page.pageId]);

    expect(button(fixture.host, '新建白板')).toBeDefined();
    expect(fixture.host.querySelector('input[accept*=".html"]')).toBeNull();
    await click(fixture.host, '新建作品');
    expect(menuItems(fixture.host)).toEqual(['白板', '新建子文件夹', '导入作品（未归入项目）']);
    const importAction = button(fixture.host, '导入作品');
    expect(importAction.getAttribute('aria-description')).toBe('导入到未归入项目');
    expect(importAction.disabled).toBe(true);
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
  const previews: string[] = [];
  let works: CatalogWorkItem[] = [
    { kind: 'board', board: { ...board, previewRevision: 2n }, trashedAtMillis: 120n },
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
          preferences={{ ...preferences, layout: 'grid' }}
          renderThumbnail={({ boardId }) => {
            previews.push(boardId);
            return <span>白板封面</span>;
          }}
          onBack={() => undefined}
        />,
      ),
    );
    const checkbox = fixture.host.querySelector<HTMLInputElement>(
      '[aria-label="选择作品：工作白板"]',
    );
    await act(async () => checkbox?.click());
    expect(checkbox?.checked).toBe(true);
    await click(fixture.host, '清除选择');
    expect(checkbox?.checked).toBe(false);
    expect(previews).toEqual([board.boardId]);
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
