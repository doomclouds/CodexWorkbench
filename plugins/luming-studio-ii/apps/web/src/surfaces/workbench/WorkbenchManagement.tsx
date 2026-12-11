import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Dialog, OperationNotice } from '../../ui/base/index.js';
import type { useBoardManagement } from './useBoardManagement.js';

type BoardManagement = ReturnType<typeof useBoardManagement>;

const notificationDuration = 6_000;
const maxTitleLength = 200;

export function ManagementStatus({ management }: { readonly management: BoardManagement }) {
  const { state } = management;
  const dismiss = useEffectEvent(management.dismiss);

  useEffect(() => {
    if (state.kind !== 'changed' || !state.message) {
      return;
    }

    const timer = setTimeout(dismiss, notificationDuration);

    return () => clearTimeout(timer);
  }, [state]);

  if (state.kind === 'managing' || state.kind === 'checking') {
    const message = state.kind === 'managing' ? '正在更新作品' : '正在查询操作回执';

    return (
      <span className="studio-workbench-sr-only" role="status">
        {message}
      </span>
    );
  }
  if (state.kind === 'changed' && state.message) {
    return (
      <div className="studio-workbench-management-notice">
        <OperationNotice
          id="workbench-management-status"
          level="success"
          message={state.message}
          presentation="toast"
          dismissible
          onDismiss={management.dismiss}
        />
      </div>
    );
  }

  if (state.kind === 'rejected' || state.kind === 'unknown') {
    const unknown = state.kind === 'unknown';
    const message = unknown ? '操作结果未知。' : '作品修改失败。';

    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>
          {message}
          {state.detail}
        </span>
        {unknown && (
          <>
            <button type="button" onClick={management.query}>
              查询回执
            </button>
            <button type="button" onClick={management.retry}>
              重试原操作
            </button>
          </>
        )}
      </div>
    );
  }

  return null;
}

interface RenameWorkDialogProps {
  readonly dialogTitle?: string;
  readonly fields?: ReactNode;
  readonly submitLabel?: string;
  readonly initialTitle: string;
  readonly blocked: boolean;
  readonly busy: boolean;
  readonly status: ReactNode;
  readonly dismissStatus: () => void;
  readonly onClose: () => void;
  readonly onSave: (title: string) => void;
  readonly restoreFocus: () => void;
}

export function RenameWorkDialog({
  initialTitle,
  dialogTitle = '重命名作品',
  fields,
  submitLabel = '保存',
  blocked,
  busy,
  status,
  dismissStatus,
  onClose,
  onSave,
  restoreFocus,
}: RenameWorkDialogProps) {
  const [title, setTitle] = useState(initialTitle);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const canSave = !blocked && !busy && title.trim().length > 0;

  function handleSave() {
    if (canSave) {
      onSave(title.trim());
    }
  }

  function handleTitleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSave();
    }
  }

  function handleClose() {
    if (!busy) {
      onClose();
    }
  }

  return (
    <div className="studio-workbench-rename-dialog">
      <Dialog
        open
        title={dialogTitle}
        closeLabel="关闭弹窗"
        initialFocus={() => input.current?.focus()}
        restoreFocus={restoreFocus}
        dismissPolicy={{ backdrop: !busy, escape: !busy }}
        onRequestClose={handleClose}
      >
        <div>
          {status}
          <label className="studio-workbench-rename-label" htmlFor={inputId}>
            作品名称
          </label>
          <input
            ref={input}
            className="studio-workbench-rename-field"
            id={inputId}
            maxLength={maxTitleLength}
            value={title}
            readOnly={busy}
            onKeyDown={handleTitleKey}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              dismissStatus();
            }}
          />
          {fields}
          <div className="studio-workbench-rename-actions">
            <Button label="取消" disabled={busy} onActivate={handleClose} />
            <Button
              label={submitLabel}
              variant="primary"
              disabled={!canSave}
              busy={busy}
              onActivate={handleSave}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
