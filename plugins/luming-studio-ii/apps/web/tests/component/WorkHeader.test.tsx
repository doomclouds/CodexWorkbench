import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WorkHeader, type WorkHeaderProps } from '../../src/ui/base/index.js';

it('keeps the floating brand and groups on the board and integrates tools in other editors', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (floating: boolean) =>
    act(() =>
      root.render(
        <WorkHeader
          title="订单处理流程"
          floating={floating}
          onBack={floating ? undefined : vi.fn()}
          leading={!floating && <span>文档</span>}
          toolbar={!floating && <button type="button">插入</button>}
          actions={<button type="button">分享</button>}
        />,
      ),
    );

  try {
    render(true);
    const groups = host.querySelectorAll('[data-floating-group]');
    expect(groups).toHaveLength(2);
    expect(groups.item(0).querySelector('input')?.value).toBe('订单处理流程');
    expect(groups.item(1).textContent).toBe('分享');
    expect(groups.item(0).textContent).toBe('Studio订单处理流程');
    render(false);
    expect(host.querySelector('input')).toBe(groups.item(0).querySelector('input'));
    expect(host.querySelector('h1')?.getAttribute('aria-label')).toBe('订单处理流程');
    expect(host.querySelector('button[aria-label="返回工作台"]')).not.toBeNull();
    expect(host.querySelector('[data-work-toolbar]')?.textContent).toBe('插入');
    expect(host.textContent).toBe('文档订单处理流程插入分享');
    expect(host.querySelector('[data-floating-group]')).toBeNull();
    expect(host.textContent).not.toContain('Studio');
  } finally {
    act(() => root.unmount());
  }
});

it('reserves the toolbar region without rendering a second set of native controls', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    act(() => root.render(<WorkHeader title="项目收支明细" toolbarOverlay />));
    expect(host.querySelector('[data-work-toolbar]')?.childElementCount).toBe(0);
    expect(host.querySelector('header')?.dataset.toolbarOverlay).toBe('true');
  } finally {
    act(() => root.unmount());
  }
});

it('preserves action triggers and submits a composed title only once', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const editor: NonNullable<WorkHeaderProps['titleEditor']> = {
    draft: '新名称',
    saving: false,
    change: vi.fn(),
    submit: vi.fn(),
    discard: vi.fn(),
  };
  const opened = vi.fn();
  try {
    act(() =>
      root.render(
        <WorkHeader
          title="原名称"
          titleEditor={editor}
          actions={
            <button type="button" onClick={(event) => opened(event.currentTarget)}>
              历史
            </button>
          }
        />,
      ),
    );
    const field = host.querySelector('input')!;
    field.focus();
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    );
    expect(editor.submit).not.toHaveBeenCalled();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(editor.submit).toHaveBeenCalledExactlyOnceWith(true);
    field.focus();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(editor.discard).toHaveBeenCalledOnce();
    expect(editor.submit).toHaveBeenCalledOnce();
    const trigger = host.querySelector('button')!;
    trigger.click();
    expect(opened).toHaveBeenCalledWith(trigger);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
