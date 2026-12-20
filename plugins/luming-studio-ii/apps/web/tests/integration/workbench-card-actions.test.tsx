import { act } from 'react';
import { describe, expect, it } from 'vitest';
import type {
  BoardCatalogService,
  CatalogBoardSummary,
  CatalogManagementService,
} from '../../src/data/catalog/index.js';
import {
  WorkbenchSurface,
  type WorkbenchSurfaceProps,
} from '../../src/surfaces/workbench/index.js';
import { createControlFixture } from '../support/render-control.js';

type ManagementCommand = Parameters<CatalogManagementService['manageBoard']>[0];

const managedBoard: CatalogBoardSummary = {
  boardId: 'release-board',
  title: '交付白板',
  pinned: false,
  entryVersion: 4n,
  canManage: true,
};

const viewOnly: CatalogBoardSummary = {
  ...managedBoard,
  boardId: 'viewer-board',
  title: '只读白板',
  canManage: false,
};

function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
}

function closeModal(this: HTMLDialogElement) {
  this.removeAttribute('open');
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: closeModal, configurable: true },
  });
}

function findButton(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent.trim()) === label,
  );

  if (!button) {
    throw new Error('缺少按钮 ' + label);
  }

  return button;
}

function click(host: HTMLElement, label: string) {
  return act(async () => {
    findButton(host, label).click();
  });
}

async function chooseAction(host: HTMLElement, title: string, action: string) {
  await click(host, '管理作品：' + title);
  await click(host, action);
}

