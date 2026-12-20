import { act } from 'react';
import { expect, test } from 'vitest';
import type { HtmlPageService, HtmlPageSnapshot } from '../../src/data/html-pages/index.js';
import { HtmlPageSurface } from '../../src/surfaces/html-page/index.js';
import { createControlFixture } from '../support/render-control.js';

const pageId = 'prototype-page';
const unavailable = async () => {
  throw new Error('Unexpected write');
};
const service: HtmlPageService = {
  create: unavailable,
  save: unavailable,
  manage: unavailable,
  listRevisions: unavailable,
  async get() {
    return {
      entry: {
        pageId,
        title: '报名页面',
        updatedAtMillis: 0n,
        entryVersion: 0n,
        pinned: false,
        canManage: true,
      },
      revision: 3n,
      source: '<p id="status">报名成功</p>',
    };
  },
};

function frameReplies(host: HTMLElement, response: unknown) {
  let count = 0;
  let pending: Promise<void> | undefined;
  host.querySelector('iframe')!.contentWindow!.postMessage = (
    _message: unknown,
    _origin?: string | WindowPostMessageOptions,
    transfer?: Transferable[],
  ) => {
    count++;
    const reply = transfer?.[0] as MessagePort;
    pending = new Promise<void>((resolve) => {
      reply.addEventListener('close', () => resolve(), { once: true });
    });
    reply.postMessage(response);
  };

  async function settle() {
    while (pending) {
      const current = pending;
      pending = undefined;
      await act(() => current);
    }
  }
  return { callCount: () => count, settle };
}

test('Esc 收起 HTML 草稿并还焦，重开恢复原选区和输入，附加过程中不响应 Esc', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!;
  const overlay = () => host.querySelector<HTMLElement>('[aria-label^="点击或拖动框选内容"]');
  const field = () => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="修改要求"]');
  const attachments: unknown[] = [];
  const exported: bigint[] = [];
  let notify: (() => void) | undefined;
  let latest = 3n;
  const watchedService: HtmlPageService = {
    ...service,
    async listRevisions() {
      return { revisions: [{ revision: latest, updatedAtMillis: 1n }] };
    },
    async exportHtml({ revision }) {
      exported.push(revision);
      return { filename: '报名页面.html', mimeType: 'text/html', content: new Uint8Array() };
    },
  };
  let confirm!: () => void;
  const pending = new Promise<void>((resolve) => {
    confirm = resolve;
  });
  const key = (element: Element, value: string, isComposing = false) => {
    act(() => {
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: value, bubbles: true, isComposing }),
      );
    });
  };

  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId={pageId}
          service={watchedService}
          onBack={() => undefined}
          watchChanges={(onChange) => {
            notify = onChange;
          }}
          download={() => undefined}
          onAttachContext={async (page, draft) => {
            attachments.push({ revision: page.revision, draft });
            await pending;
          }}
        />,
      ),
    );
    const replies = frameReplies(host, {
      targets: [
        {
          tag: 'p',
          nodeId: 'status',
          selector: '#status',
          excerpt: '报名成功',
          rect: { x: 0, y: 0, width: 0.2, height: 0.1 },
        },
      ],
      viewportWidth: 960,
      viewportHeight: 600,
      scroll: { x: 0, y: 80 },
    });
    const trigger = button('备注');
    act(() => trigger.click());
    await act(async () => {
      overlay()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await replies.settle();
    expect(field()).toBeTruthy();
    const initial = field()!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        initial,
        '112121',
      );
      initial.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    key(initial, 'Escape', true);
    expect(field()).toBe(initial);
    key(initial, 'Escape');
    expect(overlay()).toBeNull();
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-pressed')).toBe('false');
    expect(attachments).toHaveLength(0);

    latest = 4n;
    await act(async () => notify?.());
    expect(host.textContent).toContain('有新版本');
    expect(host.textContent).toContain('清除本版备注草稿');
    const share = [...host.querySelectorAll('button')].find((b) => b.textContent === '分享')!;
    act(() => share.click());
    expect(host.textContent).toContain('正在查看 r3，已有更新版本');
    await act(async () => button('下载 HTML').click());
    expect(exported).toEqual([3n]);
    act(() => share.click());

    act(() => trigger.click());
    expect(field()?.value).toBe('112121');
    expect(document.activeElement).toBe(field());
    expect(host.textContent).toContain('报名成功');
    await replies.settle();
    expect(button('附加到草稿').disabled).toBe(false);
    expect(replies.callCount()).toBe(2);
    act(() => button('附加到草稿').click());
    key(field()!, 'Escape');
    expect(field()?.disabled).toBe(true);
    expect(
      [...host.querySelectorAll('button')].find((item) => item.textContent === '查看新版')
        ?.disabled,
    ).toBe(true);
    await replies.settle();
    await act(async () => confirm());
    expect(attachments).toMatchObject([
      {
        revision: 3n,
        draft: { text: '112121', targets: [{ selector: '#status' }], scroll: { x: 0, y: 80 } },
      },
    ]);
    expect(overlay()).toBeNull();
    act(() => trigger.click());
    expect(overlay()).toBeTruthy();
    expect(field()).toBeNull();
  } finally {
    fixture.dispose();
  }
});

