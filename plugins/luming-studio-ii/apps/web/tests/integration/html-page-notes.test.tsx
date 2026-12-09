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
  let reads = 0;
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
    getNote: async () => ({ ...note, resolved: ++reads > 1 }),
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
    expect(attached[0]).toMatchObject({ noteId: 'note', revision: 2n, resolved: true });
    expect(reads).toBe(2);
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

test('查看原版在预览加载后定位，手动切换会取消迟到的原版请求', async () => {
  const fixture = createControlFixture();
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const note: HtmlPageNote = {
    ...rect,
    noteId: 'old-note',
    pageId: 'p',
    revision: 0n,
    text: '修改原版控件',
    steps: '',
    viewportWidth: 390,
    viewportHeight: 720,
    createdAtMillis: 1n,
    resolved: false,
    targets: [{ tag: 'p', excerpt: 'r0', nodeId: 'target', selector: 'p' }],
  };
  const otherNote = { ...note, noteId: 'other-note', text: '检查新版控件', revision: 1n };
  const snapshot = (revision: bigint) => ({
    entry: {
      pageId: 'p',
      title: '页面',
      pinned: false,
      canManage: false,
      updatedAtMillis: 1n,
      entryVersion: 0n,
    },
    revision,
    source: '<p>preview-r' + revision + '</p>',
  });
  const unexpected = async () => {
    throw new Error('Unexpected call');
  };
  let refresh: (() => void) | undefined;
  const requests: { signal: AbortSignal | undefined; reply: () => void; fail: () => void }[] = [];
  const service: HtmlPageService = {
    get: async ({ revision }, signal) =>
      revision === 0n
        ? new Promise((resolve, reject) => {
            requests.push({
              signal,
              reply: () => resolve(snapshot(0n)),
              fail: () => reject(new Error('原版读取失败')),
            });
          })
        : snapshot(revision ?? 1n),
    listNotes: async () => ({ notes: [note, otherNote] }),
    getNote: async ({ noteId }) => (noteId === note.noteId ? note : otherNote),
    listRevisions: async () => ({ revisions: [{ revision: 2n, updatedAtMillis: 2n }] }),
    create: unexpected,
    save: unexpected,
    manage: unexpected,
  };
  function findButton(name: string) {
    return Array.from(document.querySelectorAll('button')).find(
      (item) => item.getAttribute('aria-label') === name || item.textContent === name,
    );
  }
  async function click(name: string) {
    const button = findButton(name);
    expect(button, name).toBeDefined();
    await act(async () => button?.click());
  }
  const preview = () => document.querySelector('iframe');
  function delayOriginalLoad(event: Event) {
    if (event.target instanceof HTMLIFrameElement && event.target.srcdoc.includes('preview-r0')) {
      event.stopPropagation();
    }
  }

  document.addEventListener('load', delayOriginalLoad, true);
  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId="p"
          service={service}
          onBack={() => {}}
          watchChanges={(watch) => {
            refresh = watch;
          }}
        />,
      ),
    );
    await act(async () => refresh?.());
    await click('备注列表');
    await click('展开备注 · 修改原版控件');
    await click('备注操作');
    const actions = document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    expect(Array.from(actions, (action) => [action.textContent, action.disabled])).toEqual([
      ['查看原版', false],
    ]);
    await act(async () => actions[0]?.click());
    expect(findButton('展开备注 · 检查新版控件')?.disabled).toBe(true);
    expect(findButton('查看原版')?.disabled).toBe(true);
    expect(findButton('查看新版')?.disabled).toBe(false);
    await act(async () => requests[0]?.fail());
    expect(document.body.textContent).toContain('HTML 页面加载失败。');
    expect(document.body.textContent).toContain('来自 r0');
    expect(preview()?.srcdoc).toContain('preview-r1');
    expect(findButton('展开备注 · 检查新版控件')?.disabled).toBe(false);
    expect(findButton('查看原版')?.disabled).toBe(false);

    await click('查看原版');
    await click('查看新版');
    expect(requests[1]?.signal?.aborted).toBe(true);
    await act(async () => requests[1]?.reply());
    expect(preview()?.srcdoc).toContain('preview-r2');

    await click('备注列表');
    await click('查看原版');
    await act(async () => requests[2]?.reply());
    const frame = preview();
    expect(frame?.srcdoc).toContain('preview-r0');
    expect(findButton('展开备注 · 检查新版控件')?.disabled).toBe(true);

    if (!frame?.contentWindow) {
      throw new Error('Missing preview');
    }

    const reveal: boolean[] = [];
    Object.defineProperty(frame.contentWindow, 'postMessage', {
      value: (
        message: { groups?: unknown[]; reveal?: boolean },
        _origin: string,
        ports: MessagePort[],
      ) => {
        if (message.groups) {
          reveal.push(message.reveal === true);
          ports[0]?.postMessage(message.groups.map(() => rect));
        }
      },
    });
    document.removeEventListener('load', delayOriginalLoad, true);
    await act(async () => frame.dispatchEvent(new Event('load')));
    await expect.poll(() => reveal.includes(true)).toBe(true);
  } finally {
    document.removeEventListener('load', delayOriginalLoad, true);
    fixture.dispose();
  }
});

