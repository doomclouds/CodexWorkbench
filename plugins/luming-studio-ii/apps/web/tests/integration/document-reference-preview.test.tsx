import { act } from 'react';
import { expect, test } from 'vitest';
import { StudioApp, type StudioAppProps } from '../../src/app/index.js';
import type { DocumentBlock, DocumentService } from '../../src/data/documents/index.js';
import type { HtmlPageService } from '../../src/data/html-pages/index.js';
import {
  createWhiteboardService,
  type BoardHistoryService,
} from '../../src/data/whiteboard/index.js';
import type { WorkbookService } from '../../src/data/workbooks/index.js';
import { createWhiteboardRpcMock } from '../fixtures/whiteboard-rpc.js';
import { createControlFixture } from '../support/render-control.js';

type WorkbookGet = Parameters<WorkbookService['get']>[0];
type WorkbookRangeRead = Parameters<WorkbookService['readRange']>[0];
type HtmlPageGet = Parameters<HtmlPageService['get']>[0];
type BoardExport = Parameters<BoardHistoryService['exportVersion']>[0];

const blocks: readonly DocumentBlock[] = [
  {
    id: 'worksheet-reference',
    kind: 'reference',
    label: '测试向量来源',
    source: {
      kind: 'workbook',
      workbookId: 'vectors',
      sheetId: 'cases',
      revision: '2',
      address: 'A2:B3',
    },
  },
  {
    id: 'prototype-reference',
    kind: 'reference',
    label: '异常状态来源',
    source: {
      kind: 'html',
      pageId: 'prototype',
      revision: '3',
      selector: '#timeout',
      reproduction: '点击超时按钮。',
    },
  },
  {
    id: 'board-reference',
    kind: 'reference',
    label: '流程图来源',
    source: { kind: 'whiteboard', boardId: 'flow-board', regionId: 'retry-region', revision: '4' },
  },
];

function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
}

function close(this: HTMLDialogElement) {
  this.removeAttribute('open');
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: close, configurable: true },
  });
}

async function unexpected(): Promise<never> {
  throw new Error('Unexpected source operation');
}

const columns = [
  { columnId: 'case', name: '用例' },
  { columnId: 'outcome', name: '预期结果' },
  { columnId: 'private', name: '不在引用范围' },
];
const documentService: DocumentService = {
  create: unexpected,
  save: unexpected,
  rename: unexpected,
  manage: unexpected,
  listRevisions: unexpected,
  export: unexpected,
  async get() {
    return {
      documentId: 'protocol-doc',
      title: '通讯协议手册',
      revision: 5n,
      entryVersion: 1n,
      updatedAtMillis: 0n,
      blocks,
    };
  },
};

function workbookFixture(revision: bigint) {
  const gets: WorkbookGet[] = [];
  const ranges: WorkbookRangeRead[] = [];
  const service: WorkbookService = {
    async get(input) {
      gets.push(input);

      return {
        workbookId: 'vectors',
        title: '报告验收表',
        revision,
        entryVersion: 1n,
        pinned: false,
        updatedAtMillis: 0n,
        tagIds: [],
        sheets: [{ sheetId: 'cases', name: '测试向量', columns, rowCount: 3 }],
      };
    },
    async readRange(input) {
      ranges.push(input);

      return {
        revision,
        sheetId: 'cases',
        rowOffset: 0,
        columnOffset: 0,
        totalRows: 3,
        columns: columns.slice(0, 2),
        rows: [
          { rowId: 'row-7', values: ['V07', '丢弃'] },
          { rowId: 'row-8', values: ['V08', '接收'] },
        ],
      };
    },
    create: unexpected,
    listRevisions: unexpected,
    manage: unexpected,
    update: unexpected,
    export: unexpected,
  };

  return { service, gets, ranges };
}

function htmlFixture() {
  const gets: HtmlPageGet[] = [];
  const service: HtmlPageService = {
    async get(input) {
      gets.push(input);

      return {
        entry: {
          pageId: 'prototype',
          title: '交互原型',
          pinned: false,
          updatedAtMillis: 0n,
          entryVersion: 1n,
          canManage: true,
        },
        revision: 3n,
        source: '<button id="timeout">触发保存前的超时状态</button>',
      };
    },
    create: unexpected,
    save: unexpected,
    manage: unexpected,
    listRevisions: unexpected,
  };

  return { service, gets };
}

function historyFixture() {
  const scenes: [string, bigint][] = [];
  const exports: BoardExport[] = [];
  const service: BoardHistoryService = {
    async getVersionScene(boardId, revision) {
      scenes.push([boardId, revision]);

      return {
        boardId: 'flow-board',
        title: '协议流程工作区',
        revision: 4n,
        canEdit: false,
        objects: [
          {
            id: 'retry-region',
            label: '超时重试流程',
            kind: 'section',
            locked: false,
            geometryVersion: 1n,
            geometry: { x: 0, y: 0, width: 80, height: 40, rotation: 0 },
          },
        ],
      };
    },
    async exportVersion(input) {
      exports.push(input);

      return {
        kind: 'file',
        file: {
          filename: 'retry.png',
          mimeType: 'image/png',
          revision: 4n,
          content: new Uint8Array([137, 80, 78, 71]),
        },
      };
    },
    listVersions: unexpected,
    getVersionPayloads: unexpected,
    restoreVersion: unexpected,
    getRestoreReceipt: unexpected,
  };

  return { service, scenes, exports };
}

