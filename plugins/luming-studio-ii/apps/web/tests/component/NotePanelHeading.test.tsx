import { expect, it, vi } from 'vitest';
import { NotePanelHeading } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('renders the NotePanelHeading public contract', () => {
  const fixture = createControlFixture();
  try {
    const close = vi.fn();
    fixture.render(
      <NotePanelHeading title="所有备注" icon="气泡" closeIcon="关闭" onClose={close} />,
    );
    expect(fixture.host.querySelector('h2')?.textContent).toBe('所有备注');
    fixture.host.querySelector<HTMLButtonElement>('[aria-label="关闭所有备注"]')?.click();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    fixture.dispose();
  }
});