function mockLocation(host: HTMLElement) {
  const response = {
    targets: [
      {
        tag: 'p',
        nodeId: 'order-A',
        selector: '[data-studio-id="order-A"]',
        excerpt: '订单 A',
        rect: { x: 0, y: 0, width: 0.2, height: 0.1 },
      },
    ],
    viewportWidth: 960,
    viewportHeight: 600,
    scroll: { x: 0, y: 0 },
  };

  return { response, ...frameReplies(host, response) };
}

function noteControls(host: HTMLElement) {
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find(
      (item) => item.getAttribute('aria-label') === label || item.textContent === label,
    )!;
  const overlay = () => host.querySelector<HTMLDivElement>('[aria-label^="点击或拖动框选内容"]')!;
  const field = () => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="修改要求"]')!;
  const text = '修改订单 A';
  function fill() {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        field(),
        text,
      );
      field().dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
  }
  function chooseArea() {
    act(() => {
      overlay().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
  }
  function chooseElement() {
    const target = overlay();
    target.getBoundingClientRect = () => new DOMRect(0, 0, 960, 600);
    target.setPointerCapture = () => undefined;
    act(() => {
      for (const event of ['pointerdown', 'pointerup']) {
        target.dispatchEvent(
          new PointerEvent(event, {
            bubbles: true,
            isPrimary: true,
            pointerId: 1,
            button: 0,
            clientX: 30,
            clientY: 30,
          }),
        );
      }
    });
  }
  return { button, field, text, fill, chooseArea, chooseElement };
}

test('点选后 DOM 被另一业务对象复用时保留草稿并拒绝附加', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const note = noteControls(host);
  const attachments: unknown[] = [];
  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId={pageId}
          service={service}
          onBack={() => undefined}
          onAttachContext={async (page, draft) => {
            attachments.push({ page, draft });
          }}
        />,
      ),
    );
    const { response, callCount, settle } = mockLocation(host);
    act(() => note.button('备注').click());
    note.chooseElement();
    await settle();
    expect(note.field()).toBeTruthy();
    expect(callCount()).toBeGreaterThanOrEqual(2);
    note.fill();
    response.targets[0] = {
      ...response.targets[0]!,
      nodeId: 'order-B',
      selector: '[data-studio-id="order-B"]',
      excerpt: '订单 B',
    };
    act(() => note.button('附加到草稿').click());
    await settle();
    expect(host.textContent).toContain('原选区已无法确定');
    expect(attachments).toHaveLength(0);
    expect(note.field().value).toBe(note.text);
    expect(note.button('附加到草稿').disabled).toBe(true);
    expect(host.querySelector('.html-context-target')).toBeNull();
    expect(host.textContent).toContain('订单 A');
    act(() => note.button('重新选择').click());
    note.chooseElement();
    await settle();
    expect(note.field()).toBeTruthy();
    expect(note.field().value).toBe(note.text);
    act(() => note.button('附加到草稿').click());
    await settle();
    expect(attachments).toHaveLength(1);
    expect(attachments).toMatchObject([
      { draft: { text: note.text, targets: [{ nodeId: 'order-B' }] } },
    ]);
  } finally {
    fixture.dispose();
  }
});

test.each(['scroll', 'content'] as const)('区域重开后 %s 改变时必须重选', async (change) => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const note = noteControls(host);
  const attachments: unknown[] = [];
  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface
          pageId={pageId}
          service={service}
          onBack={() => undefined}
          onAttachContext={async (page, draft) => {
            attachments.push({ page, draft });
          }}
        />,
      ),
    );
    const { response, settle } = mockLocation(host);
    act(() => note.button('备注').click());
    note.chooseArea();
    await settle();
    expect(note.field()).toBeTruthy();
    note.fill();
    act(() => note.button('备注').click());
    if (change === 'scroll') {
      response.scroll.y = 200;
    } else {
      response.targets[0]!.excerpt = '订单 B';
    }
    act(() => note.button('备注').click());
    await settle();
    expect(host.textContent).toContain('原选区已无法确定');
    expect(note.field().value).toBe(note.text);
    expect(note.button('附加到草稿').disabled).toBe(true);
    expect(note.button('重新选择')).toBeTruthy();
    expect(host.querySelector('.html-context-target')).toBeNull();
    expect(attachments).toHaveLength(0);
  } finally {
    fixture.dispose();
  }
});

