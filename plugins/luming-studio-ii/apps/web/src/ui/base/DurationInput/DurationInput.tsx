import { useRef } from 'react';
import type { ChangeEvent, ClipboardEvent, FocusEvent, KeyboardEvent, SyntheticEvent } from 'react';

type Digits = readonly [string, string];

export interface DurationInputProps {
  readonly value: Digits;
  readonly draft?: Digits;
  readonly readOnly?: boolean;
  readonly collapseSelection?: boolean;
  readonly onValueChange: (digits: Digits, source: 'digits' | 'time' | 'step' | 'field') => void;
  readonly onCommit: (nextFocus?: EventTarget | null) => void;
}

const minute = 60;

type Field = 0 | 1;

const fields = [0, 1] as const;

function digitPair(value: number) {
  return String(value).padStart(2, '0');
}

function withDigit(digits: Digits, field: Field, digit: string): Digits {
  return field === 0 ? [digit, digits[1]] : [digits[0], digit];
}

function readPastedTime(value: string): Digits | undefined {
  const match = /^\s*(\d{1,2})\s*[:.,]\s*([0-5]?\d)\s*$/u.exec(value);
  if (match) {
    return [digitPair(Number(match[1])), digitPair(Number(match[2]))];
  }
}

function adjacentField(field: Field): Field {
  return field === 0 ? 1 : 0;
}

function handleDigitSelect(event: SyntheticEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  if (input.selectionStart !== input.selectionEnd) {
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

function spinDigits(digits: Digits, field: Field, direction: number): Digits {
  const value = Number(digits[field]) + direction;
  if (field === 0) {
    const empty = value === 0 && Number(digits[1]) === 0;
    if (value < 0 || value > 99 || empty) {
      return digits;
    }

    return withDigit(digits, field, digitPair(value));
  }

  const next = (value + minute) % minute;
  const adjusted =
    next === 0 && Number(digits[0]) === 0 ? (next + direction + minute) % minute : next;

  return withDigit(digits, field, digitPair(adjusted));
}

export function DurationInput({
  value,
  draft,
  readOnly,
  collapseSelection,
  onValueChange,
  onCommit,
}: DurationInputProps) {
  const inputs = useRef<[HTMLInputElement | null, HTMLInputElement | null]>([null, null]);
  const firstDigit = useRef(true);
  const digits = draft ?? value;

  function finish(nextFocus?: EventTarget | null) {
    firstDigit.current = true;
    onCommit(nextFocus);
  }

  function focusField(field: Field) {
    inputs.current[field]?.focus();
  }

  function typeDigits(field: Field, source: string) {
    const value = source.normalize('NFKC');
    const pasted = readPastedTime(value);
    const separator = field === 0 && [':', '.', ','].includes(value);
    if (pasted || separator) {
      if (pasted) {
        onValueChange(pasted, 'time');
      }
      firstDigit.current = true;
      focusField(1);
      return;
    }

    if (!draft) {
      firstDigit.current = true;
    }

    let next = digits;
    let index = field;
    for (const digit of value.replace(/\D/gu, '')) {
      const start = firstDigit.current;
      const text = start ? `0${digit}` : next[index].slice(-1) + digit;
      const complete = !start || (index === 1 && digit > '5');
      next = withDigit(next, index, text);
      firstDigit.current = complete;
      if (complete) {
        index = 1;
      }
    }

    if (next !== digits) {
      onValueChange(next, 'digits');
      if (index !== field) {
        focusField(index);
      }
    }
  }

  function handleChange(field: Field, event: ChangeEvent<HTMLInputElement>) {
    const input = event.nativeEvent;
    if ('isComposing' in input && input.isComposing) {
      return;
    }

    const inputType = 'inputType' in input ? input.inputType : undefined;
    if (typeof inputType === 'string' && inputType.startsWith('delete')) {
      firstDigit.current = true;
      onValueChange(withDigit(digits, field, '00'), 'field');
      return;
    }
    if ('data' in input && typeof input.data === 'string') {
      typeDigits(field, input.data);
      return;
    }

    const value = event.currentTarget.value.normalize('NFKC');
    if (/[:.,]/u.test(value)) {
      typeDigits(field, value);
    } else if (/^\d{0,2}$/u.test(value)) {
      const maximum = field === 0 ? 99 : 59;
      onValueChange(withDigit(digits, field, digitPair(Math.min(maximum, Number(value)))), 'field');
      firstDigit.current = true;
    }
  }

  function handleKeyDown(field: Field, event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    const { key } = event;
    if (key === 'Enter') {
      event.preventDefault();
      finish();
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      firstDigit.current = true;
      const next = spinDigits(digits, field, key === 'ArrowUp' ? 1 : -1);
      if (next !== digits) {
        onValueChange(next, 'step');
      }
      return;
    }

    const otherField =
      field === 0 ? ['ArrowRight', ':', '.', ','].includes(key) : key === 'ArrowLeft';

    if (otherField) {
      event.preventDefault();
      focusField(adjacentField(field));
    }
  }

  function handleBlur(field: Field, event: FocusEvent<HTMLInputElement>) {
    const target = event.relatedTarget;
    if (target !== inputs.current[adjacentField(field)]) {
      finish(target);
    }
  }

  function handlePaste(field: Field, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    typeDigits(field, event.clipboardData.getData('text'));
  }

  function restartDigits() {
    firstDigit.current = true;
  }

  return (
    <>
      {fields.map((field) => (
        <input
          key={field}
          readOnly={readOnly}
          ref={(node) => {
            inputs.current[field] = node;
          }}
          type="text"
          role="spinbutton"
          aria-label={field === 0 ? '计时分钟' : '计时秒数'}
          aria-valuemin={0}
          aria-valuemax={field === 0 ? 99 : 59}
          aria-valuenow={Number(digits[field])}
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          value={digits[field]}
          onChange={readOnly ? undefined : (event) => handleChange(field, event)}
          onCompositionEnd={readOnly ? undefined : (event) => typeDigits(field, event.data)}
          onPaste={readOnly ? undefined : (event) => handlePaste(field, event)}
          onKeyDown={readOnly ? undefined : (event) => handleKeyDown(field, event)}
          onKeyUp={(event) => {
            if (!readOnly && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
              finish();
            }
          }}
          onFocus={restartDigits}
          onPointerDown={restartDigits}
          onSelect={collapseSelection ? handleDigitSelect : undefined}
          onBlur={readOnly ? undefined : (event) => handleBlur(field, event)}
        />
      ))}
    </>
  );
}
