import { catalogWorkSummary } from '../../src/data/catalog/index.js';
import { act } from 'react';
import { expect, it } from 'vitest';
import { StudioApp } from '../../src/app/index.js';
import type {
  BoardCatalogService,
  CatalogListRequest,
  CatalogPurpose,
  CatalogTagFilter,
  CatalogWork,
} from '../../src/data/catalog/index.js';
import { createDocumentService } from '../../src/data/documents/index.js';
import { createWorkbookService } from '../../src/data/workbooks/index.js';
import { createControlFixture } from '../support/render-control.js';

const origin = { folderId: '11111111-origin', projectId: '11111111-origin', name: '结算' };
const peer = { folderId: '22222222-origin', projectId: '22222222-origin', name: '结算' };
const folder = { folderId: 'folder-one', projectId: origin.projectId, name: '走查记录' };
const child = { folderId: 'folder-two', projectId: origin.projectId, name: '第二轮' };
const design = { purposeId: 'prototype', name: '设计原型', retired: false, version: 1n };
const review = { ...design, purposeId: 'review', name: '待评审' };
const peerDesign = { ...design, purposeId: 'peer-prototype' };
const request = { pinned: false, entryVersion: 1n, canManage: true };
const sketch: CatalogWork = {
  kind: 'board',
  board: {
    ...request,
    boardId: 'sketch',
    title: '结算草图',
    folderId: folder.folderId,
    projectId: origin.projectId,
    projectName: origin.name,
    purposes: [design],
  },
};
const html: CatalogWork = {
  kind: 'htmlPage',
  page: {
    ...request,
    pageId: 'page',
    title: '结算交互页面',
    folderId: origin.folderId,
    projectId: origin.projectId,
    projectName: origin.name,
    purposes: [design, review],
  },
};
const other: CatalogWork = {
  kind: 'board',
  board: {
    ...request,
    boardId: 'peer-board',
    title: '结算运营白板',
    folderId: peer.folderId,
    projectId: peer.projectId,
    projectName: peer.name,
    purposes: [peerDesign],
  },
};
const untagged: CatalogWork = {
  kind: 'board',
  board: {
    ...request,
    boardId: 'untagged',
    title: '结算走查白板',
    folderId: origin.folderId,
    projectId: origin.projectId,
    projectName: origin.name,
  },
};
const followUp: CatalogWork = {
  kind: 'board',
  board: {
    ...request,
    boardId: 'second',
    title: '复查记录',
    folderId: child.folderId,
    projectId: origin.projectId,
    projectName: origin.name,
    purposes: [design],
  },
};

const noop = () => undefined;
const unexpected = async () => {
  throw new Error('不应写入数据');
};

function matchesTags(tags: readonly CatalogPurpose[] | undefined, filter?: CatalogTagFilter) {
  if (!filter) {
    return true;
  }
  if ('untaggedOnly' in filter) {
    return !tags?.length;
  }

  const matchesTag = (id: string) => tags?.some((tag) => tag.purposeId === id);
  return filter.match === 'all' ? filter.ids.every(matchesTag) : filter.ids.some(matchesTag);
}

