import { act } from 'react';
import { expect, test } from 'vitest';
import type { Workbook, WorkbookRow, WorkbookService } from '../../src/data/workbooks/index.js';
import { WorkbookSurface, type WorkbookContextDraft } from '../../src/surfaces/workbook/index.js';
import { createControlFixture } from '../support/render-control.js';

function showModal(this: HTMLDialogElement) {
  this.open = true;
}

function close(this: HTMLDialogElement) {
  this.open = false;
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: close, configurable: true },
  });
}

type RangeCall = Parameters<WorkbookService['readRange']>[0];
type UpdateCall = Parameters<WorkbookService['update']>[0];

const sheetId = 'fields';
const workbookId = 'protocol';

function workbook(rowCount: number, columnCount: number): Workbook {
  return {
    workbookId,
    title: '通讯协议手册',
    revision: 0n,
    entryVersion: 0n,
    pinned: false,
    updatedAtMillis: 0n,
    tagIds: [],
    sheets: [
      {
        sheetId,
        name: '用例字段',
        rowCount,
        columns: Array.from({ length: columnCount }, (_, index) => ({
          columnId: 'c' + String(index + 1),
          name: '列 ' + String(index + 1),
        })),
      },
    ],
  };
}

function testRows(rowCount: number, columnCount: number): WorkbookRow[] {
  return Array.from({ length: rowCount }, (_, index) => ({
    rowId: 'r' + String(index + 1),
    values: Array.from({ length: columnCount }, () => null),
  }));
}

function testService(options: {
  initial: Workbook;
  rows: WorkbookRow[];
  update?: WorkbookService['update'];
}) {
  let current = options.initial;
  const ranges: RangeCall[] = [];
  const updates: UpdateCall[] = [];
  const unavailable = (): Promise<never> => Promise.reject(new Error('该用例不应调用此操作。'));
  const service: WorkbookService = {
    create: unavailable,
    manage: unavailable,
    export: unavailable,
    get: async () => current,
    listRevisions: unavailable,
    readRange: async (input) => {
      ranges.push(input);
      const { rowOffset, rowLimit, columnOffset, columnLimit, revision } = input;
      const sheet = current.sheets[0]!;
      const next = rowOffset + Math.min(rowLimit, 100);
      const lastColumn = columnOffset + columnLimit;
      return {
        sheetId,
        revision,
        rowOffset,
        columnOffset,
        totalRows: options.rows.length,
        columns: sheet.columns.slice(columnOffset, lastColumn),
        rows: options.rows.slice(rowOffset, next).map((row) => ({
          rowId: row.rowId,
          values: row.values.slice(columnOffset, lastColumn),
        })),
        nextRowOffset: next < options.rows.length ? next : undefined,
      };
    },
    update: async (input) => {
      updates.push(input);
      if (options.update) {
        return options.update(input);
      }

      current = { ...current, revision: current.revision + 1n };
      return current;
    },
  };

  return {
    service,
    ranges,
    updates,
    replace(saved: Workbook, row: WorkbookRow) {
      current = saved;
      options.rows[0] = row;
    },
  };
}

function formula(host: HTMLElement) {
  return host.querySelector<HTMLElement>('[aria-label="当前单元格输入"]');
}

async function select(host: HTMLElement, address: string) {
  const name = host.querySelector<HTMLInputElement>('[aria-label="名称框"]');
  expect(name).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(name, address);
    name?.dispatchEvent(new InputEvent('input', { bubbles: true, data: address }));
  });
  await act(async () =>
    name?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    ),
  );
}

function button(host: HTMLElement, name: string) {
  return Array.from(host.querySelectorAll('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === name,
  );
}

async function click(host: HTMLElement, name: string) {
  const target = button(host, name);
  expect(target, 'Missing button ' + name).not.toBeUndefined();
  await act(async () => target?.click());
}

async function edit(host: HTMLElement, value: string) {
  const field = formula(host);
  expect(field).not.toBeNull();
  await act(async () => field?.focus());
  await act(async () => {
    if (field) {
      field.textContent = value;
      field.innerText = value;
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'x', bubbles: true }));
      field.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
      const enter = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperties(enter, {
        keyCode: { value: 13 },
        which: { value: 13 },
      });
      field.dispatchEvent(enter);
    }
  });
}

