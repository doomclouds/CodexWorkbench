import { normalizeSectionTitle } from '@codexworkbench/luming-studio-ii-whiteboard-shared/section-title';
import { useRef, useState, type SubmitEvent } from 'react';
import { Button, Dialog, TextField, type TextFieldHandle } from '../../ui/base/index.js';

interface BoardSectionNameDialogProps {
  readonly canSubmit: boolean;
  readonly onConfirm: (title: string) => void;
  readonly onClose: () => void;
  readonly onRestoreFocus: () => void;
}

export function BoardSectionNameDialog({
  canSubmit,
  onConfirm,
  onClose,
  onRestoreFocus,
}: BoardSectionNameDialogProps) {
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const input = useRef<TextFieldHandle>(null);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = normalizeSectionTitle(name);
    if (!title) {
      setInvalid(true);
      input.current?.focus();
      return;
    }

    if (canSubmit) {
      onConfirm(title);
    }
  }

  function handleNameChange(value: string) {
    setName(value);
    if (normalizeSectionTitle(value)) {
      setInvalid(false);
    }
  }

  return (
    <Dialog
      open
      title="创建分区"
      closeLabel="关闭创建分区"
      initialFocus={() => input.current?.focus()}
      restoreFocus={onRestoreFocus}
      onRequestClose={onClose}
    >
      <form className="whiteboard-editor__section-dialog" noValidate onSubmit={handleSubmit}>
        <TextField
          ref={input}
          label="分区名称"
          value={name}
          required
          error={invalid ? '请输入分区名称。' : undefined}
          onValueChange={handleNameChange}
        />
        <div className="whiteboard-editor__section-actions">
          <Button label="取消" onActivate={onClose} />
          <Button label="创建分区" type="submit" variant="primary" disabled={!canSubmit} />
        </div>
      </form>
    </Dialog>
  );
}
