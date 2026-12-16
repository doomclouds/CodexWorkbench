import { expect, it } from 'vitest';
import { WorkNoteHint } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('announces the current selection instruction without moving focus', () => {
  const fixture = createControlFixture();
  const render = (instruction: string) =>
    fixture.render(
      <>
        <button type="button">备注</button>
        <WorkNoteHint>{instruction}</WorkNoteHint>
      </>,
    );

  try {
    render('点击或拖动选择网页内容，按 Esc 退出。');
    const trigger = fixture.host.querySelector('button')!;
    trigger.focus();
    const status = fixture.host.querySelector('[role="status"]')!;
    expect(status.textContent).toBe('点击或拖动选择网页内容，按 Esc 退出。');
    render('正在定位…');
    expect(fixture.host.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(status.textContent).toBe('正在定位…');
    expect(fixture.host.ownerDocument.activeElement).toBe(trigger);
  } finally {
    fixture.dispose();
  }
});