function enterTitle(host: HTMLElement, text: string) {
  const input = host.querySelector<HTMLInputElement>('dialog[open] input');
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (!input || !descriptor?.set) {
    throw new Error('缺少重命名输入框');
  }

  return act(async () => {
    descriptor.set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function applyChange(board: CatalogBoardSummary, { operation }: ManagementCommand) {
  const updated = { ...board, entryVersion: board.entryVersion + 1n };
  switch (operation.kind) {
    case 'rename':
      return { ...updated, title: operation.title };
    case 'pin':
      return { ...updated, pinned: operation.pinned };
    case 'trash':
    case 'restore':
      return updated;
  }
}

function workbench(loseFirstReply = false) {
  const fixture = createControlFixture();
  const commands: ManagementCommand[] = [];
  const receipts: string[] = [];
  const navigation: string[] = [];
  let board = managedBoard;
  let trashed = false;
  let rejectList = false;
  let commandNumber = 0;

  const catalog: BoardCatalogService = {
    async listWorks() {
      return { items: [{ kind: 'board', board }] };
    },
    async listBoards() {
      if (rejectList) {
        rejectList = false;
        throw new Error('目录暂时无法读取');
      }

      const preview = { ...board, previewRevision: 2n };
      return { boards: trashed ? [viewOnly] : [preview, viewOnly] };
    },
    createBoard: async ({ commandId }) => ({ kind: 'rejected', commandId, reason: 'unknown' }),
    getReceipt: async () => undefined,
  };

  const management: CatalogManagementService = {
    listTrashedBoards: async () => ({ boards: [] }),
    async manageBoard(command) {
      commands.push(command);
      if (loseFirstReply && commands.length === 1) {
        throw new Error('连接中断');
      }

      board = applyChange(board, command);
      trashed = command.operation.kind === 'trash';

      return { kind: 'changed', commandId: command.commandId, board };
    },
    purgeBoards: async ({ commandId }) => ({ kind: 'purged', commandId, items: [] }),
    async getReceipt(commandId) {
      receipts.push(commandId);

      return undefined;
    },
  };

  function mount(
    layout: 'grid' | 'list' = 'grid',
    creators: Pick<
      WorkbenchSurfaceProps,
      'createWorkbook' | 'onOpenWorkbook' | 'documents' | 'createDocument' | 'onOpenDocument'
    > = {},
  ) {
    return act(async () => {
      fixture.render(
        <WorkbenchSurface
          {...creators}
          catalog={catalog}
          creation={{
            state: { kind: 'idle' },
            createBusy: false,
            blocked: false,
            create: () => undefined,
            duplicate: () => undefined,
            retry: () => undefined,
            query: () => undefined,
          }}
          createCommandId={() => 'manage-' + ++commandNumber}
          onOpenBoard={() => undefined}
          onOpenTrash={() => navigation.push('trash')}
          management={management}
          renderThumbnail={() => <img alt="" src="/thumbnail.svg" />}
          preferences={{
            layout,
            resolvedTheme: 'light',
            onLayoutChange: () => undefined,
            onThemeChange: () => undefined,
          }}
        />,
      );
    });
  }

  return {
    ...fixture,
    mount,
    commands,
    receipts,
    navigation,
    interruptRead() {
      rejectList = true;
    },
  };
}

describe('Workbench management through the public Surface', () => {
  it('keeps named work retries separate by kind and document template', async () => {
    const fixture = workbench();
    const { host, navigation } = fixture;
    const attempts: string[] = [];
    try {
      await fixture.mount('grid', {
        documents: {
          manage: async () => {
            throw new Error('Unexpected document mutation');
          },
        },
        createDocument: async (id, folderId, title, template) => {
          expect(folderId).toBeUndefined();
          attempts.push([id, title, template].join('/'));
          if (template === 'blank') {
            throw new Error('创建回执丢失');
          }

          return 'document-id';
        },
        onOpenDocument: (id) => navigation.push('document/' + id),
        createWorkbook: async (id, folderId, title) => {
          expect(folderId).toBeUndefined();
          attempts.push([id, title, 'workbook'].join('/'));
          return 'workbook-id';
        },
        onOpenWorkbook: (id) => navigation.push('workbook/' + id),
      });
      await click(host, '新建文档');
      await enterTitle(host, '计划');
      await click(host, '创建');
      expect(host.querySelector('dialog [role="alert"]')?.textContent).toContain('创建回执丢失');
      await click(host, '创建');
      expect(navigation).toEqual([]);
      const template = host.querySelector<HTMLSelectElement>('dialog select')!;
      act(() => {
        template.value = 'plan';
        template.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await click(host, '创建');
      await click(host, '新建表格工作簿');
      expect(host.querySelector('dialog select')).toBeNull();
      expect(host.querySelector<HTMLInputElement>('dialog input')?.value).toBe('');
      await enterTitle(host, '计划');
      await click(host, '创建');
      expect(attempts).toEqual([
        'manage-1/计划/blank',
        'manage-1/计划/blank',
        'manage-2/计划/plan',
        'manage-3/计划/workbook',
      ]);
      expect(navigation).toEqual(['document/document-id', 'workbook/workbook-id']);
    } finally {
      fixture.dispose();
    }
  });

  it('keeps the filter trigger focused on keyboard open and enters the menu with Tab', async () => {
    const fixture = workbench();
    try {
      await fixture.mount('grid', { createWorkbook: async () => 'workbook' });
      const { host } = fixture;
      const filter = findButton(host, '筛选作品');
      await act(async () => filter.focus());

      async function press(target: HTMLElement, key: string) {
        await act(async () => {
          target.dispatchEvent(
            new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
          );
        });
      }

      await press(filter, 'ArrowDown');
      const all = findButton(host, '全部形式');
      const last = findButton(host, '仅表格工作簿');
      expect(document.activeElement).toBe(filter);
      await press(filter, 'End');
      expect(document.activeElement).toBe(filter);
      await press(filter, 'Tab');
      expect(document.activeElement).toBe(all);
      await press(all, 'End');
      expect(document.activeElement).toBe(last);
      await press(last, 'Escape');
      expect(host.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(filter);

      await press(filter, 'ArrowDown');
      await press(filter, 'Escape');
      expect(host.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(filter);
    } finally {
      fixture.dispose();
    }
  });

  it('closes a work menu and restores focus without scrolling the hidden trigger into view', async () => {
    const fixture = workbench();
    try {
      await fixture.mount('list');
      const { host } = fixture;
      const trigger = findButton(host, '管理作品：交付白板');
      const viewport = trigger.closest('.studio-workbench-scroll-viewport');
      if (!viewport) {
        throw new Error('缺少作品滚动区');
      }

      let triggerTop = 200;
      let focusOptions: FocusOptions | undefined;
      const originalFocus = trigger.focus.bind(trigger);
      Object.defineProperty(trigger, 'getBoundingClientRect', {
        value: () => new DOMRect(400, triggerTop, 36, 36),
      });
      Object.defineProperty(viewport, 'getBoundingClientRect', {
        value: () => new DOMRect(0, 0, 500, 400),
      });
      Object.defineProperty(trigger, 'focus', {
        value: (options?: FocusOptions) => {
          focusOptions = options;
          originalFocus(options);
        },
      });
      await click(host, '管理作品：交付白板');
      expect(host.querySelector('[role="menu"]')?.contains(document.activeElement)).toBe(true);

      await act(async () => {
        triggerTop = -100;
        viewport.dispatchEvent(new Event('scroll'));
      });
      expect(host.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(focusOptions).toEqual({ preventScroll: true });
    } finally {
      fixture.dispose();
    }
  });

  it('keeps navigation outside the filter menu and opens the recycle bin from the sidebar', async () => {
    const fixture = workbench();
    try {
      const { host } = fixture;
      await fixture.mount('grid', { createWorkbook: async () => 'workbook' });
      await click(host, '筛选作品');
      const first = findButton(host, '全部形式');
      expect(document.activeElement).toBe(first);
      const menu = host.querySelector('[role="menu"]');
      expect(menu?.textContent).not.toContain('回收站');
      expect(menu?.textContent).not.toContain('已固定');
      await act(async () => {
        first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      });
      expect(document.activeElement).toBe(findButton(host, '仅表格工作簿'));
      await click(host, '筛选作品');
      expect(findButton(host, '打开回收站').dataset.tone).toBeUndefined();
      await click(host, '打开回收站');
      expect(fixture.navigation).toEqual(['trash']);
    } finally {
      fixture.dispose();
    }
  });

  it('uses the rename dialog, pin and trash actions only for manageable boards', async () => {
    const fixture = workbench();
    try {
      const { host } = fixture;
      await fixture.mount('list');
      expect(host.querySelector('button[aria-label="管理作品：只读白板"]')).toBeNull();
      await chooseAction(host, managedBoard.title, '重命名');
      expect(host.querySelector('dialog[open] h2')?.textContent).toBe('重命名作品');
      await click(host, '取消');
      expect(document.activeElement).toBe(findButton(host, '管理作品：交付白板'));

      await chooseAction(host, managedBoard.title, '重命名');
      await click(host, '关闭弹窗');
      expect(host.querySelector('dialog[open]')).toBeNull();
      expect(document.activeElement).toBe(findButton(host, '管理作品：交付白板'));

      await chooseAction(host, managedBoard.title, '重命名');
      await enterTitle(host, ' 交付计划 ');
      const name = host.querySelector('dialog[open] input');
      expect(name).not.toBeNull();
      expect(host.querySelector('dialog[open] form')).toBeNull();
      await act(async () => {
        name?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            isComposing: true,
          }),
        );
      });
      expect(fixture.commands).toHaveLength(0);
      await act(async () => {
        name?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      expect(fixture.commands[0]).toMatchObject({
        boardId: managedBoard.boardId,
        expectedEntryVersion: 4n,
        operation: { kind: 'rename', title: '交付计划' },
      });
      expect(host.querySelector('dialog[open]')).toBeNull();
      expect(document.activeElement).toBe(findButton(host, '管理作品：交付计划'));
      await chooseAction(host, '交付计划', '固定');
      await chooseAction(host, '交付计划', '取消固定');
      await click(host, '管理作品：交付计划');
      expect(findButton(host, '移入回收站').dataset.tone).toBe('danger');
      await click(host, '移入回收站');
      expect(fixture.commands.slice(1).map(({ operation }) => operation)).toEqual([
        { kind: 'pin', pinned: true },
        { kind: 'pin', pinned: false },
        { kind: 'trash' },
      ]);
      expect(fixture.commands.map(({ expectedEntryVersion }) => expectedEntryVersion)).toEqual([
        4n,
        5n,
        6n,
        7n,
      ]);
      expect(host.querySelector('button[aria-label="打开白板：交付计划"]')).toBeNull();
      expect(host.textContent).toContain('已移入回收站，可以随时恢复。');
    } finally {
      fixture.dispose();
    }
  });

  it('looks up the original command before offering an explicit retry', async () => {
    const fixture = workbench(true);
    try {
      const { host } = fixture;
      await fixture.mount();
      await chooseAction(host, managedBoard.title, '固定');
      expect(fixture.receipts).toEqual(['manage-1']);
      expect(fixture.commands).toHaveLength(1);
      expect(host.textContent).toContain('操作结果未知');
      expect(findButton(host, '新建白板').disabled).toBe(true);
      await click(host, '重试原操作');

      expect(fixture.commands).toHaveLength(2);
      expect(fixture.commands[1]).toEqual(fixture.commands[0]);
      expect(host.querySelector('[aria-label="已固定"]')).not.toBeNull();
    } finally {
      fixture.dispose();
    }
  });

  it('keeps a rendered thumbnail through a failed catalog refresh and retry', async () => {
    const fixture = workbench();
    const { host } = fixture;
    const thumbnail = () => host.querySelector('.studio-workbench-preview img');

    try {
      await fixture.mount();
      const before = thumbnail();
      expect(before).not.toBeNull();

      fixture.interruptRead();
      await chooseAction(host, managedBoard.title, '固定');
      expect(host.textContent).toContain('目录暂时无法读取');
      expect(thumbnail()).toBe(before);

      await click(host, '重试');
      expect(host.textContent).not.toContain('目录暂时无法读取');
      expect(thumbnail()).toBe(before);
    } finally {
      fixture.dispose();
    }
  });
});
