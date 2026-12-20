import { act } from 'react';
import { expect, it } from 'vitest';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { BoardCatalogService as WireCatalog } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { createBoardCatalogService } from '../../src/data/catalog/index.js';
import type {
  BoardCatalogService,
  CatalogFolderLifecycle,
  DeletedCatalogFolder,
  FolderDeletePreview,
} from '../../src/data/catalog/index.js';
import { RecycleBinSurface } from '../../src/surfaces/recycle-bin/index.js';
import { WorkbenchSurface } from '../../src/surfaces/workbench/index.js';
import { createControlFixture } from '../support/render-control.js';

type DeleteCommand = Parameters<CatalogFolderLifecycle['delete']>[0];
type ReadBatchesRequest = Parameters<CatalogFolderLifecycle['list']>[0];
type RestoreCommand = Parameters<CatalogFolderLifecycle['restore']>[0];
type PurgeCommand = Parameters<CatalogFolderLifecycle['purge']>[0];
type FolderPurgeMethods = Pick<CatalogFolderLifecycle, 'previewPurge' | 'purge'>;
type RecycleFixtureLifecycle = Omit<CatalogFolderLifecycle, keyof FolderPurgeMethods> &
  Partial<FolderPurgeMethods>;

const folder = { folderId: 'folder-1', name: '走查记录' };
const project = { folderId: 'project-1', projectId: 'project-1', name: '商户端' };
const counts = { folders: 1, boards: 2, htmlPages: 1, workbooks: 0 };
const preview: FolderDeletePreview = {
  folder,
  direct: counts,
  recursive: { ...counts, boards: 3 },
  version: 'before',
  conflicts: [],
};
const batch: DeletedCatalogFolder = {
  folder,
  batchId: 'batch-1',
  recursive: true,
  counts,
  trashedAtMillis: 1_794_657_600_000n,
  originalPath: [folder],
};
const emptyContents = { folders: 0, boards: 0, htmlPages: 0, workbooks: 0 };
const purgeWorks = [
  { kind: 'board', title: '评审白板', folderPath: [] },
  { kind: 'board', title: '归档白板', folderPath: ['归档'] },
  { kind: 'htmlPage', title: '发布页面', folderPath: [] },
] as const;
const noop = () => undefined;
const preferences = {
  layout: 'list' as const,
  resolvedTheme: 'dark' as const,
  onLayoutChange: noop,
  onThemeChange: noop,
};
const unexpected = async () => {
  throw new Error('不应调用');
};

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
      configurable: true,
    },
    close: {
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
      configurable: true,
    },
  });
}

function requestError(status: number) {
  return Object.assign(new Error('请求失败'), { status });
}

function getButton(root: ParentNode, name: string | RegExp) {
  const item = [...root.querySelectorAll('button')].find((node) => {
    const label = node.getAttribute('aria-label') ?? node.textContent.trim();
    return typeof name === 'string' ? label === name : name.test(label);
  });

  if (!item) {
    throw new Error('按钮不存在：' + name);
  }

  return item;
}

async function click(root: ParentNode, name: string | RegExp) {
  await act(async () => getButton(root, name).click());
}

