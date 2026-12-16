import { expect, it, vi } from 'vitest';
import { WorkNoteComposer } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('keeps a one-row prompt and associates the target without a visible heading', () => {
  const fixture = createControlFixture();
  const onClose = vi.fn();
  const onCancel = vi.fn();
  const onSubmit = vi.fn();
  try {
    fixture.render(
      <WorkNoteComposer
        formless
        target={{
          label: '明细 · D8',
          excerpt: '2000',
          closeLabel: '关闭上下文',
          closeIcon: '×',
          onClose,
        }}
        label="修改指令"
        placeholder="输入修改要求…"
        submitLabel="附加到草稿"
        maximumLength={4000}
        submitIcon="↑"
        disabled={false}
        value="核对结余"
        onChange={vi.fn()}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />,
    );
    const input = fixture.host.querySelector('textarea')!;
    const description = input.getAttribute('aria-describedby')!;
    expect(input.rows).toBe(1);
    expect(input.title).toBe('明细 · D8\n2000');
    expect(document.getElementById(description)?.textContent).toContain('2000');
    const close = fixture.host.querySelector<HTMLButtonElement>('button[aria-label="关闭上下文"]')!;
    expect(close.title).toBe('收起并保留输入');
    close.click();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    const cancel = fixture.host.querySelector<HTMLButtonElement>('button[aria-label="取消"]')!;
    expect(cancel.title).toBe('取消并清空输入');
    cancel.click();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, shiftKey: true }),
    );
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onSubmit).toHaveBeenCalledOnce();
  } finally {
    fixture.dispose();
  }
});

it('keeps attachment and unavailable notices below the initial composer', () => {
  const fixture = createControlFixture();
  const change = vi.fn();
  try {
    fixture.render(
      <WorkNoteComposer
        label="批注内容"
        submitLabel="保存备注"
        maximumLength={4000}
        submitIcon="↑"
        attachment={{
          checked: false,
          label: '请求房主附加到 Codex',
          disabled: false,
          onChange: change,
        }}
        notice={<p role="status">请等待保存完成后再附加。</p>}
        disabled={false}
        submitDisabled
        value=""
        onChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(fixture.host.querySelector('textarea')?.placeholder).toBe('添加备注…');
    const submit = fixture.host.querySelector<HTMLButtonElement>('button[aria-label="保存备注"]')!;
    expect(submit.disabled).toBe(true);
    const checkbox = fixture.host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(
      submit.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    checkbox.click();
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    expect(fixture.host.querySelector('[role="status"]')?.textContent).toContain('请等待保存');
  } finally {
    fixture.dispose();
  }
});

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
