import { expect, it, vi } from 'vitest';
import { WorkNoteTools } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('passes the list trigger and exposes the open and unresolved state', () => {
  const fixture = createControlFixture();
  const onList = vi.fn();
  try {
    fixture.render(
      <WorkNoteTools
        annotationIcon="备注"
        listIcon="列表"
        open
        active={false}
        unresolved
        onList={onList}
      />,
    );
    const trigger = fixture.host.querySelector<HTMLButtonElement>('[aria-label="备注列表"]')!;
    trigger.click();
    expect(onList).toHaveBeenCalledWith(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(trigger.getAttribute('aria-description')).toBe('有未解决备注');
    expect(fixture.host.querySelector('button')?.disabled).toBe(true);
  } finally {
    fixture.dispose();
  }
});