function renderLibrary(
  fixture: ReturnType<typeof createControlFixture>,
  service: Omit<CatalogFolderLifecycle, 'previewPurge' | 'purge'>,
  layout: 'list' | 'grid' = 'list',
) {
  const catalog: BoardCatalogService = {
    folderLifecycle: { ...service, previewPurge: unexpected, purge: unexpected },
    listBoards: async () => ({ boards: [] }),
    createBoard: unexpected,
    getReceipt: unexpected,
    folders: {
      async listFolder({ folderId }) {
        if (folderId) {
          return { path: [folderId === project.folderId ? project : folder], items: [] };
        }

        return {
          path: [],
          items: [
            { kind: 'folder', folder: project, hasChildFolders: true },
            { kind: 'folder', folder, hasChildFolders: true },
          ],
        };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
  };
  let sequence = 0;
  return act(async () =>
    fixture.render(
      <WorkbenchSurface
        catalog={catalog}
        preferences={{ ...preferences, layout }}
        createCommandId={() => 'command-' + ++sequence}
        onOpenBoard={noop}
        creation={{
          state: { kind: 'idle' },
          blocked: false,
          createBusy: false,
          create: noop,
          duplicate: noop,
          query: noop,
          retry: noop,
        }}
      />,
    ),
  );
}

async function openDeleteDialog(host: HTMLElement) {
  await click(host, '展开文件夹：作品库');
  await click(host, '管理文件夹：走查记录');
  await click(document, '删除文件夹');
  const dialog = host.querySelector<HTMLDialogElement>('dialog[open]');
  if (!dialog) {
    throw new Error('未打开删除确认');
  }

  return dialog;
}

it('keeps contents by default and requires another confirmation after a changed preview', async () => {
  const fixture = createControlFixture();
  const submitted: DeleteCommand[] = [];

  try {
    await renderLibrary(fixture, {
      async preview() {
        return submitted.length
          ? { ...preview, direct: { ...counts, boards: 5 }, version: 'after' }
          : preview;
      },
      async delete(input) {
        submitted.push(input);
        if (submitted.length === 1) {
          throw requestError(409);
        }

        return { ...batch, recursive: false };
      },
      restore: unexpected,
      list: unexpected,
    });
    const dialog = await openDeleteDialog(fixture.host);
    expect(dialog.querySelector('input')?.checked).toBe(false);
    expect(dialog.textContent).toContain('将移到「作品库」');
    await click(dialog, '删除文件夹');
    expect(submitted).toHaveLength(1);
    expect(dialog.textContent).toContain('5 件白板');
    expect(dialog.textContent).toContain('目录内容已变化');
    await click(dialog, '删除文件夹');
    expect(submitted).toEqual([
      {
        folderId: folder.folderId,
        commandId: 'command-1',
        recursive: false,
        expectedVersion: 'before',
      },
      {
        folderId: folder.folderId,
        commandId: 'command-2',
        recursive: false,
        expectedVersion: 'after',
      },
    ]);
  } finally {
    fixture.dispose();
  }
});

it('blocks lifting conflicting folder names and retries the same scoped recursive command', async () => {
  const fixture = createControlFixture();
  const submitted: DeleteCommand[] = [];

  try {
    await renderLibrary(
      fixture,
      {
        preview: async () => ({ ...preview, conflicts: ['第一轮'] }),
        async delete(input) {
          submitted.push(input);
          if (submitted.length === 1) {
            throw new Error('网络已断开');
          }

          return batch;
        },
        restore: unexpected,
        list: unexpected,
      },
      'grid',
    );
    const dialog = await openDeleteDialog(fixture.host);
    expect(getButton(dialog, '删除文件夹').disabled).toBe(true);
    expect(dialog.textContent).toContain('第一轮');
    await act(async () => dialog.querySelector('input')?.click());
    expect(dialog.textContent).toContain('3 件白板');
    await click(dialog, '移到回收站');
    await click(dialog, '移到回收站');
    expect(submitted[0]).toEqual({
      folderId: folder.folderId,
      recursive: true,
      expectedVersion: 'before',
      commandId: 'command-1',
    });
    expect(submitted[1]).toEqual(submitted[0]);
  } finally {
    fixture.dispose();
  }
});

it('reports an already purged folder after replaying a delete with a lost response', async () => {
  const fixture = createControlFixture();
  const method = WireCatalog.method.deleteFolder;
  const submitted: DeleteCommand[] = [];
  const { folderLifecycle } = createBoardCatalogService(async (path, bytes) => {
    expect(path).toBe('/' + method.parent.typeName + '/' + method.name);
    const { folderId, commandId, expectedVersion, recursive } = fromBinary(method.input, bytes);
    submitted.push({ folderId, commandId, expectedVersion, recursive: recursive === true });
    if (submitted.length === 1) {
      throw new Error('网络已断开');
    }

    return toBinary(method.output, create(method.output, { purgedBatchId: commandId }));
  });

  if (!folderLifecycle) {
    throw new Error('没有文件夹操作');
  }

  try {
    await renderLibrary(fixture, {
      preview: async () => preview,
      delete: (input, signal) => folderLifecycle.delete(input, signal),
      restore: unexpected,
      list: unexpected,
    });
    const dialog = await openDeleteDialog(fixture.host);
    await click(dialog, '删除文件夹');
    expect(dialog.textContent).toContain('网络已断开');

    await click(dialog, '删除文件夹');
    expect(submitted).toEqual([submitted[0], submitted[0]]);
    expect(fixture.host.querySelector('dialog[open]')).toBeNull();
    expect(fixture.host.textContent).toContain('文件夹回收已完成，随后已永久删除。');
    expect(fixture.host.textContent).not.toContain('撤销');
    await click(fixture.host, '关闭提示');
    expect(fixture.host.textContent).not.toContain('随后已永久删除');
  } finally {
    fixture.dispose();
  }
});

it('hides the project deletion action and confirms only the folder after its contents are removed', async () => {
  const fixture = createControlFixture();
  const submitted: DeleteCommand[] = [];

  try {
    await renderLibrary(fixture, {
      async preview() {
        return submitted.length
          ? { ...preview, direct: emptyContents, recursive: emptyContents, version: 'empty' }
          : preview;
      },
      async delete(input) {
        submitted.push(input);
        if (submitted.length === 1) {
          throw requestError(409);
        }

        return { ...batch, recursive: false, counts: emptyContents };
      },
      restore: unexpected,
      list: unexpected,
    });
    expect(
      [...fixture.host.querySelectorAll('button')].some(
        (button) => button.getAttribute('aria-label') === '管理文件夹：商户端',
      ),
    ).toBe(false);
    const dialog = await openDeleteDialog(fixture.host);
    await act(async () => dialog.querySelector('input')?.click());
    await click(dialog, '移到回收站');
    expect(dialog.querySelector('input')).toBeNull();
    await click(dialog, '删除文件夹');
    expect(submitted[1]).toMatchObject({ recursive: false, expectedVersion: 'empty' });
  } finally {
    fixture.dispose();
  }
});

it('keeps the confirmation open when the server denies recursive deletion', async () => {
  const fixture = createControlFixture();
  const submitted: DeleteCommand[] = [];

  try {
    await renderLibrary(fixture, {
      preview: async () => preview,
      async delete(input) {
        submitted.push(input);
        if (input.recursive) {
          throw requestError(403);
        }

        return { ...batch, recursive: false };
      },
      restore: unexpected,
      list: unexpected,
    });
    const dialog = await openDeleteDialog(fixture.host);
    const checkbox = dialog.querySelector('input');
    await act(async () => checkbox?.click());
    await click(dialog, '移到回收站');
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('无权回收此文件夹中的全部作品');
    await act(async () => checkbox?.click());
    await click(dialog, '删除文件夹');
    expect(submitted.map(({ recursive }) => recursive)).toEqual([true, false]);
    expect(fixture.host.textContent).toContain('文件夹已删除，内容已保留');
  } finally {
    fixture.dispose();
  }
});

it('keeps the folder undo available until it receives the original folder identity', async () => {
  const fixture = createControlFixture();
  const restored: RestoreCommand[] = [];

  try {
    await renderLibrary(fixture, {
      preview: async () => preview,
      delete: async () => ({ ...batch, recursive: false }),
      async restore(input) {
        restored.push(input);
        return restored.length === 1 ? project : folder;
      },
      list: unexpected,
    });
    const dialog = await openDeleteDialog(fixture.host);
    await click(dialog, '删除文件夹');
    await click(fixture.host, '撤销');
    expect(fixture.host.textContent).toContain('恢复回执与选中的文件夹不符');
    await click(fixture.host, '撤销');
    expect(restored).toEqual([
      { batchId: 'batch-1', commandId: 'command-2' },
      { batchId: 'batch-1', commandId: 'command-2' },
    ]);
    expect(fixture.host.textContent).not.toContain('文件夹已删除');
  } finally {
    fixture.dispose();
  }
});

it('keeps the selected folder on transient failures and falls back after confirmed removal', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const parent = { ...folder, projectId: project.projectId };
  const child = { folderId: 'folder-2', projectId: project.projectId, name: '第一轮' };
  const board = { boardId: 'work-1', title: '第一轮说明', pinned: false, entryVersion: 1n };
  const created: (string | undefined)[] = [];
  let cursor = 'catalog:1';
  let notify: ((cursor: string) => void) | undefined;
  let status = 0;
  let reconnect: (() => void) | undefined;
  let childReads = 0;
  let finishParent: () => void = noop;
  const parentRefresh = new Promise<void>((resolve) => {
    finishParent = resolve;
  });
  const catalog: BoardCatalogService = {
    listBoards: async () => ({ boards: [], catalogCursor: cursor }),
    observeOnline(listener) {
      reconnect = listener;
      return () => {
        reconnect = undefined;
      };
    },
    watchChanges(_cursor, onChange) {
      notify = onChange;
    },
    createBoard: unexpected,
    getReceipt: unexpected,
    folders: {
      async listFolder({ folderId }) {
        if (folderId === child.folderId) {
          childReads += 1;
          if (status === 403 || status === 404) {
            throw requestError(status);
          }
          if (status === 500) {
            throw new Error('网络断开');
          }

          return { path: [project, parent, child], items: [{ kind: 'board', board }] };
        }
        if (folderId === parent.folderId) {
          if (status === 404) {
            await parentRefresh;
          }
          return {
            path: [project, parent],
            items: status === 404 ? [] : [{ kind: 'folder', folder: child }],
          };
        }
        if (folderId === project.folderId) {
          return {
            path: [project],
            items: [{ kind: 'folder', folder: parent, hasChildFolders: true }],
          };
        }

        return { path: [], items: [{ kind: 'folder', folder: project, hasChildFolders: true }] };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
  };
  const breadcrumb = () =>
    host.querySelector('[aria-label="文件夹路径"] [aria-current="page"]')?.textContent;
  async function changeFromOtherWindow(nextStatus: number, nextCursor: string) {
    await act(async () => {
      status = nextStatus;
      cursor = nextCursor;
      notify?.(cursor);
    });
  }

  async function expectNoReconnectRead() {
    const previousReads = childReads;
    await act(async () => reconnect?.());
    expect(childReads).toBe(previousReads);
  }

  try {
    await act(async () =>
      fixture.render(
        <WorkbenchSurface
          catalog={catalog}
          preferences={{ ...preferences, layout: 'grid' }}
          createCommandId={() => 'command'}
          onOpenBoard={noop}
          creation={{
            state: { kind: 'idle' },
            blocked: false,
            createBusy: false,
            create: (folderId) => created.push(folderId),
            duplicate: noop,
            query: noop,
            retry: noop,
          }}
        />,
      ),
    );
    await click(host, '打开项目：商户端');
    await click(host, '进入文件夹：走查记录');
    await click(host, '进入文件夹：第一轮');
    expect(breadcrumb()).toBe('第一轮');
    expect(getButton(host, '打开白板：第一轮说明')).toBeTruthy();

    for (const error of [403, 500]) {
      await changeFromOtherWindow(error, 'catalog:' + error);
      await expectNoReconnectRead();
      expect(breadcrumb()).toBe('第一轮');
      expect(getButton(host, '打开白板：第一轮说明')).toBeTruthy();
      expect(host.textContent).toContain('读取文件夹失败');
    }

    await changeFromOtherWindow(404, 'catalog:501');
    await expectNoReconnectRead();
    expect(getButton(host, '新建作品').disabled).toBe(true);
    expect(getButton(host, '在当前文件夹新建白板').disabled).toBe(true);
    expect(host.textContent).toContain('此文件夹已移至回收站');
    expect(host.textContent).not.toContain('第一轮说明');
    expect(created).toEqual([]);

    await act(async () => finishParent());
    expect(breadcrumb()).toBe('走查记录');
    expect(getButton(host, '新建作品').disabled).toBe(false);
    await click(host, '在当前文件夹新建白板');
    expect(created).toEqual([parent.folderId]);
  } finally {
    finishParent();
    fixture.dispose();
  }
});

function renderRecycleBin(
  fixture: ReturnType<typeof createControlFixture>,
  folderLifecycle: RecycleFixtureLifecycle,
) {
  let sequence = 0;
  return act(async () =>
    fixture.render(
      <RecycleBinSurface
        folderLifecycle={{ previewPurge: unexpected, purge: unexpected, ...folderLifecycle }}
        management={{
          listTrashedBoards: async () => ({ boards: [] }),
          getReceipt: unexpected,
          manageBoard: unexpected,
          purgeBoards: unexpected,
        }}
        preferences={preferences}
        createCommandId={() => 'restore-' + ++sequence}
        onBack={noop}
      />,
    ),
  );
}

it('restores a folder batch from the recycle bin without purging unrelated works', async () => {
  const fixture = createControlFixture();
  let restored = false;
  let readCount = 0;
  const submitted: RestoreCommand[] = [];
  const folderLifecycle = {
    preview: unexpected,
    delete: unexpected,
    async restore(input: RestoreCommand) {
      submitted.push(input);
      if (submitted.length === 1) {
        throw requestError(409);
      }

      restored = true;
      return folder;
    },
    async list() {
      readCount++;
      return { batches: restored ? [] : [batch] };
    },
  };

  try {
    await renderRecycleBin(fixture, folderLifecycle);
    expect(fixture.host.textContent).not.toContain('回收站为空');
    expect(getButton(fixture.host, '清空单独回收的作品')).toBeDefined();
    await click(fixture.host, '清空单独回收的作品');
    expect(fixture.host.textContent).toContain('没有可单独清空的作品。');
    expect(fixture.host.textContent).not.toContain('回收站已经为空。');
    expect(getButton(fixture.host, /^恢复文件夹：走查记录/)).toBeDefined();
    await click(fixture.host, /^恢复文件夹：走查记录/);
    expect(fixture.host.textContent).toContain('请确认父文件夹已恢复');
    expect(readCount).toBe(2);
    await click(fixture.host, /^恢复文件夹：走查记录/);
    expect(submitted).toEqual([
      { batchId: 'batch-1', commandId: 'restore-1' },
      { batchId: 'batch-1', commandId: 'restore-1' },
    ]);
    expect(fixture.host.textContent).toContain('已恢复文件夹「走查记录」');
    expect(fixture.host.textContent).toContain('回收站为空');
  } finally {
    fixture.dispose();
  }
});

it('distinguishes same-name batches across cursor pages and keeps the other folders visible while refreshing', async () => {
  const fixture = createControlFixture();
  const otherProject = { folderId: 'project-2', projectId: 'project-2', name: '用户端' };
  const parent = { folderId: 'parent-1', name: '归档' };
  const firstBatch = {
    ...batch,
    originalProjectId: project.projectId,
    originalProjectName: project.name,
    originalPath: [project, parent, batch.folder],
  };
  const secondBatch = {
    ...batch,
    batchId: 'batch-2',
    originalProjectId: otherProject.projectId,
    originalProjectName: otherProject.name,
    originalPath: [otherProject, batch.folder],
  };
  const legacy = {
    ...batch,
    batchId: 'batch-legacy',
    originalProjectId: 'project-archived',
    originalPath: [],
  };
  const sameTime = { ...legacy, batchId: 'batch-legacy-2' };
  let resumeRefresh: () => void = noop;
  const refresh = new Promise<void>((resolve) => {
    resumeRefresh = resolve;
  });
  const requests: ReadBatchesRequest[] = [];
  const submitted: RestoreCommand[] = [];

  try {
    await renderRecycleBin(fixture, {
      preview: unexpected,
      delete: unexpected,
      previewPurge: async ({ batchId }) => ({
        batchId,
        counts,
        version: 'current',
        works: purgeWorks,
      }),
      async list(input) {
        requests.push(input);
        if (submitted.length) {
          await refresh;
          return { batches: [secondBatch, legacy, sameTime] };
        }

        if (input.cursor === 'after-first-batch') {
          return { batches: [secondBatch, legacy, sameTime] };
        }

        return { batches: [firstBatch], nextCursor: 'after-first-batch', nextOffset: 1 };
      },
      async restore(input) {
        submitted.push(input);
        return folder;
      },
    });

    expect(requests).toEqual([{ pageSize: 50 }, { pageSize: 50, cursor: 'after-first-batch' }]);
    const merchant = /^恢复文件夹：走查记录.*原项目：商户端.*原位置：商户端 \/ 归档.*删除于 /;
    const customer = /^恢复文件夹：走查记录.*原项目：用户端.*原位置：用户端.*删除于 /;
    expect(getButton(fixture.host, merchant)).toBeDefined();
    expect(getButton(fixture.host, customer)).toBeDefined();
    expect(fixture.host.textContent).toContain('名称不可用 / 未记录');
    expect(fixture.host.textContent).toContain('商户端 / 归档');
    expect(getButton(fixture.host, /^恢复文件夹：走查记录.*批次 batch-legacy$/)).toBeDefined();
    expect(getButton(fixture.host, /^恢复文件夹：走查记录.*批次 batch-legacy-2$/)).toBeDefined();
    expect(fixture.host.querySelector<HTMLTimeElement>('article time')?.dateTime).toBe(
      new Date(Number(batch.trashedAtMillis)).toISOString(),
    );

    expect(
      fixture.host.querySelector('.studio-recycle-folder-disambiguation')?.textContent,
    ).toContain('商户端 / 归档');
    await click(fixture.host, /^永久删除文件夹：走查记录.*原项目：商户端/);
    expect(fixture.host.querySelector('dialog')?.textContent).toContain(
      '原项目：商户端 · 原位置：商户端 / 归档',
    );
    await click(fixture.host, '取消');

    await click(fixture.host, merchant);
    expect(submitted).toEqual([{ batchId: firstBatch.batchId, commandId: 'restore-1' }]);
    expect(fixture.host.textContent).not.toContain('商户端 / 归档');
    expect(getButton(fixture.host, customer).disabled).toBe(true);
    expect(fixture.host.textContent).not.toContain('正在读取文件夹');
    expect(fixture.host.textContent).not.toContain('回收站为空');
    await act(async () => resumeRefresh());
    expect(getButton(fixture.host, customer).disabled).toBe(false);
  } finally {
    resumeRefresh();
    fixture.dispose();
  }
});

it('blocks permanent deletion until a fresh preview is read and confirmed', async () => {
  const fixture = createControlFixture();
  let previewCalls = 0;
  let purged = false;
  const submitted: PurgeCommand[] = [];

  try {
    await renderRecycleBin(fixture, {
      preview: unexpected,
      delete: unexpected,
      restore: unexpected,
      list: async () => ({ batches: purged ? [] : [batch] }),
      async previewPurge({ batchId }) {
        previewCalls++;
        if (previewCalls === 1) {
          throw new TypeError('Failed to fetch');
        }

        return {
          batchId,
          counts: { ...counts, boards: previewCalls === 2 ? 2 : 1 },
          version: 'version-' + previewCalls,
          works:
            previewCalls === 2
              ? purgeWorks
              : purgeWorks.filter(({ title }) => title !== '归档白板'),
        };
      },
      async purge(input) {
        submitted.push(input);
        if (input.expectedVersion === 'version-2') {
          throw requestError(409);
        }

        purged = true;
        return { batchId: input.batchId, counts: { ...counts, boards: 1 } };
      },
    });

    const { host } = fixture;
    await click(host, '永久删除文件夹：走查记录');
    expect(host.querySelector('dialog')?.textContent).toContain(
      '读取删除范围失败。无法连接作品服务，请检查连接后重试。',
    );
    expect(getButton(host, '永久删除').disabled).toBe(true);
    expect(submitted).toEqual([]);

    await click(host, '重新读取删除范围');
    expect(host.querySelector('dialog')?.textContent).toContain(
      '1 个子文件夹、2 幅白板和 1 个 HTML 页面',
    );
    expect(
      host.querySelector('dialog [aria-label="随文件夹永久删除的作品"]')?.textContent,
    ).toContain('归档白板');
    await click(host, '永久删除');
    expect(host.querySelector('dialog')?.textContent).toContain(
      '删除范围已变化，请重新读取并确认。',
    );
    expect(getButton(host, '永久删除').disabled).toBe(true);
    expect(submitted).toHaveLength(1);

    await click(host, '重新读取删除范围');
    expect(host.querySelector('dialog')?.textContent).toContain(
      '1 个子文件夹、1 幅白板和 1 个 HTML 页面',
    );
    expect(
      host.querySelector('dialog [aria-label="随文件夹永久删除的作品"]')?.textContent,
    ).not.toContain('归档白板');
    await click(host, '永久删除');
    expect(submitted).toEqual([
      { batchId: batch.batchId, commandId: 'restore-1', expectedVersion: 'version-2' },
      { batchId: batch.batchId, commandId: 'restore-2', expectedVersion: 'version-3' },
    ]);
    expect(host.querySelector('dialog')).toBeNull();
    expect(host.textContent).toContain('已永久删除文件夹「走查记录」');
    expect(host.querySelector('.studio-recycle-folder')).toBeNull();
    expect(document.activeElement).toBe(getButton(host, '返回 Luming Studio II'));
  } finally {
    fixture.dispose();
  }
});

it('explains dissolved-folder deletion and retries a lost reply with the same command', async () => {
  const fixture = createControlFixture();
  const dissolved = { ...batch, recursive: false };
  const submitted: PurgeCommand[] = [];

  try {
    await renderRecycleBin(fixture, {
      preview: unexpected,
      delete: unexpected,
      restore: unexpected,
      list: async () => ({ batches: submitted.length > 1 ? [] : [dissolved] }),
      previewPurge: async ({ batchId }) => ({
        batchId,
        counts: emptyContents,
        version: 'record',
        works: [],
      }),
      async purge(input) {
        submitted.push(input);
        if (submitted.length === 1) {
          throw new Error('连接中断');
        }

        return { batchId: input.batchId, counts: emptyContents };
      },
    });

    const { host } = fixture;
    const trigger = getButton(host, '永久删除文件夹：走查记录');
    await click(host, '永久删除文件夹：走查记录');
    expect(host.querySelector('dialog')?.textContent).toContain(
      '该文件夹已解散。仅删除恢复记录，已移出的作品会保留。',
    );
    await click(host, '取消');
    expect(document.activeElement).toBe(trigger);
    expect(submitted).toEqual([]);

    await click(host, '永久删除文件夹：走查记录');
    await click(host, '永久删除');
    expect(host.querySelector('dialog')?.textContent).toContain('永久删除结果待确认，请重试。');
    await click(host, '永久删除');
    expect(submitted).toEqual([
      { batchId: batch.batchId, commandId: 'restore-1', expectedVersion: 'record' },
      { batchId: batch.batchId, commandId: 'restore-1', expectedVersion: 'record' },
    ]);
    expect(host.textContent).toContain('已永久删除文件夹「走查记录」');
  } finally {
    fixture.dispose();
  }
});

it('stops offering another preview after the deletion batch was restored', async () => {
  const fixture = createControlFixture();
  let restored = false;
  let previews = 0;
  const submitted: PurgeCommand[] = [];

  try {
    await renderRecycleBin(fixture, {
      preview: unexpected,
      delete: unexpected,
      restore: unexpected,
      list: async () => ({ batches: restored ? [] : [batch] }),
      async previewPurge({ batchId }) {
        previews++;
        if (restored) {
          throw requestError(409);
        }

        return { batchId, counts, version: 'before-restore', works: purgeWorks };
      },
      async purge(input) {
        submitted.push(input);
        restored = true;
        throw requestError(409);
      },
    });

    const { host } = fixture;
    await click(host, '永久删除文件夹：走查记录');
    await click(host, '永久删除');
    await click(host, '重新读取删除范围');
    expect(host.querySelector('dialog [role="alert"]')?.textContent).toBe('该文件夹已恢复。');
    expect(getButton(host, '永久删除').disabled).toBe(true);
    expect(document.activeElement).toBe(getButton(host, '取消'));
    expect(host.querySelector('dialog')?.textContent).not.toContain('重新读取删除范围');
    expect(previews).toBe(2);
    expect(submitted).toHaveLength(1);
    await click(host, '取消');
    expect(host.querySelector('.studio-recycle-folder')).toBeNull();
    expect(document.activeElement).toBe(getButton(host, '返回 Luming Studio II'));
  } finally {
    fixture.dispose();
  }
});
