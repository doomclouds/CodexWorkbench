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
    const open = button('选择内容');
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
