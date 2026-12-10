import { expect, it, vi } from 'vitest';
import { Button, WorkHeaderNotice } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('announces the preview state and exposes the return action', () => {
  const fixture = createControlFixture();
  const returnToLatest = vi.fn();
  try {
    fixture.render(
      <WorkHeaderNotice>
        历史版 · 只读
        <Button label="返回最新版" onActivate={returnToLatest} />
      </WorkHeaderNotice>,
    );
    const notice = fixture.host.querySelector('[role="status"]');
    expect(notice?.textContent).toContain('历史版 · 只读');
    notice?.querySelector('button')?.click();
    expect(returnToLatest).toHaveBeenCalledOnce();
  } finally {
    fixture.dispose();
  }
});
