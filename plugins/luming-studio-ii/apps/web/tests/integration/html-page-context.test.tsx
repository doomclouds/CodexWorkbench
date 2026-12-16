import { act } from 'react';
import { expect, test } from 'vitest';
import type { HtmlPageService } from '../../src/data/html-pages/index.js';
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

test('Esc 收起 HTML 草稿并还焦，重开恢复原选区和输入，附加过程中不响应 Esc', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!;
  const overlay = () => host.querySelector<HTMLElement>('[aria-label^="点击或拖动框选内容"]');
  const field = () => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="修改要求"]');
  const attachments: unknown[] = [];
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
          service={service}
          onBack={() => undefined}
          onAttachContext={async (page, draft) => {
            attachments.push({ revision: page.revision, draft });
            await pending;
          }}
        />,
      ),
    );
    const preview = host.querySelector('iframe')!.contentWindow!;
    let locations = 0;
    preview.postMessage = (
      _message: unknown,
      _origin?: string | WindowPostMessageOptions,
      transfer?: Transferable[],
    ) => {
      locations++;
      const reply = transfer?.[0] as MessagePort | undefined;
      reply?.postMessage({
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
    };
    const trigger = button('备注');
    act(() => trigger.click());
    await act(async () => {
      overlay()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect.poll(field).toBeTruthy();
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
    act(() => trigger.click());
    expect(field()?.value).toBe('112121');
    expect(document.activeElement).toBe(field());
    expect(host.textContent).toContain('报名成功');
    expect(locations).toBe(1);
    act(() => button('附加到草稿').click());
    key(field()!, 'Escape');
    expect(field()?.disabled).toBe(true);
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
    expect(host.querySelector('iframe')).toBeTruthy();
    const open = button('备注');
    act(() => open?.click());
    expect(selection()).toBeTruthy();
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
  } finally {
    fixture.dispose();
  }
});
