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

if (typeof HTMLElement.prototype.scrollIntoView !== 'function') {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    value: () => undefined,
    configurable: true,
    writable: true,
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
    await act(async () => vi.dynamicImportSettled());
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
    await act(async () => vi.dynamicImportSettled());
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
    act(() => headings[0]!.querySelector('textarea')!.focus());
    expect(active()).toBe('接收流程');
  } finally {
    dispose();
  }
});

test('the bubble anchors a draft to the exact chosen heading substring', async () => {
  const { host, render, dispose } = createControlFixture();
  const attachments: DocumentContextDraft[] = [];
  let accept!: () => void;
  const receipt = new Promise<void>((resolve) => {
    accept = resolve;
  });

  function handleAttach(draft: DocumentContextDraft) {
    attachments.push(draft);

    return receipt;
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
    await act(async () => vi.dynamicImportSettled());
    const trigger = click(host, '备注');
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
    const escape = (isComposing: boolean) =>
      instruction.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing }),
      );
    act(() => {
      escape(true);
    });
    expect(composer.isConnected).toBe(true);
    act(() => {
      escape(false);
    });
    expect(composer.isConnected).toBe(false);
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(attachments).toHaveLength(0);
    click(host, '备注');
    const restored = document.querySelector('[aria-label="附加文档上下文"]')!;
    expect(restored.querySelector('textarea')?.value).toBe('补充复跑步骤');
    click(restored, '附加到草稿');
    act(() => {
      restored.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(restored.isConnected).toBe(true);
    expect(restored.querySelector('textarea')?.disabled).toBe(true);
    await act(async () => accept());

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
    click(host, '备注');
    expect(document.querySelector('[aria-label="附加文档上下文"]')).toBeNull();
  } finally {
    dispose();
  }
});

test('the insert menu keeps unavailable images disabled and opens details or inserts directly', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'inserted'}
          onBack={() => undefined}
          service={serviceStub()}
        />,
      ),
    );
    await act(async () => vi.dynamicImportSettled());
    const header = host.querySelector('header')!;
    const trigger = click(header, '插入');
    const menu = () => host.querySelector('[role="menu"][aria-label="插入内容"]');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const image = click(menu()!, '截图');
    expect(image.getAttribute('aria-disabled')).toBe('true');
    expect(menu()).not.toBeNull();
    click(menu()!, 'SVG 插图');
    expect(menu()).toBeNull();
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.textContent).toContain('SVG 源码');
    click(dialog, '取消');
    expect(document.activeElement).toBe(trigger);
    click(header, '插入');
    click(menu()!, '表格');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(menu()).toBeNull();
    expect(host.querySelectorAll('article table')).toHaveLength(1);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('第 1 列标题');
  } finally {
    dispose();
  }
});

async function loadDocumentAndTaskEditor(host: ParentNode) {
  await act(async () => vi.dynamicImportSettled());
  if (!host.querySelector('[aria-label="任务说明与验收"]')) {
    await act(async () => vi.dynamicImportSettled());
  }
}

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
    await loadDocumentAndTaskEditor(host);
    const task = host.querySelector<HTMLElement>('[data-document-block-id="T-07"]')!;
    const insert = () =>
      host.querySelector<HTMLButtonElement>(
        'header [role="toolbar"][aria-label="文档编辑"] [aria-haspopup="menu"]',
      );
    expect(insert()?.disabled).toBe(false);
    const title = () => task.querySelector<HTMLInputElement>('[aria-label="任务标题"]');
    expect(title()?.value).toBe('实现校验失败处理');
    const trigger = click(host, '备注');
    expect(title()).toBeNull();
    expect(insert()?.disabled).toBe(true);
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
    expect(insert()?.disabled).toBe(false);
    expect(insert()?.getAttribute('aria-expanded')).toBe('false');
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
    await act(async () => vi.dynamicImportSettled());
    const trigger = click(host, '备注');
    expect(document.activeElement).toBe(trigger);
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    click(host, '备注');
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
    setInput(composer.querySelector('textarea')!, '这条将被取消');
    click(composer, '取消');
    expect(task.getAttribute('data-chosen')).toBe('false');
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    click(host, '备注');
    expect(document.querySelector('[aria-label="附加文档上下文"]')).toBeNull();
  } finally {
    dispose();
  }
});

test('a suspended instruction never attaches to a changed document block', async () => {
  const { host, render, dispose } = createControlFixture();
  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={initial.documentId}
          createCommandId={() => 'changed'}
          onBack={() => undefined}
          service={serviceStub()}
        />,
      ),
    );
    await act(async () => vi.dynamicImportSettled());
    const trigger = click(host, '备注');
    const block = host.querySelector<HTMLElement>('[data-document-block-id="check"]')!;
    act(() => block.click());
    const composer = () => document.querySelector('[aria-label="附加文档上下文"]');
    setInput(composer()!.querySelector('textarea')!, '只改原来的标题');
    click(composer()!, '关闭上下文');
    expect(trigger.title).toBe('继续填写备注');
    setInput(block.querySelector('textarea')!, '已替换的标题');
    expect(trigger.title).toBe('添加备注');
    click(host, '备注');
    expect(composer()).toBeNull();
    act(() => block.click());
    expect(composer()?.textContent).toContain('已替换的标题');
    expect(composer()?.querySelector('textarea')?.value).toBe('');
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
    await loadDocumentAndTaskEditor(host);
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
    const trigger = click(host, '备注');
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

