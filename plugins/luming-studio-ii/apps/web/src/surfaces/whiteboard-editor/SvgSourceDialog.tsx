import { useRef } from 'react';
import { Button, Dialog, StatusText, TextArea, TextField } from '../../ui/base/index.js';
import type { TextAreaHandle } from '../../ui/base/index.js';

export interface SvgSourceDraft {
  readonly title: string;
  readonly source: string;
}

interface SvgSourceDialogProps {
  readonly mode: 'create' | 'edit' | 'convert';
  readonly draft: SvgSourceDraft;
  readonly saving: boolean;
  readonly disabled?: boolean;
  readonly retryOriginal?: boolean;
  readonly error?: string;
  readonly onChange: (draft: SvgSourceDraft) => void;
  readonly onSave: () => void;
  readonly onClose: () => void;
  readonly onRestoreFocus: () => void;
}

export function SvgSourceDialog({
  mode,
  draft,
  saving,
  disabled = false,
  retryOriginal,
  error,
  onChange,
  onSave,
  onClose,
  onRestoreFocus,
}: SvgSourceDialogProps) {
  const editor = useRef<TextAreaHandle>(null);
  const inputsLocked = saving || disabled || retryOriginal;
  const ready = !saving && !disabled && Boolean(draft.source.trim());

  return (
    <Dialog
      open
      title="SVG 源码"
      closeLabel="关闭 SVG 源码编辑器"
      initialFocus={() => editor.current?.focus()}
      restoreFocus={onRestoreFocus}
      dismissPolicy={{ escape: !saving }}
      onRequestClose={() => {
        if (!saving) {
          onClose();
        }
      }}
    >
      <form
        className="whiteboard-editor__source-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) {
            onSave();
          }
        }}
      >
        {mode === 'create' && (
          <TextField
            label="SVG 图解名称"
            value={draft.title}
            disabled={inputsLocked}
            onValueChange={(title) => onChange({ ...draft, title })}
          />
        )}
        <div className="whiteboard-editor__svg-source-field">
          <TextArea
            ref={editor}
            label="SVG 源码"
            placeholder="粘贴完整的 SVG 源码"
            rows={14}
            spellCheck={false}
            value={draft.source}
            disabled={inputsLocked}
            onValueChange={(source) => onChange({ ...draft, source })}
          />
        </div>
        {error && <StatusText message={error} tone="error" announcement="assertive" />}
        <div className="whiteboard-editor__source-actions">
          <Button label="取消" disabled={saving} onActivate={onClose} />
          <Button
            label={retryOriginal ? '重试原保存' : '保存 SVG'}
            variant="primary"
            type="submit"
            disabled={!ready}
            busy={saving}
          />
        </div>
      </form>
    </Dialog>
  );
}