function library(
  reads: CatalogListRequest[],
  catalog: {
    retired: boolean;
    cursor: string;
    childName?: string;
    pagedChildren?: boolean;
    childUnavailable?: boolean;
    folderReads: (string | undefined)[];
    notify?: (cursor: string) => void;
  },
): BoardCatalogService {
  return {
    listBoards: unexpected,
    async listWorks(input) {
      reads.push(input);
      const items = [sketch, html, untagged, other, followUp].filter((work) => {
        const entry = catalogWorkSummary(work);
        const projectMatches = !input.projectId || input.projectId === entry.projectId;
        const kindMatches = !input.workKind || input.workKind === work.kind;
        const tags = catalog.retired
          ? entry.purposes?.filter((tag) => tag.purposeId !== design.purposeId)
          : entry.purposes;
        const tagMatches = matchesTags(tags, input.tagFilter);
        const titleMatches = entry.title.includes(input.query);
        const inFolder =
          !input.folderId ||
          input.folderId === entry.folderId ||
          (input.includeDescendants &&
            input.folderId === folder.folderId &&
            entry.folderId === child.folderId);

        return (
          projectMatches &&
          inFolder &&
          kindMatches &&
          tagMatches &&
          titleMatches &&
          (!input.pinnedOnly || entry.pinned) &&
          (!input.unassignedOnly || !entry.projectId)
        );
      });

      return { items, catalogCursor: catalog.cursor };
    },
    watchChanges(_cursor, notify) {
      catalog.notify = notify;
    },
    createBoard: unexpected,
    getReceipt: unexpected,
    folders: {
      async listFolder({ folderId, offset = 0, pageSize }) {
        catalog.folderReads.push(folderId);
        const currentChild = { ...child, name: catalog.childName ?? child.name };
        switch (folderId) {
          case origin.folderId:
            return { path: [origin], items: [{ kind: 'folder', folder }, html, untagged] };
          case folder.folderId: {
            if (catalog.pagedChildren) {
              const siblings = Array.from({ length: 50 }, (_, index) => ({
                kind: 'folder' as const,
                folder: { ...child, folderId: 'sibling-' + index, name: '目录 ' + index },
              }));
              const childItem = { kind: 'folder' as const, folder: currentChild };
              const children = catalog.childName
                ? [...siblings, childItem]
                : [childItem, ...siblings];
              const items = [...children, sketch].slice(offset, offset + pageSize);
              return {
                path: [origin, folder],
                items,
                nextOffset:
                  offset + items.length < children.length + 1 ? offset + items.length : undefined,
              };
            }
            return {
              path: [origin, folder],
              items: [{ kind: 'folder', folder: currentChild }, sketch],
            };
          }
          case child.folderId:
            if (catalog.childUnavailable) {
              throw Object.assign(new Error('目录不可读取'), { status: 403 });
            }

            return { path: [origin, folder, currentChild], items: [followUp] };
          case peer.folderId:
            return { path: [peer], items: [other] };
          case undefined:
            return {
              path: [],
              items: [origin, peer].map((entry) => ({ kind: 'folder', folder: entry })),
            };
          default:
            throw new Error('未知文件夹 ' + folderId);
        }
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
    projects: {
      async resolve(projectId) {
        const project = projectId === origin.projectId ? origin : peer;
        return {
          project: { ...project, archived: false },
          purposes:
            project === origin ? [{ ...design, retired: catalog.retired }, review] : [peerDesign],
        };
      },
      list: unexpected,
      managePurpose: unexpected,
    },
  };
}

function buttons(host: HTMLElement, label: string) {
  return [...host.querySelectorAll('button')].filter(
    (button) => (button.getAttribute('aria-label') ?? button.textContent.trim()) === label,
  );
}

function button(host: HTMLElement, label: string) {
  const match = buttons(host, label).at(0);
  if (!match) {
    throw new Error('缺少按钮：' + label);
  }

  return match;
}

async function click(host: HTMLElement, label: string) {
  await act(async () => button(host, label).click());
}

function workCard(host: HTMLElement, label: string) {
  const card = button(host, label).closest<HTMLElement>('article');
  if (!card) {
    throw new Error('缺少作品卡片：' + label);
  }

  return card;
}

async function search(host: HTMLElement, query: string, confirmed = false) {
  await click(host, '搜索作品');
  const input = host.querySelector<HTMLInputElement>('input[aria-label="搜索作品名称"]');
  if (!input) {
    throw new Error('缺少搜索框');
  }

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (confirmed) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 210);
    });
  });
}

