import { act } from 'react';
import { expect, test } from 'vitest';
import { WorkExport } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

test('offers an accessible icon-only trigger with a side popover', () => {
  const fixture = createControlFixture();
  try {
    fixture.render(
      <WorkExport iconOnly icon={<svg aria-hidden="true" />} title="交付核对原型" formats={[]} />,
    );
    const trigger = fixture.host.querySelector<HTMLButtonElement>('button[aria-label="分享"]')!;
    expect(trigger.title).toBe('分享');
    expect(trigger.textContent).toBe('');
    act(() => trigger.click());
    const panel = fixture.host.querySelector<HTMLElement>('[role="dialog"]');
    expect(panel?.dataset.placement).toBe('right');
    expect(panel?.dataset.arrow).toBe('true');
  } finally {
    fixture.dispose();
  }
});

test('opens at the share button, reports failures and retries the download', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent) === text,
    );
  let downloads = 0;
  try {
    fixture.render(
      <WorkExport
        title="通讯协议"
        formats={[
          {
            format: 'HTML 页面',
            extension: 'HTML',
            description: '下载 r1 的保存内容',
            downloadLabel: '下载 HTML',
            onDownload: async () => {
              downloads += 1;
              if (downloads === 1) {
                throw new Error('测试下载失败');
              }

              return '已发起下载';
            },
          },
        ]}
      />,
    );
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => button('分享')?.click());
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('下载 r1 的保存内容');
    expect(button('分享')?.getAttribute('aria-expanded')).toBe('true');
    expect(button('下载 HTML')?.querySelector('small')?.textContent).toBe('HTML');
    expect(button('下载 HTML')?.textContent).toContain('下载 r1 的保存内容');

    await act(async () => button('下载 HTML')?.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('测试下载失败');
    await act(async () => button('下载 HTML')?.click());
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toBe('已发起下载');

    expect(button('关闭分享')).toBeUndefined();
    await act(async () => button('分享')?.click());
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(button('分享')?.getAttribute('aria-expanded')).toBe('false');
  } finally {
    fixture.dispose();
  }
});

test('closing the popover aborts the active download and discards its late notice', async () => {
  const fixture = createControlFixture();
  const { host } = fixture;
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent) === text,
    );
  let receivedSignal: AbortSignal | undefined;
  let respond: (value: string) => void = () => undefined;
  try {
    fixture.render(
      <WorkExport
        title="通讯协议"
        formats={[
          {
            format: 'HTML 页面 (.html)',
            description: '下载 r1 的保存内容',
            downloadLabel: '下载 HTML',
            onDownload: (signal) => {
              receivedSignal = signal;
              return new Promise((resolve) => {
                respond = resolve;
              });
            },
          },
        ]}
      />,
    );
    await act(async () => button('分享')?.click());
    await act(async () => button('下载 HTML')?.click());
    expect(receivedSignal?.aborted).toBe(false);
    expect(button('下载 HTML')?.getAttribute('aria-busy')).toBe('true');

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(receivedSignal?.aborted).toBe(true);
    expect(document.activeElement).toBe(button('分享'));
    await act(async () => {
      button('分享')?.click();
      respond('旧下载已发起');
    });
    expect(host.textContent).not.toContain('旧下载已发起');
    expect(button('下载 HTML')?.hasAttribute('aria-busy')).toBe(false);
  } finally {
    fixture.dispose();
  }
});
