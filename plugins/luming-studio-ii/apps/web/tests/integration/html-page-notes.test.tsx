import { act } from 'react';
import { expect, test } from 'vitest';
import { HtmlPageSurface } from '../../src/surfaces/html-page/index.js';
import type { HtmlPageService, HtmlPageNote } from '../../src/data/html-pages/index.js';
import { createControlFixture } from '../support/render-control.js';

function showModal(this: HTMLDialogElement) {
  this.open = true;
  this.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
}

function closeModal(this: HTMLDialogElement) {
  this.open = false;
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: closeModal, configurable: true },
  });
}

test('备注列表按创建时的版次显示目标，标记解决失败可重试，显式附加才写草稿', async () => {
  const fixture = createControlFixture();
  const attached: unknown[] = [];
  const draft = async (...args: unknown[]) => {
    attached.push(args[2]);
  };
  const inputs: string[] = [];
  const deletions: string[] = [];
  const note: HtmlPageNote = {
    noteId: 'note',
    pageId: 'p',
    revision: 2n,
    text: '修改成功提示',
    steps: '点击报名',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    createdAtMillis: 1n,
    resolved: false,
    viewportWidth: 390,
    viewportHeight: 720,
    targets: [{ tag: 'p', excerpt: '报名成功', nodeId: 'result', selector: 'p' }],
  };
  const unexpected = async () => {
    throw new Error('Unexpected call');
  };
  const service: HtmlPageService = {
    listNotes: async () => ({ notes: [note] }),
    getNote: async () => note,
    deleteNote: async (input) => {
      expect(input).toMatchObject({ pageId: 'p', noteId: 'note' });
      deletions.push(input.commandId);
      if (deletions.length === 1) {
        throw new Error('尚未确认删除');
      }
    },
    resolveNote: async (input) => {
      inputs.push(input.commandId);
      if (inputs.length === 1) {
        throw new Error('保存失败');
      }

      return { ...note, resolved: true };
    },
    create: unexpected,
    save: unexpected,
    manage: unexpected,
    listRevisions: unexpected,
    get: async () => ({
      entry: {
        pageId: 'p',
        title: '报名',
        pinned: false,
        canManage: true,
        updatedAtMillis: 1n,
        entryVersion: 0n,
      },
      revision: 3n,
      source: '<p>已报名</p>',
    }),
  };
  const click = async (name: string) => {
    const target = Array.from(document.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === name || b.textContent === name,
    );
    expect(target, name).toBeDefined();
    await act(async () => {
      target?.click();
    });
  };

  try {
    let command = 0;
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          service={service}
          pageId="p"
          onDraft={draft}
          createCommandId={() => String(++command)}
          onBack={() => {}}
        />,
      ),
    );
    await click('备注列表');
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label^="展开备注 · "]')?.click(),
    );
    expect(document.body.textContent).toContain('报名成功');
    expect(document.body.textContent).toContain('点击报名');
    await click('解决');
    expect(document.body.textContent).toContain('保存失败');
    await click('解决');
    expect(inputs).toEqual(['1', '1']);
    expect(attached).toHaveLength(0);
    await click('备注操作');
    await click('附加到 Codex 对话');
    expect(attached[0]).toMatchObject({ noteId: 'note', revision: 2n });
    await click('备注操作');
    await click('删除');
    await click('取消');
    expect(deletions).toEqual([]);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('备注操作');
    await click('备注操作');
    await click('删除');
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(document.querySelector('[aria-label="删除备注确认"]')).toBeNull();
    await click('备注操作');
    await click('删除');
    await click('确认删除');
    expect(document.body.textContent).toContain('尚未确认删除');
    await click('确认删除');
    expect(deletions).toEqual(['2', '2']);
    expect(document.querySelector('[aria-label="删除备注确认"]')).toBeNull();
    expect(document.body.textContent).toContain('备注已删除');
  } finally {
    fixture.dispose();
  }
});

