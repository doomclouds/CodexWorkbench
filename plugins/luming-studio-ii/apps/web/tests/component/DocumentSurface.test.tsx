import { act } from 'react';
import { expect, test, vi } from 'vitest';
import type { DocumentService, DocumentSnapshot } from '../../src/data/documents/index.js';
import { DocumentSurface, type DocumentContextDraft } from '../../src/surfaces/document/index.js';
import { createControlFixture } from '../support/render-control.js';

const initial: DocumentSnapshot = {
  documentId: 'protocol',
  title: '通讯协议手册',
  entryVersion: 1n,
  revision: 3n,
  updatedAtMillis: 0n,
  blocks: [
    { id: 'receive', kind: 'heading', level: 1, text: '接收流程' },
    { id: 'errors', kind: 'heading', level: 2, text: '异常处理' },
    { id: 'check', kind: 'heading', level: 3, text: '校验失败之后' },
    { id: 'timeout', kind: 'heading', level: 3, text: '超时处理' },
    { id: 'T-07', kind: 'task', title: '实现校验失败处理', markdown: '只输出后一帧。' },
  ],
};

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

function serviceStub(save?: DocumentService['save']): DocumentService {
  const unavailable = () => Promise.reject(new Error('该用例不应调用此操作。'));

  return {
    get: async () => initial,
    save: save ?? unavailable,
    rename: unavailable,
    create: unavailable,
    manage: unavailable,
    listRevisions: unavailable,
    export: unavailable,
  };
}

function click(root: ParentNode, name: string) {
  const button = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === name,
  );
  expect(button).toBeDefined();
  act(() => button?.click());

  return button!;
}

function setInput(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    const prototype =
      field instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
  });
}

test('the outline remembers its active section and collapsed branches when reopened', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'command'}
          onBack={() => undefined}
          service={serviceStub()}
        />,
      ),
    );
    const outline = host.querySelector('nav[aria-label="文档目录"]')!;
    const check = host.querySelector<HTMLElement>('[data-document-block-id="check"]')!;
    const scroll = vi.fn();
    check.scrollIntoView = scroll;
    expect(click(outline, '校验失败之后').getAttribute('aria-current')).toBe('location');
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    click(outline, '收起 异常处理');
    click(outline, '收起目录');
    expect(outline.getAttribute('data-collapsed')).toBe('true');
    expect(outline.querySelector('ul')).toBeNull();

    click(outline, '展开目录');
    expect(
      outline.querySelector('[aria-label="展开 异常处理"]')?.getAttribute('aria-expanded'),
    ).toBe('false');
    click(outline, '展开 异常处理');
    expect(outline.querySelector('[aria-current="location"]')?.textContent).toBe('校验失败之后');
  } finally {
    dispose();
  }
});

test('scrolling tracks the last heading above the reading edge and focus selects its own section', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    const service = {
      ...serviceStub(),
      get: async () => ({ ...initial, blocks: initial.blocks.slice(0, 4) }),
    };
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'command'}
          onBack={() => undefined}
          service={service}
        />,
      ),
    );
    const sheet = host.querySelector('article')!.parentElement!;
    const headings = Array.from(sheet.querySelectorAll<HTMLElement>('h1, h2, h3'));
    const active = () => host.querySelector('nav [aria-current="location"]')?.textContent;
    function scrollTo(offset: number) {
      headings.forEach((heading, index) => {
        heading.getBoundingClientRect = () => new DOMRect(0, index * 100 - offset, 100, 20);
      });
      act(() => {
        sheet.dispatchEvent(new Event('scroll'));
      });
    }
    scrollTo(152);
    expect(active()).toBe('校验失败之后');
    scrollTo(252);
    expect(active()).toBe('超时处理');
    scrollTo(151);
    expect(active()).toBe('异常处理');
    act(() => headings[0]!.querySelector('input')!.focus());
    expect(active()).toBe('接收流程');
  } finally {
    dispose();
  }
});

