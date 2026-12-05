import './WorkNoteComposer.css';
import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode, SyntheticEvent } from 'react';
import { Button } from '../Button/Button.js';
import { StatusText } from '../StatusText/StatusText.js';

export interface WorkNoteComposerProps {
  readonly target?: {
    label: string;
    excerpt?: string | undefined;
    closeIcon: ReactNode;
    onClose: () => void;
  };
  readonly notice?: ReactNode;
  readonly extra?: ReactNode;
  readonly submitIcon: ReactNode;
  readonly maximumLength: number;
  readonly submitDisabled?: boolean;
  readonly label: string;
  readonly submitLabel: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
  readonly onCancel?: (() => void) | undefined;
  readonly disabled: boolean;
  readonly cancelDisabled?: boolean;
  readonly focusOnMount?: boolean;
  readonly variant?: 'create' | 'reply' | 'edit';
  readonly resolved?: boolean;
  readonly attachment?:
    | undefined
    | {
        readonly checked: boolean;
        readonly label: string;
        readonly disabled: boolean;
        readonly onChange: (checked: boolean) => void;
      };
}

export function WorkNoteComposer({
  target,
  notice,
  extra,
  submitIcon,
  maximumLength,
  submitDisabled,
  label,
  submitLabel,
  value,
  onChange,
  onSubmit,
  onCancel,
  disabled,
  cancelDisabled = disabled,
  focusOnMount,
  variant = 'create',
  resolved = false,
  attachment,
}: WorkNoteComposerProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const length = value.trim().length;
  const tooLong = length > maximumLength;
  const ready = length > 0 && !tooLong && !disabled && !submitDisabled;
  const editing = variant === 'edit';
  const placeholder = variant === 'reply' && resolved ? '回复以重新打开…' : placeholders[variant];

  useLayoutEffect(() => {
    if (focusOnMount) {
      input.current?.focus({ preventScroll: true });
    }
  }, [focusOnMount]);

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) {
      onSubmit();
    }
  }

  function handleSubmitKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (editing && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!cancelDisabled) {
        onCancel?.();
      }

      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !editing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <>
      {target && (
        <>
          <div className="work-note-composer-target">
            <span title={target.label}>{target.label}</span>
            <button
              type="button"
              aria-label="关闭备注"
              disabled={disabled}
              onClick={target.onClose}
            >
              {target.closeIcon}
            </button>
          </div>
          {target.excerpt && (
            <blockquote className="work-note-composer-quote">{target.excerpt}</blockquote>
          )}
        </>
      )}
      {notice}
      <form className="work-note-composer" data-variant={variant} onSubmit={handleSubmit}>
        <textarea
          ref={input}
          aria-label={label}
          placeholder={placeholder}
          value={value}
          rows={composerRows[variant]}
          disabled={disabled}
          maxLength={maximumLength}
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={handleSubmitKey}
        />
        {extra}
        {tooLong && (
          <StatusText
            message={'备注内容最多 ' + maximumLength + ' 个字符。'}
            tone="error"
            announcement="assertive"
          />
        )}
        <div className="work-note-composer-footer">
          {attachment && (
            <label className="work-note-composer-attachment">
              <input
                type="checkbox"
                checked={attachment.checked}
                disabled={disabled || attachment.disabled}
                onChange={(event) => attachment.onChange(event.currentTarget.checked)}
              />
              {attachment.label}
            </label>
          )}
          {onCancel && (
            <Button label="取消" variant="ghost" onActivate={onCancel} disabled={cancelDisabled} />
          )}
          {editing ? (
            <Button label={submitLabel} variant="primary" type="submit" disabled={!ready} />
          ) : (
            <button
              type="submit"
              className="work-note-composer-submit"
              aria-label={submitLabel}
              title={submitLabel}
              disabled={!ready}
            >
              {submitIcon}
            </button>
          )}
        </div>
      </form>
    </>
  );
}

const placeholders = { create: '添加备注…', reply: '回复…', edit: '' };
const composerRows = { create: 2, reply: 1, edit: 3 };