test('名称框可以选择跨页数据，修改保留原有行列 ID', async () => {
  const fixture = createControlFixture();
  const rows = testRows(203, 51);
  rows[202] = { rowId: 'r203', values: [...Array<null>(50).fill(null), '代码 007'] };
  const { service, ranges, updates } = testService({ initial: workbook(203, 51), rows });
  try {
    await act(async () => {
      fixture.render(
        <WorkbookSurface
          workbookId={workbookId}
          service={service}
          onBack={() => {}}
          createCommandId={() => 'edit-07'}
        />,
      );
    });
    expect(ranges.map(({ rowOffset, columnOffset }) => [rowOffset, columnOffset])).toEqual([
      [0, 0],
      [100, 0],
      [200, 0],
      [0, 50],
      [100, 50],
      [200, 50],
    ]);
    await select(fixture.host, 'AY204');
    expect(formula(fixture.host)?.textContent).toBe('代码 007');
    await edit(fixture.host, '0007');
    expect(updates).toHaveLength(1);
    const update = updates[0];
    expect(update?.workbookId).toBe(workbookId);
    expect(update?.expectedRevision).toBe(0n);
    expect(update?.operation.kind).toBe('replaceSheets');
    if (update?.operation.kind === 'replaceSheets') {
      const sheet = update.operation.sheets[0];
      expect(sheet?.columns[50]?.columnId).toBe('c51');
      expect(sheet?.rows[202]?.rowId).toBe('r203');
      expect(sheet?.rows[202]?.values[50]).toBe('0007');
    }
  } finally {
    fixture.dispose();
  }
});

test('连续编辑只发送已确认快照以后的值变化，重试保持原命令且不遗漏等待中的输入', async () => {
  const fixture = createControlFixture();
  const initial = workbook(2, 2);
  let command = 0;
  let attempts = 0;
  const { service, updates } = testService({
    initial,
    rows: [
      { rowId: 'r1', values: ['甲', '乙'] },
      { rowId: 'r2', values: ['丙', '丁'] },
    ],
    update: async ({ expectedRevision }) => {
      attempts += 1;
      if (attempts === 2) {
        throw new Error('连接中断');
      }

      return { ...initial, revision: expectedRevision + 1n };
    },
  });

  try {
    await act(async () =>
      fixture.render(
        <WorkbookSurface
          workbookId={workbookId}
          service={service}
          onBack={() => {}}
          createCommandId={() => 'change-' + ++command}
        />,
      ),
    );
    async function change(address: string, text: string) {
      await select(fixture.host, address);
      await edit(fixture.host, text);
    }
    await change('A2', '第一笔');
    expect(updates[0]?.operation.kind).toBe('replaceSheets');
    await change('A2', '第二笔');
    expect(updates[1]?.operation).toEqual({
      kind: 'setCells',
      sheetId,
      cells: [{ rowId: 'r1', columnId: 'c1', value: '第二笔' }],
    });
    await change('B2', '排队的值');
    await change('A3', '稍后输入');
    expect(updates).toHaveLength(2);
    await click(fixture.host, '重试保存');
    expect(updates[2]).toEqual(updates[1]);
    expect(updates[3]?.expectedRevision).toBe(2n);
    expect(updates[3]?.operation).toEqual({
      kind: 'setCells',
      sheetId,
      cells: [
        { rowId: 'r1', columnId: 'c2', value: '排队的值' },
        { rowId: 'r2', columnId: 'c1', value: '稍后输入' },
      ],
    });
    await change('B1', '更名后的表头');
    expect(updates[4]?.operation.kind).toBe('replaceSheets');
  } finally {
    fixture.dispose();
  }
});

test('首笔尚未收到回执时，合并后续修改仍以首笔完整快照为基线', async () => {
  const fixture = createControlFixture();
  const initial = workbook(2, 2);
  let command = 0;
  let acknowledge!: () => void;
  const first = new Promise<void>((resolve) => {
    acknowledge = resolve;
  });
  const { service, updates } = testService({
    initial,
    rows: [
      { rowId: 'r1', values: ['甲', '乙'] },
      { rowId: 'r2', values: ['丙', '丁'] },
    ],
    update: async ({ expectedRevision }) => {
      if (expectedRevision === 0n) {
        await first;
      }
      return { ...initial, revision: expectedRevision + 1n };
    },
  });

  try {
    await act(async () =>
      fixture.render(
        <WorkbookSurface
          workbookId={workbookId}
          service={service}
          onBack={() => {}}
          createCommandId={() => 'change-' + ++command}
        />,
      ),
    );
    await select(fixture.host, 'A2');
    await edit(fixture.host, '首笔');
    await select(fixture.host, 'B2');
    await edit(fixture.host, '修改左侧');
    await select(fixture.host, 'B3');
    await edit(fixture.host, '修改下方');
    expect(updates).toHaveLength(1);
    expect(updates[0]?.operation.kind).toBe('replaceSheets');
    await act(async () => acknowledge());
    expect(updates).toHaveLength(2);
    expect(updates[1]?.expectedRevision).toBe(1n);
    expect(updates[1]?.operation).toEqual({
      kind: 'setCells',
      sheetId,
      cells: [
        { rowId: 'r1', columnId: 'c2', value: '修改左侧' },
        { rowId: 'r2', columnId: 'c2', value: '修改下方' },
      ],
    });
  } finally {
    fixture.dispose();
  }
});