test('the bubble anchors a draft to the exact chosen heading substring', async () => {
  const { host, render, dispose } = createControlFixture();
  const attachments: DocumentContextDraft[] = [];

  function handleAttach(draft: DocumentContextDraft) {
    attachments.push(draft);

    return Promise.resolve();
  }

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'command'}
          onBack={() => undefined}
          onAttachContext={handleAttach}
          service={serviceStub()}
        />,
      ),
    );
    click(host, '附加到 Codex');
    const source = host.querySelector('[data-document-block-id="check"] [data-document-source]')!;
    const text = source.firstChild!;
    const selection = document.getSelection()!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 4);
    selection.removeAllRanges();
    selection.addRange(range);
    act(() => {
      source.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    expect(source.closest('[data-document-block-id]')?.getAttribute('data-chosen')).toBe('true');
    const composer = document.querySelector('[aria-label="附加文档上下文"]')!;
    const instruction = composer.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="修改指令"]',
    )!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        instruction,
        '补充复跑步骤',
      );
      instruction.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await act(async () => click(composer, '附加到草稿'));

    expect(attachments).toEqual([
      {
        documentId: initial.documentId,
        documentTitle: initial.title,
        revision: 3n,
        selection: {
          range: { startBlockId: 'check', startOffset: 0, endBlockId: 'check', endOffset: 4 },
        },
        excerpt: '校验失败',
        text: '补充复跑步骤',
      },
    ]);
    expect(document.querySelector('[aria-label="附加文档上下文"]')).toBeNull();
  } finally {
    dispose();
  }
});

test('leaving selection by keyboard restores the loaded task editor for immediate input', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'resume-edit'}
          onBack={() => undefined}
          service={serviceStub()}
        />,
      ),
    );
    await act(async () => vi.dynamicImportSettled());
    const task = host.querySelector<HTMLElement>('[data-document-block-id="T-07"]')!;
    const title = () => task.querySelector<HTMLInputElement>('[aria-label="任务标题"]');
    expect(title()?.value).toBe('实现校验失败处理');
    const trigger = click(host, '附加到 Codex');
    expect(title()).toBeNull();
    const changes = new MutationObserver(() => undefined);
    changes.observe(task, { childList: true, subtree: true });
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    const additions = changes.takeRecords().flatMap((change) => Array.from(change.addedNodes));
    changes.disconnect();
    expect(additions.some((node) => node instanceof Element && node.matches('[aria-busy]'))).toBe(
      false,
    );
    expect(document.activeElement).toBe(trigger);
    expect(task.querySelector('[aria-label="任务说明与验收"]')?.textContent).toContain(
      '只输出后一帧',
    );
    const field = title()!;
    act(() => field.focus());
    setInput(field, '立即修改任务');
    expect(title()?.value).toBe('立即修改任务');
    expect(document.activeElement).toBe(field);
  } finally {
    dispose();
  }
});

test('clicking a task in selection mode chooses the whole numbered task', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'command'}
          onBack={() => undefined}
          service={serviceStub()}
        />,
      ),
    );
    const trigger = click(host, '附加到 Codex');
    expect(document.activeElement).toBe(trigger);
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    click(host, '附加到 Codex');
    const task = host.querySelector<HTMLElement>('[data-document-block-id="T-07"]')!;
    const heading = task.querySelector<HTMLElement>('strong')!;
    expect(task.querySelector('.document-block__pick-label')?.textContent).toContain(
      '任务 · T-07 实现校验失败处理',
    );
    act(() => heading.click());
    expect(task.getAttribute('data-chosen')).toBe('true');
    const composer = document.querySelector('[aria-label="附加文档上下文"]')!;
    expect(composer?.textContent).toContain('T-07 实现校验失败处理');
    const other = host.querySelector<HTMLElement>('[data-document-block-id="check"]')!;
    act(() => other.click());
    expect(other.getAttribute('data-chosen')).toBe('false');
    expect(composer.textContent).toContain('T-07 实现校验失败处理');
    click(composer, '取消');
    expect(task.getAttribute('data-chosen')).toBe('false');
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  } finally {
    dispose();
  }
});

type SaveCommand = Parameters<DocumentService['save']>[0];

