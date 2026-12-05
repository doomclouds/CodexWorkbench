import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WorkHeader, type WorkHeaderProps } from '../../src/ui/base/index.js';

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