test('mounts identical and empty Markdown blocks as independent editors without a draft change', async () => {
  const { host, render, dispose } = createControlFixture();
  const markdown = '检查 **失败状态** 并允许重试。';
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [
      { kind: 'task', id: 'case', title: '测试任务', markdown },
      { kind: 'text', id: 'notes', markdown },
      { kind: 'text', id: 'empty', markdown: '' },
    ],
  };

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'initial'}
          onBack={() => undefined}
          service={{ ...serviceStub(), get: async () => snapshot }}
        />,
      ),
    );
    await loadDocumentAndTaskEditor(host);
    const editors = host.querySelectorAll<HTMLElement>('.bn-editor[contenteditable="true"]');
    expect(editors).toHaveLength(3);
    const [task, notes, empty] = Array.from(editors);
    expect(task?.querySelector('strong')?.textContent).toBe('失败状态');
    expect(notes?.querySelector('strong')?.textContent).toBe('失败状态');
    expect(empty?.textContent).toBe('');
    expect(empty?.querySelector('[data-is-empty-and-focused]')).toBeTruthy();
    const placeholderSheets = () =>
      Array.from(host.ownerDocument.styleSheets).filter((sheet) =>
        Array.from(sheet.cssRules).some((rule) =>
          rule.cssText.includes('data-is-empty-and-focused'),
        ),
      ).length;
    const beforeFocus = placeholderSheets();
    act(() => notes?.focus());
    expect(host.ownerDocument.activeElement).toBe(notes);
    expect(placeholderSheets()).toBe(beforeFocus + 1);
    act(() => empty?.focus());
    act(() => notes?.focus());
    expect(placeholderSheets()).toBe(beforeFocus + 1);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('已保存');
    setInput(host.querySelector<HTMLInputElement>('input[aria-label="任务标题"]')!, '修改任务');
    expect(host.querySelector('.bn-editor')).toBe(task);
    expect(notes?.querySelector('strong')?.textContent).toBe('失败状态');
  } finally {
    dispose();
  }
});

test('redoing a block deletion clears its editor controls and selected outline entry', async () => {
  const { host, render, dispose } = createControlFixture();
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [
      { id: 'overview', kind: 'heading', level: 1, text: 'Overview' },
      { id: 'details', kind: 'text', markdown: '## Details\n\nFirst block.' },
      { id: 'remaining', kind: 'text', markdown: 'Second block.' },
    ],
  };

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'delete'}
          onBack={() => undefined}
          service={{ ...serviceStub(), get: async () => snapshot }}
        />,
      ),
    );
    await loadDocumentAndTaskEditor(host);
    const outline = host.querySelector('nav')!;
    const details = () => host.querySelector('[data-document-block-id="details"]');
    const bold = () => host.querySelector<HTMLButtonElement>('button[aria-label="粗体"]')!;

    click(outline, 'Details');
    click(host, '删除 ## Details');
    expect(details()).toBeNull();
    expect(outline.querySelector('[aria-current="location"]')?.textContent).toBe('Overview');
    click(host, '撤销删除');
    await loadDocumentAndTaskEditor(host);
    act(() => details()!.querySelector<HTMLElement>('[contenteditable="true"]')!.focus());
    expect(bold().disabled).toBe(false);
    click(host, '重做删除');
    expect(details()).toBeNull();
    expect(bold().disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="斜体"]')?.disabled).toBe(true);
    expect(outline.querySelector('[aria-current="location"]')?.textContent).toBe('Overview');
    expect(host.ownerDocument.activeElement).toBe(host.querySelector('.document-surface'));
    expect(host.querySelector('[data-document-block-id="remaining"]')?.textContent).toContain(
      'Second block.',
    );
    click(host, '撤销删除');
    expect(details()).not.toBeNull();
  } finally {
    dispose();
  }
});

