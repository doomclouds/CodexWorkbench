import { expect, it, vi } from 'vitest';
import { NoteList } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('renders the NoteList public contract', () => {
  const fixture = createControlFixture();
  try {
    const onOpen = vi.fn();
    const entry = {
      id: 'n',
      avatar: '王',
      author: '王',
      timestamp: 0,
      resolved: false,
      text: '调整标题',
      onOpen,
    };
    const props = { entries: [entry], showResolved: false, onShowResolved: vi.fn() };
    fixture.render(<NoteList {...props} />);
    const button = fixture.host.querySelector<HTMLButtonElement>(
      '[aria-label="展开备注 · 调整标题"]',
    )!;
    button.click();
    expect(onOpen).toHaveBeenCalledOnce();
    fixture.render(<NoteList {...props} expandedId="n" details="已展开" />);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('备注讨论 · 王');
    fixture.render(<NoteList {...props} />);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('展开备注 · 调整标题');
  } finally {
    fixture.dispose();
  }
});