async function verifyFolderScopes(
  host: HTMLElement,
  reads: CatalogListRequest[],
  catalog: Parameters<typeof library>[1],
) {
  expect(button(host, '全部作品').getAttribute('aria-current')).toBe('page');
  expect(host.querySelectorAll('article')).toHaveLength(5);
  const beforeProject = reads.length;
  await click(host, '打开项目：结算 · 11111111');
  expect(reads).toHaveLength(beforeProject);
  expect(
    button(host, '打开项目：结算 · 11111111').querySelector('span:not([aria-hidden])')?.textContent,
  ).toBe('结算 · 11111111');
  expect(button(host, '筛选范围').textContent).toBe('整个项目');
  expect(button(host, '打开文件夹：走查记录').textContent).toBe('走查记录');
  expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(0);
  expect(buttons(host, '打开白板：结算草图')).toHaveLength(0);
  expect(catalog.folderReads).not.toContain(child.folderId);

  catalog.pagedChildren = true;
  await search(host, '结算草图');
  expect(reads.at(-1)).toMatchObject({ query: '结算草图', projectId: origin.projectId });
  expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
  await click(host, '展开文件夹：走查记录');
  expect(buttons(host, '打开文件夹：第二轮')).toHaveLength(1);
  await search(host, '复查记录', true);
  const childReads = () => catalog.folderReads.filter((id) => id === child.folderId).length;
  expect(childReads()).toBe(1);
  expect(button(host, '打开白板：复查记录').getAttribute('aria-description')).toBe(
    '走查记录 / 第二轮',
  );
  await act(async () => {
    catalog.childName = '终审';
    catalog.cursor = 'path:1';
    catalog.notify?.(catalog.cursor);
  });
  expect(buttons(host, '打开文件夹：终审')).toHaveLength(0);
  expect(childReads()).toBe(2);
  expect(button(host, '打开白板：复查记录').getAttribute('aria-description')).toBe(
    '走查记录 / 终审',
  );
  await act(async () => {
    catalog.childUnavailable = true;
    catalog.cursor = 'path:2';
    catalog.notify?.(catalog.cursor);
  });
  expect(button(host, '打开白板：复查记录').getAttribute('aria-description')).toBe(
    '目录暂不可读取',
  );
  await act(async () => {
    catalog.childName = undefined;
    catalog.pagedChildren = false;
    catalog.childUnavailable = false;
    catalog.cursor = 'path:3';
    catalog.notify?.(catalog.cursor);
  });
  expect(button(host, '打开白板：复查记录').getAttribute('aria-description')).toBe(
    '走查记录 / 第二轮',
  );
  await click(host, '折叠文件夹：走查记录');
  await click(host, '清除关键词');
  expect(buttons(host, '打开白板：结算草图')).toHaveLength(0);

  const beforeFolder = reads.length;
  await click(host, '打开文件夹：走查记录');
  expect(reads).toHaveLength(beforeFolder);
  expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
  expect(button(host, '筛选范围').textContent).toBe('当前文件夹');
  await click(host, '按标签筛选：设计原型');
  expect(button(host, '打开文件夹：走查记录').getAttribute('aria-current')).toBe('page');
  expect(reads.at(-1)?.tagFilter).toEqual({ ids: [design.purposeId], match: 'all' });
  expect(reads.at(-1)?.folderId).toBe(folder.folderId);
  expect(reads.at(-1)?.includeDescendants).toBeFalsy();
  expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(0);
  expect(buttons(host, '打开白板：复查记录')).toHaveLength(0);
  await click(host, '筛选范围');
  await click(host, '当前文件夹及子目录');
  expect(reads.at(-1)).toMatchObject({ folderId: folder.folderId, includeDescendants: true });
  expect(buttons(host, '打开白板：复查记录')).toHaveLength(1);
  expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(0);
  await click(host, '筛选范围');
  await click(host, '整个项目');
  expect(reads.at(-1)?.folderId).toBeUndefined();
  expect(reads.at(-1)?.includeDescendants).toBeUndefined();
  expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(1);
  expect(host.querySelector('[aria-label="筛选条件"]')?.textContent).toContain('范围：结算');
  expect(host.querySelector('[aria-label="筛选条件"]')?.textContent).toContain('含子目录');
  expect(host.querySelector('[aria-label="文件夹路径"]')?.textContent).toContain('走查记录');
  expect(button(host, '打开 HTML 页面：结算交互页面').getAttribute('aria-description')).toBe(
    '项目根目录',
  );
  expect(button(host, '打开白板：结算草图').getAttribute('aria-description')).toBe('走查记录');
  await search(host, '结算');
  await click(host, '筛选作品');
  await click(host, '仅白板');
  await click(host, '打开文件夹：第二轮');
  expect(reads.at(-1)).toMatchObject({
    folderId: child.folderId,
    projectId: origin.projectId,
    query: '结算',
    tagFilter: { ids: [design.purposeId], match: 'all' },
    workKind: 'board',
  });
  expect(button(host, '筛选范围').textContent).toBe('当前文件夹');
  expect(host.textContent).toContain('没有找到匹配的作品');
  await click(host, '打开文件夹：走查记录');
  expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
  expect(reads.at(-1)?.folderId).toBe(folder.folderId);
  const beforeClear = reads.length;
  await click(host, '清除全部条件');
  expect(reads).toHaveLength(beforeClear + 1);
  expect(reads.at(-1)).toMatchObject({
    projectId: origin.projectId,
    folderId: folder.folderId,
    query: '',
    tagFilter: undefined,
    workKind: undefined,
  });
  expect(document.activeElement).toBe(button(host, '筛选作品'));
  expect(host.querySelector('[aria-label="筛选条件"]')).toBeNull();
  expect(button(host, '打开文件夹：走查记录').getAttribute('aria-current')).toBe('page');
  expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(0);
}