test('保留输入法与待发送草稿，新建后附加并连续解决两条备注', async () => {
  const fixture = createControlFixture();
  let complete: (() => void) | undefined;
  const pending = new Promise<void>((resolve) => {
    complete = resolve;
  });
  let saves = 0;
  let command = 0;
  let saved: HtmlPageNote;
  const resolved: string[] = [];
  const reads: string[] = [];
  const attachments: HtmlPageNote[] = [];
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
      saved = { ...input, noteId: 'n' + saves, createdAtMillis: 1n, resolved: false };
      return saved;
    },
    getNote: async ({ noteId }) => {
      reads.push(noteId);
      return saved;
    },
    resolveNote: async ({ noteId, commandId }) => {
      expect(noteId).toBe(saved.noteId);
      resolved.push(commandId);
      return { ...saved, resolved: true };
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
          createCommandId={() => String(++command)}
          onDraft={async (_page, _viewport, note) => {
            if (note) {
              attachments.push(note);
            }
          }}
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
        ports[0]?.postMessage({
          viewportWidth: 390,
          viewportHeight: 720,
          scroll: { x: 0, y: 0 },
          targets: [
            {
              nodeId: target,
              tag: 'p',
              selector: '#' + target,
              excerpt: target,
              rect: { x: 0, y: 0, width: 1, height: 1 },
            },
          ],
        });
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
    await act(async () => {
      document.querySelector<HTMLInputElement>('.work-note-composer-attachment input')?.click();
    });
    await key('Enter');
    expect(saves).toBe(1);
    await key('Escape');
    expect(input()?.value).toBe('调整成功提示');
    await act(async () => complete?.());
    expect(document.body.textContent).toContain('已附加到对话草稿');
    expect(reads).toEqual(['n1']);
    expect(attachments.map((note) => note.noteId)).toEqual(['n1']);
    await click('解决');
    await click('关闭备注');
    await click('备注');
    expect(input()).toBeNull();
    await choose();
    expect(input()?.value).toBe('');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        input(),
        '第二条备注',
      );
      input()?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('保存备注');
    await click('解决');
    expect(resolved).toEqual(['2', '4']);
  } finally {
    fixture.dispose();
  }
});

