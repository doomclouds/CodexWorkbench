import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button, Dialog, OperationNotice } from '../../ui/base/index.js';
import type { useBoardManagement } from './useBoardManagement.js';

type BoardManagement = ReturnType<typeof useBoardManagement>;

const notificationDuration = 6_000;
const maxTitleLength = 200;

export function ActionNotice({
  id,
  notice,
  onDismiss,
}: {
  readonly id: string;
  readonly notice?: { readonly message?: string; readonly error?: boolean };
  readonly onDismiss: () => void;
}) {
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (notice?.message === undefined || notice.error) {
      return;
    }

    const timer = setTimeout(dismiss, notificationDuration);
    return () => clearTimeout(timer);
  }, [notice]);

  if (notice?.message === undefined) {
    return null;
  }
  if (notice.error) {
    return (
      <div className="studio-workbench-error" role="alert">
        {notice.message}
      </div>
    );
  }

  return (
    <div className="studio-workbench-management-notice">
      <OperationNotice
        id={id}
        level="success"
        message={notice.message}
        presentation="toast"
        dismissible
        onDismiss={onDismiss}
      />
    </div>
  );
}

type CreationAction = 'create' | 'duplicate';

export interface BoardCreation {
  readonly state:
    | { readonly kind: 'idle' }
    | { readonly kind: 'creating' | 'checking'; readonly action: CreationAction }
    | {
        readonly kind: 'rejected' | 'unknown';
        readonly action: CreationAction;
        readonly detail: string;
      };
  readonly createBusy: boolean;
  readonly blocked: boolean;
  readonly create: (folderId?: string) => void;
  readonly duplicate: (sourceBoardId: string) => void;
  readonly retry: () => void;
  readonly query: () => void;
}

const messages = {
  create: {
    pending: '正在创建白板',
    checking: '正在查询创建回执',
    rejected: '白板未创建。',
    unknown: '创建结果未知。',
    retry: '重试原创建',
  },
  duplicate: {
    pending: '正在复制作品',
    checking: '正在查询复制回执',
    rejected: '作品未复制。',
    unknown: '复制结果未知。',
    retry: '重试原复制',
  },
  manage: {
    pending: '正在更新作品',
    checking: '正在查询操作回执',
    rejected: '作品修改失败。',
    unknown: '操作结果未知。',
    retry: '重试原操作',
  },
};

export function CommandStatus({ command }: { readonly command: BoardCreation | BoardManagement }) {
  const { state } = command;
  const action = 'action' in state ? state.action : 'manage';
  const labels = messages[action];
  const copying = action === 'duplicate';
  const queryButton = useRef<HTMLButtonElement>(null);
  const unknownCopy = state.kind === 'unknown' && copying ? state : undefined;
  useEffect(() => {
    if (unknownCopy) {
      queryButton.current?.focus();
    }
  }, [unknownCopy]);

  if (state.kind === 'changed' && state.message && 'dismiss' in command) {
    return (
      <ActionNotice id="workbench-management-status" notice={state} onDismiss={command.dismiss} />
    );
  }

  if (state.kind === 'managing' || state.kind === 'creating' || state.kind === 'checking') {
    const message = state.kind === 'checking' ? labels.checking : labels.pending;
    if (action === 'manage') {
      return (
        <span className="studio-workbench-sr-only" role="status">
          {message}
        </span>
      );
    }

    return (
      <div
        className={copying ? 'studio-workbench-copy-progress' : 'studio-workbench-sr-only'}
        role="status"
      >
        {copying && <Loader2 size={16} className="studio-workbench-spin" />}
        <span>{message}</span>
      </div>
    );
  }

  if (state.kind !== 'rejected' && state.kind !== 'unknown') {
    return null;
  }

  return (
    <div className="studio-workbench-error" role="alert">
      <AlertCircle size={16} />
      <span>
        {labels[state.kind]}
        {state.detail}
      </span>
      {state.kind === 'unknown' && (
        <>
          <button type="button" ref={queryButton} onClick={command.query}>
            查询回执
          </button>
          <button type="button" onClick={command.retry}>
            {labels.retry}
          </button>
        </>
      )}
    </div>
  );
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
