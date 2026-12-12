import { useState } from 'react';
import { DurationInput, type DurationInputProps } from '../../ui/base/index.js';
import { maxSeconds, minute, timerDigits, type Digits } from './timer-display.js';

function durationFrom(digits: Digits) {
  return Number(digits[0]) * minute + Number(digits[1]);
}

export function useTimerEntry(seconds: number, onDuration: (duration: number) => void) {
  const [draft, setDraft] = useState<Digits>();
  const [message, setMessage] = useState('');
  const value = timerDigits(seconds);

  function discard() {
    setDraft(undefined);
    setMessage('');
  }

  function finish(publish = true) {
    if (!draft) {
      return seconds;
    }

    const next = durationFrom(draft);
    if (next < 1 || next > maxSeconds) {
      setDraft(undefined);
      setMessage('计时时长至少为 1 秒。');
      return;
    }
    if (publish) {
      onDuration(next);
    }

    return next;
  }

  const input: DurationInputProps = {
    value,
    draft,
    onValueChange(next, source) {
      if (source === 'digits') {
        setMessage('');
      }

      setDraft(next);
    },
    onCommit(target) {
      if (target instanceof Element && target.closest('[data-timer-action]')) {
        return;
      }

      finish();
    },
  };

  return { digits: draft ?? value, input, draft, message, discard, finish };
}

export function TimerDigits({
  digits,
  ended,
  decorative,
}: {
  readonly digits: Digits;
  readonly ended?: boolean;
  readonly decorative?: boolean;
}) {
  return (
    <span
      className="whiteboard-shared-timer__digits"
      data-ended={ended || undefined}
      aria-hidden={decorative || undefined}
    >
      {digits[0]}
      <span>:</span>
      {digits[1]}
    </span>
  );
}

export function TimerEntry({
  entry,
  readOnly,
}: {
  readonly entry: ReturnType<typeof useTimerEntry>;
  readonly readOnly: boolean;
}) {
  return (
    <>
      <TimerDigits digits={entry.digits} decorative />
      <div className="whiteboard-shared-timer__duration" role="group" aria-label="计时时长">
        <DurationInput {...entry.input} readOnly={readOnly} collapseSelection />
      </div>
    </>
  );
}