test('annotation mode keeps individually matched Markdown headings available', async () => {
  const { host, render, dispose } = createControlFixture();
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [
      { id: 'overview', kind: 'heading', level: 1, text: 'Overview' },
      {
        id: 'details',
        kind: 'text',
        markdown:
          '## Normal\n\n* Item\n  ---\n\n# __Bold__\n\n```md\n# Hidden\n## Normal\n```\n\n<h2>Unmapped</h2>\n\n## Duplicate\n\n<h2>Duplicate</h2>',
      },
    ],
  };

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'headings'}
          onBack={() => undefined}
          onAttachContext={async () => undefined}
          service={{ ...serviceStub(), get: async () => snapshot }}
        />,
      ),
    );
    await loadDocumentAndTaskEditor(host);
    const outline = host.querySelector('nav')!;
    const heading = (text: string) =>
      Array.from(outline.querySelectorAll<HTMLButtonElement>('.document-outline__title')).find(
        (item) => item.textContent === text,
      );
    expect(heading('Normal')).toBeDefined();
    expect(heading('Bold')).toBeDefined();
    expect(heading('Unmapped')).toBeDefined();
    expect(heading('Hidden')).toBeUndefined();

    click(host, '备注');
    expect(heading('Normal')?.disabled).toBe(false);
    expect(heading('Bold')?.disabled).toBe(false);
    expect(heading('Unmapped')?.disabled).toBe(true);
    const duplicates = Array.from(
      outline.querySelectorAll<HTMLButtonElement>('.document-outline__title'),
    ).filter((item) => item.textContent === 'Duplicate');
    expect(duplicates.map((item) => item.disabled)).toEqual([true, true]);

    const source = host.querySelector('.document-block__source')!;
    const range = document.createRange();
    const createRange = vi.spyOn(document, 'createRange').mockReturnValue(range);
    const sheet = host.querySelector<HTMLElement>('.document-sheet')!;
    const scrollBy = vi.fn();
    sheet.scrollBy = scrollBy;
    range.getBoundingClientRect = () => new DOMRect(0, 100, 1, 20);
    try {
      click(outline, 'Bold');
      expect(range.startContainer).toBe(source.firstChild);
      expect(range.startOffset).toBe(source.textContent!.indexOf('# __Bold__'));
      expect(scrollBy).toHaveBeenCalled();
      click(outline, 'Normal');
      expect(range.startOffset).toBe(0);
    } finally {
      createRange.mockRestore();
    }

    click(outline, 'Overview');
    click(host, '备注');
    expect(heading('Unmapped')?.disabled).toBe(false);
  } finally {
    dispose();
  }
});

test('editing a task and following a heading keep unrelated outline branches untouched', async () => {
  const { host, render, dispose } = createControlFixture();
  const unrelated = vi.fn(() => '补充材料');
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [
      ...initial.blocks,
      { id: 'annex', kind: 'heading', level: 1, text: '附件' },
      {
        id: 'extra',
        kind: 'heading',
        level: 2,
        get text() {
          return unrelated();
        },
      },
    ],
  };

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'outline'}
          onBack={() => undefined}
          service={{ ...serviceStub(), get: async () => snapshot }}
        />,
      ),
    );
    await loadDocumentAndTaskEditor(host);
    const outline = host.querySelector('nav')!;
    expect(outline.textContent).toContain('补充材料');
    unrelated.mockClear();
    setInput(host.querySelector<HTMLInputElement>('[aria-label="任务标题"]')!, '复核接收条件');
    expect(unrelated).not.toHaveBeenCalled();
    const check = host.querySelector<HTMLElement>('[data-document-block-id="check"]')!;
    check.scrollIntoView = vi.fn();
    click(outline, '校验失败之后');
    expect(outline.querySelector('[aria-current="location"]')?.textContent).toBe('校验失败之后');
    expect(unrelated).not.toHaveBeenCalled();
    const annex = host.querySelector<HTMLElement>('[data-document-block-id="extra"]')!;
    annex.scrollIntoView = vi.fn();
    click(outline, '补充材料');
    expect(outline.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
    expect(outline.querySelector('[aria-current="location"]')?.textContent).toBe('补充材料');
  } finally {
    dispose();
  }
});

test('editing the document title skips unchanged body blocks and outline', async () => {
  const { host, render, dispose } = createControlFixture();
  const readHeading = vi.fn(() => '接收流程');
  const readKind = vi.fn(() => 'heading' as const);
  const snapshot: DocumentSnapshot = {
    ...initial,
    blocks: [
      {
        id: 'receive',
        level: 1,
        get kind() {
          return readKind();
        },
        get text() {
          return readHeading();
        },
      },
    ],
  };

  try {
    await act(async () =>
      render(
        <DocumentSurface
          documentId={snapshot.documentId}
          createCommandId={() => 'title'}
          onBack={() => undefined}
          service={{ ...serviceStub(), get: async () => snapshot }}
        />,
      ),
    );
    await act(async () => vi.dynamicImportSettled());
    expect(host.querySelector('nav')?.textContent).toContain('接收流程');
    readHeading.mockClear();
    readKind.mockClear();
    setInput(host.querySelector<HTMLInputElement>('input[aria-label="文档名称"]')!, '录入记录');
    expect(host.textContent).toContain('有未保存修改');
    expect(readKind).not.toHaveBeenCalled();
    expect(readHeading).not.toHaveBeenCalled();
    setInput(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="标题内容"]')!, '新流程');
    expect(host.querySelector('nav')?.textContent).toContain('新流程');
  } finally {
    dispose();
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
    await act(async () => vi.dynamicImportSettled());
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
    await act(async () => vi.dynamicImportSettled());
    const field = host.querySelector<HTMLTextAreaElement>(
      '[data-document-block-id="check"] textarea',
    )!;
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
    await act(async () => vi.dynamicImportSettled());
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
