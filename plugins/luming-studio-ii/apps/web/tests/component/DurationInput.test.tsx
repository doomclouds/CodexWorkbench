import { act, useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DurationInput, type DurationInputProps } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

let fixture: ReturnType<typeof createControlFixture>;
beforeEach(() => {
  fixture = createControlFixture();
});
afterEach(() => fixture.dispose());

function setup(readOnly = false) {
  const commit = vi.fn();
  const change = vi.fn();

  function Controlled() {
    const [draft, setDraft] = useState<DurationInputProps['draft']>();
    return (
      <DurationInput
        value={['05', '00']}
        draft={draft}
        readOnly={readOnly}
        onValueChange={(digits, source) => {
          setDraft(digits);
          change(digits, source);
        }}
        onCommit={commit}
      />
    );
  }

  fixture.render(<Controlled />);
  const [minutes, seconds] = fixture.host.querySelectorAll('input');
  if (!minutes || !seconds) {
    throw new Error('Duration fields missing');
  }

  return { minutes, seconds, commit, change };
}

function send(target: HTMLInputElement, event: Event) {
  act(() => {
    target.dispatchEvent(event);
  });
}

function paste(target: HTMLInputElement, value: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => value } });
  send(target, event);
}

test('normalizes pasted time, transfers focus and commits only when leaving both fields', () => {
  const { minutes, seconds, commit, change } = setup();
  act(() => minutes.focus());
  paste(minutes, '１２：０３');
  expect(change).toHaveBeenLastCalledWith(['12', '03'], 'time');
  expect(document.activeElement).toBe(seconds);
  expect(minutes.value).toBe('12');
  expect(seconds.value).toBe('03');
  send(seconds, new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(document.activeElement).toBe(minutes);
  expect(commit).not.toHaveBeenCalled();
  act(() => minutes.blur());
  expect(commit).toHaveBeenCalledOnce();
});

test('ignores composing Enter and accepts the finished input before a single commit', () => {
  const { minutes, commit, change } = setup();
  act(() => minutes.focus());
  send(minutes, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
  expect(commit).not.toHaveBeenCalled();
  send(minutes, new CompositionEvent('compositionend', { data: '３１', bubbles: true }));
  expect(change).toHaveBeenCalledWith(['31', '00'], 'digits');
  send(minutes, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(commit).toHaveBeenCalledOnce();
});

test('wraps the seconds, committing only on keyup', () => {
  const { seconds, commit } = setup();
  send(seconds, new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(seconds.value).toBe('59');
  expect(commit).not.toHaveBeenCalled();
  send(seconds, new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
  expect(commit).toHaveBeenCalledOnce();
});

test('leaves a read-only draft untouched on paste, keyboard, composition and blur', () => {
  const { minutes, commit, change } = setup(true);
  act(() => minutes.focus());
  paste(minutes, '01:10');
  send(minutes, new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  send(minutes, new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true }));
  send(minutes, new CompositionEvent('compositionend', { data: '３', bubbles: true }));
  act(() => minutes.blur());
  expect(change).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
});