test('版本冲突保留当前输入，用户主动读取最新版本后才能继续编辑', async () => {
  const fixture = createControlFixture();
  const initial = workbook(1, 1);
  const connection = testService({
    initial,
    rows: [{ rowId: 'r1', values: ['旧值'] }],
    update: () => {
      connection.replace({ ...initial, revision: 1n }, { rowId: 'r1', values: ['另一个窗口的值'] });
      return Promise.reject(Object.assign(new Error('Conflict'), { status: 409 }));
    },
  });

  try {
    await act(async () =>
      fixture.render(
        <WorkbookSurface
          workbookId={workbookId}
          service={connection.service}
          onBack={() => {}}
          createCommandId={() => 'edit-1'}
        />,
      ),
    );
    await select(fixture.host, 'A2');
    await edit(fixture.host, '我输入的值');
    await select(fixture.host, 'A2');
    expect(formula(fixture.host)?.textContent).toBe('我输入的值');
    expect(fixture.host.textContent).toContain('工作簿已有更新');
    await click(fixture.host, '读取最新版本');
    await click(fixture.host, '放弃修改并读取');
    await select(fixture.host, 'A2');
    expect(formula(fixture.host)?.textContent).toBe('另一个窗口的值');
    expect(connection.updates).toHaveLength(1);
  } finally {
    fixture.dispose();
  }
});

async function attachPreview(rows: WorkbookRow[], address: string, columns: number) {
  const fixture = createControlFixture();
  const { service } = testService({ initial: workbook(rows.length, columns), rows });
  const attached: WorkbookContextDraft[] = [];
  try {
    await act(async () => {
      fixture.render(
        <WorkbookSurface
          workbookId={workbookId}
          service={service}
          onBack={() => {}}
          createCommandId={() => 'workbook-command'}
          onAttachContext={(draft) => {
            attached.push(draft);
            return Promise.resolve();
          }}
        />,
      );
    });
    await click(fixture.host, '选取上下文');
    await select(fixture.host, address);
    const instruction = fixture.host.querySelector<HTMLTextAreaElement>('[aria-label="修改指令"]');
    expect(instruction).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        instruction,
        '请核对所选字段。',
      );
      instruction?.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await click(fixture.host, '附加到草稿');
    expect(attached).toHaveLength(1);
    return attached[0];
  } finally {
    fixture.dispose();
  }
}

test('附加上下文在原保存版引用中转义引号和控制字符，并保留公式缓存类型', async () => {
  const special = '值 "A"\t复核\r\n第二行';
  const attached = await attachPreview(
    [
      { rowId: 'first', values: [special, { formula: '=1-1', value: 0 }, '范围外'] },
      { rowId: 'second', values: [false, null, '不可泄漏'] },
    ],
    'A2:B3',
    3,
  );
  expect(attached).toMatchObject({
    workbookTitle: '通讯协议手册',
    sheetName: '用例字段',
    revision: 0n,
    addresses: ['A2:B3'],
    preview: 'A2:B3\n' + JSON.stringify([special, 0]) + '\n[false,null]',
    previewTruncated: false,
  });
});

test('长选区预览按字素和行截断，附件仍保留完整区域', async () => {
  const family = '👨‍👩‍👧‍👦';
  const rows = Array.from({ length: 16 }, (_, row) => ({
    rowId: String(row),
    values: [family.repeat(100)],
  }));
  const attached = await attachPreview(rows, 'A2:A17', 1);
  const preview = attached?.preview ?? '';
  const values = preview
    .split('\n')
    .slice(1)
    .map((line) => JSON.parse(line) as string[]);

  expect(attached?.addresses).toEqual(['A2:A17']);
  expect(attached?.previewTruncated).toBe(true);
  expect(new TextEncoder().encode(preview).byteLength).toBeLessThanOrEqual(2048);
  expect(values.length).toBeGreaterThan(0);
  expect(values.length).toBeLessThan(16);
  expect(values.every(([value]) => value?.replaceAll(family, '') === '…')).toBe(true);
});