type ReferencePorts = Pick<StudioAppProps, 'workbooks' | 'historyService' | 'htmlPages'>;

function previewFixture(ports: ReferencePorts) {
  const fixture = createControlFixture();
  const props: StudioAppProps = {
    ...ports,
    documents: documentService,
    service: createWhiteboardService(createWhiteboardRpcMock().post),
    catalog: {
      listBoards: async () => ({ boards: [] }),
      createBoard: unexpected,
      getReceipt: unexpected,
    },
    navigation: {
      read: () => ({ kind: 'document', documentId: 'protocol-doc' }),
      write: () => undefined,
      subscribe: () => () => undefined,
    },
    preferences: {
      layout: 'list',
      resolvedTheme: 'light',
      rememberLayout: () => undefined,
      rememberTheme: () => undefined,
    },
    createCommandId: () => 'document-reference-test',
  };

  function triggerButton(index: number) {
    return [...fixture.host.querySelectorAll('button')].filter(
      (button) => button.textContent === '查看来源',
    )[index];
  }

  async function open(index: number) {
    await expect.poll(() => triggerButton(index)).toBeDefined();
    await act(async () => triggerButton(index)?.click());
    const dialog = fixture.host.querySelector('dialog[open]');
    if (!dialog) {
      throw new Error('Missing source preview');
    }

    return dialog;
  }

  async function dismiss(dialog: Element) {
    await act(async () =>
      dialog.querySelector<HTMLButtonElement>('[aria-label="关闭来源预览"]')?.click(),
    );
    expect(dialog.hasAttribute('open')).toBe(false);
  }

  return {
    openApp: () => act(async () => fixture.render(<StudioApp {...props} />)),
    open,
    dismiss,
    dispose: fixture.dispose,
  };
}

test('opens saved worksheet values, the sandboxed HTML revision and the referenced board region from the document page', async () => {
  const workbook = workbookFixture(2n);
  const html = htmlFixture();
  const history = historyFixture();
  const fixture = previewFixture({
    workbooks: workbook.service,
    htmlPages: html.service,
    historyService: history.service,
  });

  try {
    await fixture.openApp();
    const sheet = await fixture.open(0);
    expect(sheet.textContent).toContain('保存版 r2 · A2:B3');
    expect(sheet.textContent).toContain('测试向量');
    expect([...sheet.querySelectorAll('td')].map(({ textContent }) => textContent)).toEqual([
      'V07',
      '丢弃',
      'V08',
      '接收',
    ]);
    expect(workbook.gets).toEqual([{ workbookId: 'vectors', revision: 2n }]);
    expect(workbook.ranges).toEqual([
      {
        workbookId: 'vectors',
        sheetId: 'cases',
        revision: 2n,
        rowOffset: 0,
        rowLimit: 2,
        columnOffset: 0,
        columnLimit: 2,
      },
    ]);
    await fixture.dismiss(sheet);

    const prototype = await fixture.open(1);
    expect(prototype.textContent).toContain('点击超时按钮。');
    expect(prototype.textContent).toContain('保存版 r3 · #timeout');
    const frame = prototype.querySelector('iframe');
    expect(frame?.getAttribute('sandbox')).toEqual('allow-scripts');
    expect(frame?.getAttribute('srcdoc')).toContain('触发保存前的超时状态');
    expect(frame?.getAttribute('srcdoc')).toContain('connect-src');
    expect(html.gets).toEqual([{ pageId: 'prototype', revision: 3n }]);
    await fixture.dismiss(prototype);

    const board = await fixture.open(2);
    expect(board.textContent).toContain('保存版 r4 · retry-region');
    expect(board.textContent).toContain('超时重试流程');
    expect(board.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/png;base64,/u);
    expect(history.scenes).toEqual([['flow-board', 4n]]);
    expect(history.exports).toEqual([
      {
        boardId: 'flow-board',
        revision: 4n,
        format: 'png',
        scope: { kind: 'selection', objectIds: ['retry-region'] },
      },
    ]);
  } finally {
    fixture.dispose();
  }
});

test('shows the unavailable source revision and does not read cells from a newer workbook', async () => {
  const workbook = workbookFixture(8n);
  const fixture = previewFixture({ workbooks: workbook.service });
  try {
    await fixture.openApp();
    const source = await fixture.open(0);
    expect(source.querySelector('[role="alert"]')?.textContent).toContain(
      '无法读取该引用的保存版。',
    );
    expect(source.querySelector('table')).toBeNull();
    expect(source.textContent).toContain('保存版 r2');
    expect(workbook.gets).toEqual([{ workbookId: 'vectors', revision: 2n }]);
    expect(workbook.ranges).toEqual([]);
  } finally {
    fixture.dispose();
  }
});
