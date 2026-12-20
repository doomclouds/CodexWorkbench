import {
  useId,
  useImperativeHandle,
  useRef,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { ChevronDown, LoaderCircle } from 'lucide-react';

export interface FocusHandle {
  focus(): void;
  isFocused(): boolean;
}

function isControlFocused(control: HTMLElement | null): boolean {
  return (
    control !== null &&
    control.ownerDocument.activeElement === control &&
    control.ownerDocument.hasFocus()
  );
}

export interface TextControlHandle extends FocusHandle {
  select(): void;
}

export interface ButtonProps {
  label: string;
  icon?: ReactNode;
  iconOnly?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'ink';
  tone?: 'danger';
  disabled?: boolean;
  busy?: boolean;
  retainFocusWhileBusy?: boolean;
  type?: 'button' | 'submit' | 'reset';
  onActivate?: (event: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  ref?: Ref<FocusHandle>;
  autoFocus?: boolean;
  pressed?: boolean;
  expanded?: boolean;
}

export function Button({
  label,
  icon,
  iconOnly = false,
  variant = 'secondary',
  tone,
  disabled = false,
  busy = false,
  retainFocusWhileBusy = false,
  type = 'button',
  onActivate,
  className = '',
  ref,
  autoFocus,
  pressed,
  expanded,
}: ButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => button.current?.focus(),
      isFocused: () => isControlFocused(button.current),
    }),
    [],
  );

  return (
    <button
      ref={button}
      type={type}
      className={'teams-ui-button ' + className}
      data-variant={variant}
      data-tone={tone}
      data-icon-only={iconOnly || undefined}
      aria-label={iconOnly ? label : undefined}
      aria-pressed={pressed}
      aria-expanded={expanded}
      title={iconOnly ? label : undefined}
      disabled={disabled || (busy && !retainFocusWhileBusy)}
      aria-disabled={(busy && retainFocusWhileBusy) || undefined}
      aria-busy={busy || undefined}
      autoFocus={autoFocus}
      onClick={(event) => {
        if (disabled || busy) {
          event.preventDefault();
          return;
        }
        onActivate?.(event);
      }}
    >
      {busy && <LoaderCircle className="teams-ui-icon teams-ui-spinner" aria-hidden="true" />}
      {!busy && icon != null && (
        <span className="teams-ui-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {!iconOnly && label}
    </button>
  );
}

interface FieldProps {
  label: string;
  id?: string;
  description?: string;
  error?: string;
  required?: boolean;
  className?: string;
}

interface FieldBinding {
  id: string;
  describedBy?: string;
  invalid: boolean;
}

function Field({
  label,
  className = '',
  id,
  description,
  error,
  required,
  children,
}: FieldProps & { children: (binding: FieldBinding) => ReactNode }) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = controlId + '-description';
  const errorId = controlId + '-error';
  const describedBy = [description && descriptionId, error && errorId].filter(Boolean).join(' ');

  return (
    <div className={'teams-ui-field ' + className}>
      <label className="teams-ui-field__label" htmlFor={controlId}>
        {label}
        {required && (
          <span className="teams-ui-field__required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div className="teams-ui-field__content">
        {children({
          id: controlId,
          describedBy: describedBy || undefined,
          invalid: Boolean(error),
        })}
        {description && (
          <p className="teams-ui-field__description" id={descriptionId}>
            {description}
          </p>
        )}
        {error && (
          <p className="teams-ui-field__error" role="alert" id={errorId}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

interface TextProps extends FieldProps {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  name?: string;
  ref?: Ref<TextControlHandle>;
}

export interface TextFieldProps extends TextProps {
  type?: 'text' | 'search' | 'number' | 'password' | 'url';
  min?: string | number;
  max?: string | number;
  step?: string | number;
}

export function TextField({
  type = 'text',
  ref,
  onValueChange,
  min,
  max,
  step,
  ...field
}: TextFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => input.current?.focus(),
      isFocused: () => isControlFocused(input.current),
      select: () => input.current?.select(),
    }),
    [],
  );

  return (
    <Field {...field}>
      {({ id, describedBy, invalid }) => (
        <input
          ref={input}
          className="teams-ui-input"
          id={id}
          name={field.name}
          type={type}
          value={field.value}
          placeholder={field.placeholder}
          min={min}
          max={max}
          step={step}
          required={field.required}
          disabled={field.disabled}
          readOnly={field.readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onValueChange(event.currentTarget.value)}
        />
      )}
    </Field>
  );
}

export interface TextAreaProps extends TextProps {
  rows?: number;
}

export function TextArea({ rows = 4, ref, onValueChange, ...field }: TextAreaProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => input.current?.focus(),
      isFocused: () => isControlFocused(input.current),
      select: () => input.current?.select(),
    }),
    [],
  );

  return (
    <Field {...field}>
      {({ id, describedBy, invalid }) => (
        <textarea
          ref={input}
          className="teams-ui-input teams-ui-textarea"
          id={id}
          name={field.name}
          value={field.value}
          placeholder={field.placeholder}
          rows={rows}
          required={field.required}
          disabled={field.disabled}
          readOnly={field.readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onValueChange(event.currentTarget.value)}
        />
      )}
    </Field>
  );
}

