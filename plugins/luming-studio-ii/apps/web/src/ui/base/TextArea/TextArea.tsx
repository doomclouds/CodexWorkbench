import { useImperativeHandle, useRef, type Ref } from 'react';

import { Field } from '../Field/Field.js';
import { enabledTextControl } from '../internal/text-control.js';
import '../internal/field-controls.css';

export interface TextAreaHandle {
  focus(): void;
  select(): void;
}

export interface TextAreaProps {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder?: string;
  id?: string;
  name?: string;
  description?: string;
  error?: string;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  rows?: number;
  spellCheck?: boolean;
  ref?: Ref<TextAreaHandle>;
}

export function TextArea({ rows, spellCheck, ref, onValueChange, ...field }: TextAreaProps) {
  const area = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => enabledTextControl(area.current)?.focus(),
      select: () => enabledTextControl(area.current)?.select(),
    }),
    [],
  );

  return (
    <Field {...field}>
      {(binding) => (
        <textarea
          ref={area}
          className="studio-ui-text-area"
          id={binding.id}
          name={field.name}
          value={field.value}
          placeholder={field.placeholder}
          required={binding.required}
          readOnly={field.readOnly}
          disabled={field.disabled}
          rows={rows}
          spellCheck={spellCheck}
          aria-describedby={binding.describedBy}
          aria-invalid={binding.invalid}
          onChange={(event) => onValueChange(event.currentTarget.value)}
        />
      )}
    </Field>
  );
}