test('新建备注可隐藏并恢复选区和文字，中文输入法与保存期间不会丢失草稿', async () => {
  const fixture = createControlFixture();
  let complete: (() => void) | undefined;
  const pending = new Promise<void>((resolve) => {
    complete = resolve;
  });
  let saves = 0;
  const unexpected = async () => {
    throw new Error('Unexpected call');
  };
  const service: HtmlPageService = {
    get: async () => ({
      entry: {
        pageId: 'p',
        title: '报名',
        updatedAtMillis: 1n,
        entryVersion: 0n,
        pinned: false,
        canManage: true,
      },
      revision: 1n,
      source: '<p>报名成功</p>',
    }),
    createNote: async (input) => {
      saves++;
      await pending;
      return { ...input, noteId: 'n', createdAtMillis: 1n, resolved: false };
    },
    create: unexpected,
    save: unexpected,
    manage: unexpected,
    listRevisions: unexpected,
  };
  const click = async (name: string) => {
    const el = [...document.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === name || b.textContent === name,
    );
    expect(el, name).toBeDefined();
    await act(async () => {
      el?.click();
    });
  };
  const input = () =>
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="备注内容"]');
  async function choose() {
    const picker = document.querySelector('[aria-label*="按 Enter 选择整个画面"]');
    expect(picker).toBeTruthy();
    await act(async () => {
      picker?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect.poll(input).toBeTruthy();
  }
  const key = async (key: string, isComposing = false) => {
    await act(async () => {
      input()?.dispatchEvent(
        new KeyboardEvent('keydown', { key, isComposing, bubbles: true, cancelable: true }),
      );
    });
  };

  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId="p"
          service={service}
          createCommandId={() => String(saves)}
          onBack={() => {}}
        />,
      ),
    );
    const frame = document.querySelector('iframe')?.contentWindow;
    if (!frame) {
      throw new Error('Missing preview');
    }

    let target = 'success';
    Object.defineProperty(frame, 'postMessage', {
      configurable: true,
      value: (_message: unknown, _origin: string, ports: MessagePort[]) => {
        ports[0]?.postMessage([
          {
            nodeId: target,
            tag: 'p',
            selector: '#' + target,
            excerpt: target,
            rect: { x: 0, y: 0, width: 1, height: 1 },
          },
        ]);
      },
    });
    await click('备注');
    await choose();
    const pin = document.querySelector('.html-note-point .html-note-draft-pin');
    expect(pin?.textContent).toBe('我');
    expect(pin?.parentElement?.getAttribute('aria-hidden')).toBe('true');
    const outside = async () => {
      await act(async () => {
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
    };
    await outside();
    expect(input()).toBeNull();
    target = 'updated';
    await choose();
    expect(document.querySelector('.work-note-composer-quote')?.textContent).toBe('updated');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        input(),
        '调整成功提示',
      );
      input()?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await key('Enter', true);
    expect(saves).toBe(0);
    await outside();
    expect(input()?.value).toBe('调整成功提示');
    await key('Escape');
    expect(input()).toBeNull();
    expect(document.activeElement?.className).toBe('html-note-overlay');
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(document.querySelector('.html-note-overlay')).toBeNull();
    await click('备注');
    target = 'other';
    await choose();
    expect(input()?.value).toBe('调整成功提示');
    expect(document.querySelector('.work-note-composer-quote')?.textContent).toBe('updated');
    expect(document.body.textContent).toContain('已有未发送的备注草稿');
    await click('关闭备注');
    expect(input()).toBeNull();
    target = 'updated';
    await choose();
    expect(input()?.value).toBe('调整成功提示');
    await key('Enter');
    expect(saves).toBe(1);
    await key('Escape');
    expect(input()?.value).toBe('调整成功提示');
    await act(async () => complete?.());
    expect(document.body.textContent).toContain('备注已保存');
    await click('关闭备注');
    await click('备注');
    expect(input()).toBeNull();
    await choose();
    expect(input()?.value).toBe('');
  } finally {
    fixture.dispose();
  }
});

test('同一元素的已解决备注不计入默认针点聚合', async () => {
  const fixture = createControlFixture();
  const target = { tag: 'p', excerpt: '欢迎', nodeId: 'welcome', selector: 'p' };
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const note: HtmlPageNote = {
    ...rect,
    noteId: 'open',
    pageId: 'p',
    revision: 2n,
    text: '需要修改',
    steps: '',
    viewportWidth: 390,
    viewportHeight: 720,
    createdAtMillis: 1n,
    resolved: false,
    targets: [target],
  };
  let finish: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const unexpected = async () => {
    throw new Error('Unexpected call');
  };
  const service: HtmlPageService = {
    get: async () => ({
      entry: {
        pageId: 'p',
        title: '页面',
        pinned: false,
        canManage: true,
        updatedAtMillis: 1n,
        entryVersion: 0n,
      },
      revision: 2n,
      source: '<p>欢迎</p>',
    }),
    listNotes: async () => {
      await gate;
      return { notes: [note, { ...note, noteId: 'solved', text: '已经解决', resolved: true }] };
    },
    create: unexpected,
    save: unexpected,
    manage: unexpected,
    listRevisions: unexpected,
  };

  try {
    await act(async () =>
      fixture.render(<HtmlPageSurface pageId="p" service={service} onBack={() => {}} />),
    );
    const frame = document.querySelector('iframe')?.contentWindow;
    if (!frame) {
      throw new Error('Missing preview');
    }

    Object.defineProperty(frame, 'postMessage', {
      configurable: true,
      value: (message: { groups?: unknown[] }, _origin: string, ports: MessagePort[]) => {
        if (message.groups) {
          ports[0]?.postMessage(message.groups.map(() => [{ ...target, rect }]));
        }
      },
    });
    await act(async () => finish?.());
    await expect
      .poll(() => Boolean(document.querySelector('[aria-label="备注 · 需要修改"]')))
      .toBe(true);
    expect(document.querySelector('[aria-label="2 条备注"]')).toBeNull();
    expect(document.querySelector('[aria-label="备注 · 已经解决"]')).toBeNull();
  } finally {
    fixture.dispose();
  }
});