test.each(['success', 'failure'] as const)(
  '版本读取未完成时禁止附加旧版草稿（%s）',
  async (result) => {
    const fixture = createControlFixture();
    const { host } = fixture;
    const note = noteControls(host);
    const attachments: unknown[] = [];
    let resolveVersion!: (page: HtmlPageSnapshot) => void;
    let rejectVersion!: (error: Error) => void;
    const next = new Promise<HtmlPageSnapshot>((resolve, reject) => {
      resolveVersion = resolve;
      rejectVersion = reject;
    });
    const watched: HtmlPageService = {
      ...service,
      get: (input) => (input.revision === 4n ? next : service.get(input)),
      listRevisions: async () => ({ revisions: [{ revision: 4n, updatedAtMillis: 1n }] }),
    };

    try {
      let notify!: () => void;
      await act(async () =>
        fixture.render(
          <HtmlPageSurface
            pageId={pageId}
            service={watched}
            onBack={() => undefined}
            onAttachContext={async (page, draft) => {
              attachments.push({ page, draft });
            }}
            watchChanges={(onChange) => {
              notify = onChange;
            }}
          />,
        ),
      );
      const { settle } = mockLocation(host);
      await act(async () => notify());
      act(() => note.button('备注').click());
      note.chooseArea();
      await settle();
      expect(note.field()).toBeTruthy();
      note.fill();
      act(() => note.button('查看新版').click());
      expect(note.button('附加到草稿').disabled).toBe(true);
      expect(note.field().value).toBe(note.text);
      act(() => note.button('附加到草稿').click());
      expect(attachments).toHaveLength(0);
      if (result === 'success') {
        const previous = await service.get({ pageId });
        await act(async () =>
          resolveVersion({ ...previous, revision: 4n, source: '<p>新版本</p>' }),
        );
        expect(note.field()).toBeNull();
        expect(host.querySelector('iframe')?.srcdoc).toContain('新版本');
        expect(attachments).toHaveLength(0);
        return;
      }

      await act(async () => rejectVersion(new Error('暂时无法读取版本')));
      expect(note.field().value).toBe(note.text);
      expect(note.button('附加到草稿').disabled).toBe(false);
      act(() => note.button('附加到草稿').click());
      await settle();
      expect(attachments).toHaveLength(1);
      expect(attachments).toMatchObject([{ page: { revision: 3n }, draft: { text: note.text } }]);
    } finally {
      fixture.dispose();
    }
  },
);

test('opens the standalone page selector without a stored note list and restores focus on cancel', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]');
  const selection = () => host.querySelector('[aria-label^="点击或拖动框选内容"]');
  try {
    await act(async () =>
      fixture.render(
        <HtmlPageSurface pageId={pageId} service={service} onBack={() => undefined} />,
      ),
    );
    expect(button('备注列表')).toBeNull();
    const preview = host.querySelector('iframe')!;
    expect(preview).toBeTruthy();
    const open = button('备注');
    act(() => open?.click());
    expect(selection()).toBeTruthy();
    expect(preview.hasAttribute('inert')).toBe(true);
    expect(preview.tabIndex).toBe(-1);
    expect(open?.getAttribute('aria-pressed')).toBe('true');
    act(() => open?.click());
    expect(selection()).toBeNull();

    act(() => open?.click());
    const overlay = selection();
    expect(document.activeElement).toBe(overlay);
    act(() => {
      overlay?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(selection()).toBeNull();
    expect(open?.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(open);
    expect(preview.hasAttribute('inert')).toBe(false);

    act(() => open?.click());
    const history = button('版本历史')!;
    history.focus();
    act(() => {
      history.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(selection()).toBeNull();
    expect(document.activeElement).toBe(open);
    expect(preview.hasAttribute('inert')).toBe(false);

    act(() => open?.click());
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(selection()).toBeNull();
    expect(document.activeElement).toBe(open);
  } finally {
    fixture.dispose();
  }
});
