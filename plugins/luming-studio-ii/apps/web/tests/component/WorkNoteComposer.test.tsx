import { expect, it, vi } from 'vitest';
import { WorkNoteComposer } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('shows the chosen target and submits the current input without dismissing its owner', () => {
  const fixture = createControlFixture();
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  try {
    fixture.render(
      <WorkNoteComposer
        target={{ label: '按钮', excerpt: '报名', closeIcon: '×', onClose }}
        label="备注内容"
        submitLabel="保存备注"
        maximumLength={4000}
        submitIcon="↑"
        disabled={false}
        value="改文案"
        onChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    expect(fixture.host.querySelector('blockquote')?.textContent).toBe('报名');
    expect(fixture.host.querySelector('button[type="submit"]')?.getAttribute('aria-label')).toBe(
      '保存备注',
    );
    fixture.host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

it('renders a visible action label for draft attachments without changing submission', () => {
  const fixture = createControlFixture();
  const onSubmit = vi.fn();
  try {
    fixture.render(
      <WorkNoteComposer
        label="修改指令"
        submitLabel="附加到草稿"
        showSubmitLabel
        maximumLength={4000}
        submitIcon="↑"
        disabled={false}
        value="缩短标题"
        onChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    const submit = fixture.host.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submit?.textContent).toContain('附加到草稿');
    submit?.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  } finally {
    fixture.dispose();
  }
});