it('combines tags, titles and formats while keeping the selected directory and project scope', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const reads: CatalogListRequest[] = [];
  const listeners = new Set<() => void>();
  const catalog: Parameters<typeof library>[1] = {
    cursor: 'test:0',
    retired: false,
    folderReads: [],
  };
  const pinnedPreferences: boolean[] = [];
  let currentProjectId: string | undefined;

  try {
    await act(async () =>
      fixture.render(
        <StudioApp
          catalog={library(reads, catalog)}
          service={{
            getScene: unexpected,
            getPayloads: unexpected,
            moveObjects: unexpected,
            getReceipt: unexpected,
          }}
          htmlPages={{
            create: unexpected,
            get: unexpected,
            manage: unexpected,
            save: unexpected,
            listRevisions: unexpected,
          }}
          workbooks={createWorkbookService(unexpected)}
          documents={createDocumentService(unexpected)}
          createCommandId={() => 'fixture-command'}
          navigation={{
            readCurrentProjectId: () => currentProjectId,
            read: () => ({ kind: 'workbench' }),
            write: noop,
            subscribe(listener) {
              listeners.add(listener);
              return () => listeners.delete(listener);
            },
          }}
          preferences={{
            layout: 'list',
            resolvedTheme: 'light',
            rememberLayout: noop,
            rememberPinnedOnly: (pinnedOnly) => pinnedPreferences.push(pinnedOnly),
            rememberTheme: noop,
          }}
        />,
      ),
    );
    await verifyFolderScopes(host, reads, catalog);
    await click(host, '按标签筛选：设计原型');
    await click(host, '筛选范围');
    await click(host, '整个项目');
    await click(host, '折叠文件夹：走查记录');
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
    await click(host, '展开文件夹：走查记录');

    await search(host, '结算');
    await click(host, '筛选作品');
    await click(host, '待评审');
    expect(button(host, '全部匹配').getAttribute('aria-checked')).toBe('true');
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(0);
    await click(host, '任一匹配');
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
    expect(reads.at(-1)).toMatchObject({
      query: '结算',
      projectId: origin.projectId,
      tagFilter: { ids: [design.purposeId, review.purposeId], match: 'any' },
    });
    await click(host, '筛选作品');
    await click(workCard(host, '打开白板：结算草图'), '按标签筛选：设计原型');
    expect(reads.at(-1)?.tagFilter).toEqual({ ids: [review.purposeId], match: 'all' });
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(0);
    await click(workCard(host, '打开 HTML 页面：结算交互页面'), '按标签筛选：设计原型');
    expect(reads.at(-1)?.tagFilter).toEqual({
      ids: [review.purposeId, design.purposeId],
      match: 'all',
    });
    await click(host, '筛选作品');
    await click(host, '仅白板');
    expect(reads.at(-1)?.workKind).toBe('board');
    expect(host.textContent).toContain('没有找到匹配的作品');
    await click(host, '移除标签：待评审');
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(1);
    expect(reads.at(-1)?.tagFilter).toEqual({ ids: [design.purposeId], match: 'all' });

    await click(host, '筛选作品');
    await click(host, '无标签');
    expect(buttons(host, '打开白板：结算草图')).toHaveLength(0);
    expect(buttons(host, '打开白板：结算走查白板')).toHaveLength(1);
    expect(reads.at(-1)?.tagFilter).toEqual({ untaggedOnly: true });
    expect(buttons(host, '移除标签：设计原型')).toHaveLength(0);
    await click(host, '筛选作品');
    await click(host, '筛选范围');
    await click(host, '全部作品');
    expect(reads.at(-1)).toMatchObject({
      query: '结算',
      projectId: undefined,
      tagFilter: undefined,
      workKind: 'board',
    });
    expect(reads.at(-1)?.pinnedOnly).toBeUndefined();
    expect(buttons(host, '移除无标签条件')).toHaveLength(0);
    expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(1);

    const beforePinned = reads.length;
    await click(host, '查看已固定');
    expect(reads).toHaveLength(beforePinned + 1);
    expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(0);
    expect(reads.at(-1)?.pinnedOnly).toBe(true);
    expect(reads.at(-1)?.projectId).toBeUndefined();
    expect(reads.at(-1)?.query).toBe('');
    expect(reads.at(-1)?.workKind).toBeUndefined();
    await search(host, '结算');
    expect(host.textContent).toContain('范围：已固定');
    await click(host, '筛选作品');
    await click(host, '仅白板');
    const beforeUnassigned = reads.length;
    await click(host, '查看未归入项目');
    expect(reads).toHaveLength(beforeUnassigned + 1);
    expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(0);
    expect(reads.at(-1)).toMatchObject({ query: '结算', workKind: 'board', unassignedOnly: true });
    expect(reads.at(-1)?.pinnedOnly).toBeUndefined();
    expect(pinnedPreferences.slice(-2)).toEqual([true, false]);
    await click(host, '搜索全部作品');
    expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(1);

    await click(host, '移除作品形式');
    expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(1);
    await click(host, '筛选作品');
    const workbookFilter = button(host, '仅表格工作簿');
    expect(workbookFilter.getAttribute('data-work-kind')).toBe('workbook');
    expect(workbookFilter.querySelector('svg.studio-work-type-icon')).not.toBeNull();
    await click(host, '仅表格工作簿');
    expect(reads.at(-1)?.workKind).toBe('workbook');
    const workKindCondition = button(host, '移除作品形式');
    expect(workKindCondition.textContent).toBe('表格工作簿');
    expect(workKindCondition.getAttribute('data-work-kind')).toBe('workbook');
    await click(host, '筛选作品');
    expect(button(host, '仅表格工作簿').getAttribute('aria-checked')).toBe('true');
    await click(host, '仅文档');
    expect(reads.at(-1)?.workKind).toBe('document');
    expect(button(host, '移除作品形式').textContent).toBe('文档');
    expect(button(host, '移除作品形式').getAttribute('data-work-kind')).toBe('document');
    await click(host, '移除作品形式');
    await click(workCard(host, '打开白板：结算运营白板'), '按标签筛选：设计原型');
    expect(reads.at(-1)).toMatchObject({
      projectId: peer.projectId,
      tagFilter: { ids: [peerDesign.purposeId], match: 'all' },
    });
    await click(host, '清除关键词');
    expect(reads.at(-1)?.query).toBe('');

    await act(async () => {
      currentProjectId = origin.projectId;
      listeners.forEach((listener) => listener());
    });
    const currentProject = button(host, '打开项目：结算 · 11111111');
    expect(currentProject.querySelector('span:not([aria-hidden])')?.textContent).toBe(
      '结算 · 11111111',
    );
    expect(currentProject.title).toContain('当前项目');
    expect(currentProject.getAttribute('aria-current')).toBe('page');
    expect(button(host, '筛选范围').textContent).toBe('整个项目');
    expect(reads.at(-1)).toMatchObject({
      projectId: origin.projectId,
      tagFilter: undefined,
      workKind: undefined,
    });
    expect(buttons(host, '打开白板：结算运营白板')).toHaveLength(0);
    expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(1);

    await click(workCard(host, '打开 HTML 页面：结算交互页面'), '按标签筛选：设计原型');
    const chosenTag = { ids: [design.purposeId], match: 'all' };
    expect(reads.at(-1)?.tagFilter).toEqual(chosenTag);
    await act(async () => {
      catalog.retired = true;
      catalog.cursor = 'test:1';
      catalog.notify?.(catalog.cursor);
    });
    expect(reads.at(-1)?.tagFilter).toEqual(chosenTag);
    expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(0);
    expect(buttons(host, '打开白板：结算走查白板')).toHaveLength(0);
    await click(host, '移除标签：设计原型（已停用）');
    expect(reads.at(-1)?.tagFilter).toBeUndefined();
    expect(buttons(host, '打开 HTML 页面：结算交互页面')).toHaveLength(1);
    await search(host, '结算');
    await click(host, '筛选作品');
    await click(host, '待评审');
    await click(host, '仅 HTML 页面');
    await click(host, '所有空间');
    expect(button(host, '全部作品').getAttribute('aria-current')).toBe('page');
    expect(host.querySelector('[aria-label="筛选条件"]')).toBeNull();
    expect(reads.at(-1)).toMatchObject({
      query: '',
      projectId: undefined,
      workKind: undefined,
      tagFilter: undefined,
    });
    expect(host.querySelectorAll('article')).toHaveLength(5);
  } finally {
    fixture.dispose();
  }
});
