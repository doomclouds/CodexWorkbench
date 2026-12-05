import { expect, it } from 'vitest';
import { NoteMessageHeader } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

it('renders the NoteMessageHeader public contract', () => {
  const fixture = createControlFixture();
  try {
    fixture.render(
      <NoteMessageHeader avatar="人" author="王" timestamp={0}>
        操作
      </NoteMessageHeader>,
    );
    expect(fixture.host.textContent).toContain('王');
    expect(fixture.host.textContent).toContain('操作');
    expect(fixture.host.querySelector('time')?.dateTime).toBe(new Date(0).toISOString());
  } finally {
    fixture.dispose();
  }
});