test('a task saves prerequisites separately from its design references and shows its summary in selection mode', async () => {
  const { host, render, dispose } = createControlFixture();
  let saved: DocumentSnapshot = {
    ...initial,
    blocks: [
      { kind: 'heading', id: 'scope', level: 1, text: '范围' },
      { kind: 'task', id: 'T1', title: '接口', markdown: '' },
      { kind: 'task', id: 'T2', title: '实现', markdown: '保留说明' },
      { kind: 'task', id: 'T3', title: '联调', markdown: '', dependsOn: ['T2'] },
    ],
  };
  const service = {
    ...serviceStub(async (input) => {
      saved = { ...saved, revision: saved.revision + 1n, blocks: input.blocks };
      return saved;
    }),
    get: async () => saved,
  };
  const surface = (
    <DocumentSurface
      documentId={saved.documentId}
      createCommandId={() => 'edit-' + saved.revision}
      onBack={() => undefined}
      service={service}
    />
  );
  function task(id: string) {
    return host.querySelector<HTMLElement>('[data-document-block-id="' + id + '"]')!;
  }
  function option(id: string, label: string) {
    const item = Array.from(task(id).querySelectorAll('label')).find((row) =>
      row.textContent?.startsWith(label),
    );

    return item?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  }
  function summary() {
    return task('T2').querySelector<HTMLTextAreaElement>('textarea[aria-label="验收摘要"]')!;
  }
  function expand(id: string, label = '前置任务') {
    const trigger = Array.from(task(id).querySelectorAll('summary')).find((item) =>
      item.textContent?.startsWith(label),
    )!;
    act(() => trigger.click());
  }
  function closeReferences() {
    const details = Array.from(task('T2').querySelectorAll('details')).find(
      (item) => item.querySelector('summary')?.textContent === '关联设计依据',
    )!;
    act(() => {
      details.open = false;
      details.dispatchEvent(new Event('toggle'));
    });
  }

  try {
    await act(async () => render(surface));
    await act(async () => vi.dynamicImportSettled());
    expect(task('T2').textContent).toContain('未指定');
    expect(task('T2').querySelector('[aria-label="任务说明与验收"]')).not.toBeNull();
    expect(Object.hasOwn(window, 'ProseMirror')).toBe(false);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    expand('T1');
    expand('T2');
    expect(option('T2', 'T2 实现')).toBeUndefined();
    expect(option('T2', 'T3 联调')?.disabled).toBe(true);
    act(() => option('T2', 'T1 接口')!.click());
    expect(option('T1', 'T3 联调')?.disabled).toBe(true);
    expect(option('T2', '范围')).toBeUndefined();
    expand('T2', '关联设计依据');
    expect(option('T1', '范围')).toBeUndefined();
    act(() => option('T2', '范围')!.click());
    closeReferences();
    expect(option('T2', '范围')).toBeUndefined();
    expand('T2', '关联设计依据');
    expect(option('T2', '范围')?.checked).toBe(true);
    setInput(host.querySelector<HTMLInputElement>('[aria-label="标题内容"]')!, '验收范围');
    expect(option('T2', '验收范围')?.checked).toBe(true);
    expect(summary().maxLength).toBe(240);
    setInput(summary(), '重复写入仅保留一条记录。');
    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(saved.blocks[2]).toEqual({
      kind: 'task',
      id: 'T2',
      title: '实现',
      markdown: '保留说明',
      dependsOn: ['T1'],
      relatedBlockIds: ['scope'],
      acceptanceSummary: '重复写入仅保留一条记录。',
    });
    await act(async () => render(<></>));
    await act(async () => render(surface));
    expand('T2');
    expect(option('T2', 'T1 接口')?.checked).toBe(true);
    expand('T2', '关联设计依据');
    expect(option('T2', '验收范围')?.checked).toBe(true);
    expect(summary().value).toBe('重复写入仅保留一条记录。');
    const trigger = click(host, '附加到 Codex');
    expect(summary()).toBeNull();
    expect(task('T2').textContent).toContain('T1');
    expect(task('T2').textContent).toContain('重复写入仅保留一条记录。');
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    click(host, '删除 T1 接口');
    expand('T2');
    setInput(summary(), '');
    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(saved.blocks[1]).toEqual({
      kind: 'task',
      id: 'T2',
      title: '实现',
      markdown: '保留说明',
      relatedBlockIds: ['scope'],
      dependsOn: [],
    });
    expect(option('T2', '无前置任务')?.checked).toBe(true);
    act(() => option('T2', '无前置任务')!.click());
    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(saved.blocks[1]).not.toHaveProperty('dependsOn');
    expect(saved.blocks[1]).not.toHaveProperty('acceptanceSummary');
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

test('editing a table preserves other row edits across header and size changes', async () => {
  const { host, render, dispose } = createControlFixture();
  const table = {
    id: 'table',
    kind: 'table' as const,
    headers: ['用例'],
    rows: [['甲'], ['乙']],
  };
  let saved: DocumentSnapshot = { ...initial, blocks: [table] };
  const service = {
    ...serviceStub(async (input) => {
      saved = { ...saved, blocks: input.blocks };
      return saved;
    }),
    get: async () => saved,
  };
  function cell(name: string) {
    return host.querySelector<HTMLInputElement>('input[aria-label="' + name + '"]')!;
  }
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={saved.documentId}
          createCommandId={() => 'edit-table'}
          onBack={() => undefined}
          service={service}
        />,
      ),
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const second = cell('第 2 行第 1 列');
    setInput(cell('第 1 行第 1 列'), '甲一');
    setInput(cell('第 1 列标题'), '验收用例');
    expect(cell('第 2 行第 1 列')).toBe(second);
    setInput(second, '乙二');
    click(host, '添加列');
    setInput(cell('第 2 行第 2 列'), '通过');
    click(host, '添加行');
    setInput(cell('第 1 行第 2 列'), '待定');
    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(saved.blocks).toEqual([
      {
        ...table,
        headers: ['验收用例', ''],
        rows: [
          ['甲一', '待定'],
          ['乙二', '通过'],
          ['', ''],
        ],
      },
    ]);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

test('leaving waits for save and a lost reply retries the same write command', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { host, render, dispose } = createControlFixture();
  const requests: SaveCommand[] = [];
  const onBack = vi.fn();
  let nextId = 0;

  async function save(input: SaveCommand) {
    requests.push(input);
    if (requests.length === 1) {
      throw new Error('连接中断。');
    }

    return { ...initial, revision: 4n, blocks: input.blocks };
  }

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'command-' + ++nextId}
          onBack={onBack}
          service={serviceStub(save)}
        />,
      ),
    );
    const field = host.querySelector<HTMLInputElement>('[data-document-block-id="check"] input')!;
    setInput(field, '校验失败处理');
    click(host, '返回工作台');
    expect(onBack).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('连接中断。');
    expect(onBack).not.toHaveBeenCalled();
    await act(async () => click(host, '重试保存'));

    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual(requests[1]);
    expect(requests[1]?.blocks[2]).toMatchObject({ text: '校验失败处理' });
    expect(onBack).toHaveBeenCalledOnce();
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

test('edits a table header and a body cell, keeping all rows aligned through column changes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { host, render, dispose } = createControlFixture();
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [{ id: 'table', kind: 'table', headers: ['原名称'], rows: [['保留']] }],
  };
  const requests: SaveCommand[] = [];
  const service = serviceStub(async (input) => {
    requests.push(input);
    return { ...snapshot, blocks: input.blocks, revision: 4n };
  });

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'edit-table'}
          onBack={() => undefined}
          service={{ ...service, get: async () => snapshot }}
        />,
      ),
    );
    click(host, '添加行');
    click(host, '添加列');
    setInput(host.querySelector<HTMLInputElement>('th [aria-label="第 2 列标题"]')!, '版本');
    setInput(host.querySelector<HTMLInputElement>('td [aria-label="第 2 行第 2 列"]')!, 'v2');
    click(host, '添加列');
    click(host, '删除末列');
    click(host, '添加行');
    click(host, '删除末行');
    await act(async () => vi.advanceTimersByTimeAsync(650));
    expect(requests).toHaveLength(1);
    expect(requests[0]?.blocks).toEqual([
      {
        id: 'table',
        kind: 'table',
        headers: ['原名称', '版本'],
        rows: [
          ['保留', ''],
          ['', 'v2'],
        ],
      },
    ]);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});
