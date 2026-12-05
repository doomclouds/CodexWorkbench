import { act } from 'react';
import { expect, it } from 'vitest';
import type {
  BoardCatalogService,
  CatalogPurposeInput,
  CatalogBoardSummary,
} from '../../src/data/catalog/index.js';
import { WorkbenchSurface } from '../../src/surfaces/workbench/index.js';
import { createControlFixture } from '../support/render-control.js';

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

const project = { projectId: 'project-one', name: '设计', archived: false };
const review = { purposeId: 'review', name: '待评审', retired: false, version: 1n };

async function unexpected(): Promise<never> {
  throw new Error('不应访问此服务');
}

function noop() {}

function button(host: HTMLElement, name: string) {
  const match = [...host.querySelectorAll('button')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent.trim()) === name,
  );

  if (!match) {
    throw new Error('缺少按钮 ' + name);
  }

  return match;
}

function renderWorkbench(catalog: BoardCatalogService, createCommandId: () => string) {
  return (
    <WorkbenchSurface
      catalog={catalog}
      creation={{
        state: { kind: 'idle' },
        createBusy: false,
        blocked: false,
        create: noop,
        duplicate: noop,
        retry: noop,
        query: noop,
      }}
      createCommandId={createCommandId}
      onOpenBoard={noop}
      preferences={{
        layout: 'list',
        resolvedTheme: 'light',
        onLayoutChange: noop,
        onThemeChange: noop,
      }}
    />
  );
}

it('reads back the latest work membership in the same editor after a tag write conflicts', async () => {
  const fixture = createControlFixture();
  const requests: CatalogPurposeInput[] = [];
  let removedElsewhere = false;
  const catalog: BoardCatalogService = {
    async listBoards() {
      const board: CatalogBoardSummary = {
        title: '页面设计',
        boardId: 'sketch',
        projectId: project.projectId,
        pinned: false,
        entryVersion: 1n,
        canManage: true,
        purposes: removedElsewhere ? [] : [review],
      };

      return { boards: [board] };
    },
    createBoard: unexpected,
    getReceipt: unexpected,
    projects: {
      async resolve() {
        return { project, purposes: [{ ...review, version: removedElsewhere ? 2n : 1n }] };
      },
      list: unexpected,
      async managePurpose(input) {
        requests.push(input);
        removedElsewhere = true;
        throw new Error('标签关联已变更。');
      },
    },
  };
  const { host } = fixture;

  try {
    await act(async () => fixture.render(renderWorkbench(catalog, () => 'edit-tag-1')));
    const anchor = button(host, '管理作品：页面设计');
    await act(async () => anchor.click());
    await act(async () => button(host, '编辑标签').click());

    const picker = host.querySelector('[role="dialog"][aria-label="编辑标签"]');
    const checkbox = picker?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!checkbox) {
      throw new Error('标签编辑器没有显示已有标签');
    }

    expect(checkbox.checked).toBe(true);
    await act(async () => checkbox.click());
    expect(requests).toEqual([
      {
        action: 'detach',
        commandId: 'edit-tag-1',
        expectedVersion: 1n,
        projectId: project.projectId,
        purposeId: review.purposeId,
        workId: 'sketch',
        workKind: 'board',
      },
    ]);
    expect(picker?.querySelector('[role="alert"]')?.textContent).toContain('未能移除标签');
    expect(checkbox.checked).toBe(false);
    expect(host.querySelector('[aria-label="按标签筛选：待评审"]')).toBeNull();

    await act(async () =>
      checkbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(picker?.isConnected).toBe(false);
    expect(document.activeElement).toBe(anchor);
  } finally {
    fixture.dispose();
  }
});

it('keeps a rename draft and requires confirmation after each version conflict', async () => {
  const fixture = createControlFixture();
  const editedColor = '#86A879';
  const requests: CatalogPurposeInput[] = [];
  const folder = { ...project, folderId: project.projectId };
  let current = { ...review, color: '#64748B' };
  const catalog: BoardCatalogService = {
    async listBoards() {
      return { boards: [] };
    },
    folders: {
      async listFolder({ folderId }) {
        return folderId
          ? { path: [folder], items: [] }
          : { path: [], items: [{ kind: 'folder', folder }] };
      },
      createFolder: unexpected,
      renameFolder: unexpected,
      moveBoardToFolder: unexpected,
    },
    createBoard: unexpected,
    getReceipt: unexpected,
    projects: {
      async resolve() {
        return { project, purposes: [current] };
      },
      list: unexpected,
      async managePurpose(input) {
        requests.push(input);
        if (requests.length === 2) {
          current = { ...current, color: editedColor, version: current.version + 1n };
        }
        if (input.expectedVersion !== current.version) {
          throw Object.assign(new Error('409'), { status: 409 });
        }

        current = { ...current, name: input.name ?? current.name, version: current.version + 1n };
        return { purpose: current, purposes: [], affectedWorks: 0 };
      },
    },
  };
  const { host } = fixture;

  try {
    let command = 0;
    await act(async () => fixture.render(renderWorkbench(catalog, () => 'edit-tag-' + ++command)));
    await act(async () => button(host, '管理项目：设计').click());
    await act(async () => button(host, '管理标签').click());
    await act(async () => button(host, '管理标签：待评审').click());
    await act(async () => button(host, '重命名').click());
    const field = host.querySelector<HTMLInputElement>('dialog input');
    if (!field) {
      throw new Error('未打开重命名表单');
    }

    const draft = '设计评审';
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, draft);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });

    current = { ...current, name: '其他窗口的名称', version: 2n };
    await act(async () => button(host, '保存').click());

    expect(requests).toHaveLength(1);
    expect(field.value).toBe(draft);
    expect(host.textContent).toContain('当前名称「其他窗口的名称」');
    expect(host.textContent).toContain('名称已更改。');
    expect(host.textContent).toContain('使用数量未知');

    await act(async () =>
      field.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
    expect(requests).toHaveLength(1);

    await act(async () => button(host, '按最新版本保存').click());
    expect(requests).toHaveLength(2);
    expect(field.value).toBe(draft);
    expect(host.textContent).toContain('当前颜色' + editedColor);
    expect(host.textContent).toContain('颜色已更改。');

    await act(async () => button(host, '按最新版本保存').click());
    expect(requests.map((request) => request.expectedVersion)).toEqual([1n, 2n, 3n]);
    expect(requests.map((request) => request.commandId)).toEqual([
      'edit-tag-1',
      'edit-tag-2',
      'edit-tag-3',
    ]);
    expect(requests.every((request) => request.name === draft && !('color' in request))).toBe(true);
    expect(current).toMatchObject({ name: draft, color: editedColor, version: 4n });
    expect(field.isConnected).toBe(false);
  } finally {
    fixture.dispose();
  }
});