export interface SelectOption {
  channel?: string;
  id: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends FieldProps {
  value: string;
  unlistedLabel?: string;
  options: readonly SelectOption[];
  onValueChange: (id: string) => void;
  disabled?: boolean;
  busy?: boolean;
  placeholder?: string;
  ref?: Ref<FocusHandle>;
}

export function Select({
  options,
  value,
  unlistedLabel,
  disabled,
  busy = false,
  placeholder = '请选择',
  onValueChange,
  ref,
  ...field
}: SelectProps) {
  const select = useRef<HTMLSelectElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => select.current?.focus(),
      isFocused: () => isControlFocused(select.current),
    }),
    [],
  );
  const available = options.some((option) => option.id === value);
  const groups = Map.groupBy(options, (option) => option.channel);
  const renderOption = (option: SelectOption) => (
    <option key={option.id} value={option.id} disabled={busy || option.disabled}>
      {option.label}
    </option>
  );

  return (
    <Field {...field}>
      {({ id, describedBy, invalid }) => (
        <div className="teams-ui-select">
          <select
            ref={select}
            id={id}
            className="teams-ui-input"
            value={value}
            required={field.required}
            disabled={disabled}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              if (!busy) {
                onValueChange(event.currentTarget.value);
              }
            }}
            onPointerDown={(event) => {
              if (busy) {
                event.preventDefault();
              }
            }}
            onKeyDown={(event) => {
              if (busy && event.key !== 'Tab' && event.key !== 'Escape') {
                event.preventDefault();
              }
            }}
          >
            {!available && (
              <option value={value} disabled hidden>
                {unlistedLabel ?? (value || placeholder)}
              </option>
            )}
            {Array.from(groups, ([channel, items]) =>
              channel ? (
                <optgroup key={channel} label={channel}>
                  {items.map(renderOption)}
                </optgroup>
              ) : (
                items.map(renderOption)
              ),
            )}
          </select>
          <ChevronDown aria-hidden="true" className="teams-ui-select__indicator" />
        </div>
      )}
    </Field>
  );
}

export interface CheckboxProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({
  label,
  checked,
  onCheckedChange,
  disabled,
  className = '',
}: CheckboxProps) {
  return (
    <label className={'teams-ui-checkbox ' + className}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.currentTarget.checked)}
      />
      {label}
    </label>
  );
}

export interface StatusTextProps {
  tone?: 'muted' | 'success' | 'warning' | 'danger' | 'link';
  children: ReactNode;
  className?: string;
}

export function StatusText({ tone = 'muted', children, className = '' }: StatusTextProps) {
  return (
    <span className={'teams-ui-status ' + className} data-tone={tone}>
      {children}
    </span>
  );
}
