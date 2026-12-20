import { useEffect, useRef } from 'react';
import { Button, Dialog, StatusText, TextArea } from '../../ui/base/index.js';
import type { TextAreaHandle } from '../../ui/base/index.js';

interface SvgSourceDialogProps {
  readonly source: string;
  readonly saving: boolean;
  readonly disabled?: boolean;
  readonly retryOriginal?: boolean;
  readonly error?: string;
  readonly fromClipboard?: boolean;
  readonly onPasteText?: () => void;
  readonly onChange: (source: string) => void;
  readonly onSave: () => void;
  readonly onClose: () => void;
  readonly onRestoreFocus: () => void;
}

export function SvgSourceDialog({
  source,
  saving,
  disabled = false,
  retryOriginal,
  error,
  fromClipboard,
  onPasteText,
  onChange,
  onSave,
  onClose,
  onRestoreFocus,
}: SvgSourceDialogProps) {
  const editor = useRef<TextAreaHandle>(null);
  const inputsLocked = saving || disabled || retryOriginal;
  const ready = !saving && !disabled && Boolean(source.trim());
  const saveLabel = fromClipboard ? '创建 SVG 图解' : '保存';
  useEffect(() => {
    if (error && !inputsLocked) {
      editor.current?.focus();
    }
  }, [error, inputsLocked]);

  return (
    <Dialog
      open
      title={fromClipboard ? '粘贴 SVG 源码' : 'SVG 源码'}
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
        <div className="whiteboard-editor__svg-source-field">
          <TextArea
            ref={editor}
            label="SVG 源码"
            rows={14}
            spellCheck={false}
            value={source}
            disabled={inputsLocked}
            onValueChange={onChange}
          />
        </div>
        {error && <StatusText message={error} tone="error" announcement="assertive" />}
        <div className="whiteboard-editor__source-actions">
          <Button label="取消" disabled={saving} onActivate={onClose} />
          {fromClipboard && (
            <Button
              label="粘贴为普通文字"
              disabled={!ready || Boolean(retryOriginal)}
              onActivate={onPasteText}
            />
          )}
          <Button
            label={retryOriginal ? '重试原保存' : saveLabel}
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