test('针点只聚合未解决备注，复制时回读并清理已删除的备注', async () => {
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
  let removed = false;
  let readAttempts = 0;
  let copies = 0;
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
      return {
        notes: removed
          ? []
          : [note, { ...note, noteId: 'solved', text: '已经解决', resolved: true }],
      };
    },
    getNote: async () => {
      readAttempts++;
      throw Object.assign(new Error('读取暂时失败'), { status: removed ? 404 : 503 });
    },
    create: unexpected,
    save: unexpected,
    manage: unexpected,
    listRevisions: unexpected,
  };

  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId="p"
          service={service}
          onBack={() => {}}
          draftMode="copy"
          onDraft={async () => {
            copies++;
          }}
        />,
      ),
    );
    const frame = document.querySelector('iframe')?.contentWindow;
    if (!frame) {
      throw new Error('Missing preview');
    }

    Object.defineProperty(frame, 'postMessage', {
      configurable: true,
      value: (message: { groups?: unknown[] }, _origin: string, ports: MessagePort[]) => {
        if (message.groups) {
          ports[0]?.postMessage(message.groups.map(() => rect));
        }
      },
    });
    await act(async () => finish?.());
    await expect
      .poll(() => Boolean(document.querySelector('[aria-label="备注 · 需要修改"]')))
      .toBe(true);
    expect(document.querySelector('[aria-label="2 条备注"]')).toBeNull();
    expect(document.querySelector('[aria-label="备注 · 已经解决"]')).toBeNull();
    const clickButton = async (selector: string) => {
      const button = document.querySelector<HTMLButtonElement>(selector);
      expect(button, selector).toBeTruthy();
      await act(async () => button?.click());
    };
    await clickButton('[aria-label="备注 · 需要修改"]');
    async function copyNote() {
      await clickButton('[aria-label="备注操作"]');
      const item = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
      ).find((button) => button.textContent === '复制修改指令');
      expect(item).toBeDefined();
      await act(async () => item?.click());
    }
    await copyNote();
    expect(document.body.textContent).toContain('读取暂时失败');
    expect(document.querySelector('[aria-label="备注 · 需要修改"]')).toBeTruthy();
    removed = true;
    await copyNote();
    expect(readAttempts).toBe(2);
    expect(copies).toBe(0);
    expect(document.querySelector('[aria-label="备注 · 需要修改"]')).toBeNull();
    expect(document.body.textContent).toContain('这条备注已删除。');
  } finally {
    fixture.dispose();
  }
});

test.each(['展开后迟到的 404', '附加前迟到的成功'])(
  '%s 不会关闭后来打开的备注或发送旧上下文',
  async (scenario) => {
    const fixture = createControlFixture();
    const note: HtmlPageNote = {
      noteId: 'old-note',
      pageId: 'p',
      revision: 0n,
      text: '旧备注',
      steps: '',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      viewportWidth: 390,
      viewportHeight: 720,
      createdAtMillis: 1n,
      resolved: false,
      targets: [],
    };
    const attaches = scenario === '附加前迟到的成功';
    let release: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let delayed = false;
    let sent = 0;
    let reads = 0;
    const unexpected = async () => {
      throw new Error('Unexpected call');
    };
    const service: HtmlPageService = {
      get: async () => ({
        entry: {
          pageId: 'p',
          title: '作品',
          pinned: false,
          canManage: true,
          updatedAtMillis: 1n,
          entryVersion: 1n,
        },
        revision: 1n,
        source: '<p>作品</p>',
      }),
      listNotes: async () => ({ notes: [note] }),
      getNote: async () => {
        if (attaches && reads++ === 0) {
          return note;
        }

        delayed = true;
        await pending;
        if (!attaches) {
          throw Object.assign(new Error('旧备注已删除'), { status: 404 });
        }

        return note;
      },
      createNote: unexpected,
      create: unexpected,
      save: unexpected,
      manage: unexpected,
      listRevisions: unexpected,
    };
    async function click(label: string) {
      const button = Array.from(document.querySelectorAll('button')).find(
        (item) => item.getAttribute('aria-label') === label || item.textContent === label,
      );
      expect(button, label).toBeDefined();
      await act(async () => button?.click());
    }
    try {
      await act(async () =>
        fixture.render(
          <HtmlPageSurface
            pageId="p"
            service={service}
            onBack={() => {}}
            createCommandId={() => 'command'}
            onDraft={async () => {
              sent++;
            }}
          />,
        ),
      );
      await click('备注列表');
      await click('展开备注 · 旧备注');
      if (attaches) {
        await click('备注操作');
        await click('附加到 Codex 对话');
      }
      expect(delayed).toBe(true);
      await click('备注');
      expect(document.querySelector('.html-note-overlay')).toBeTruthy();
      await act(async () => release());
      expect(document.querySelector('.html-note-overlay')).toBeTruthy();
      expect(document.body.textContent).not.toContain('这条备注已删除。');
      expect(sent).toBe(0);
    } finally {
      fixture.dispose();
    }
  },
);
