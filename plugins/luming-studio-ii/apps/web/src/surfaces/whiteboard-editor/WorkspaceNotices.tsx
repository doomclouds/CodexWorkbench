import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { WhiteboardReadyState } from '../../data/whiteboard/index.js';
import { OperationNotice } from '../../ui/base/index.js';
import type { CanvasSaveIssue, CanvasSaveConfirmation } from '../../ui/domain/canvas/index.js';
import type { useGeometryEdits } from './geometry-session.js';
import type { useMoveSession } from './move-session.js';
import type { useBoardTitle } from './use-board-title.js';
import type { useWorkspaceEditing } from './use-workspace-editing.js';

export function useContentSaveIssues() {
  const [contentSaveIssues, setContentSaveIssues] = useState<ReadonlyMap<string, CanvasSaveIssue>>(
    () => new Map(),
  );
  const issues = useRef(contentSaveIssues);
  useLayoutEffect(() => {
    issues.current = contentSaveIssues;
  }, [contentSaveIssues]);
  const acknowledgeTextSave = useCallback(
    (objectId: string, confirmation: CanvasSaveConfirmation) => {
      issues.current.get(objectId)?.acknowledge?.(confirmation);
    },
    [],
  );
  const publishContentSaveIssue = useCallback((issue: CanvasSaveIssue) => {
    setContentSaveIssues((current) => new Map(current).set(issue.objectId, issue));

    return () => {
      setContentSaveIssues((current) => {
        if (current.get(issue.objectId) !== issue) {
          return current;
        }

        const next = new Map(current);
        next.delete(issue.objectId);
        return next;
      });
    };
  }, []);

  return { contentSaveIssues, publishContentSaveIssue, acknowledgeTextSave };
}

interface WorkspaceNoticesProps {
  readonly state: WhiteboardReadyState;
  readonly reload: () => void;
  readonly retryPayloads: () => void;
  readonly unsafePayloadVersion: boolean;
  readonly renameFailure?: ReturnType<typeof useBoardTitle>['failure'];
  readonly contentSaveIssues: ReadonlyMap<string, CanvasSaveIssue>;
  readonly focusedDocumentId?: string;
  readonly sourceIssue?: string;
  readonly dismissSourceIssue: () => void;
  readonly clipboardIssue?: string;
  readonly dismissClipboardIssue: () => void;
  readonly editing: ReturnType<typeof useWorkspaceEditing>;
}

export function WorkspaceNotices({
  contentSaveIssues,
  focusedDocumentId,
  sourceIssue,
  dismissSourceIssue,
  clipboardIssue,
  dismissClipboardIssue,
  editing: { undo, move, geometry, content },
  state,
  reload,
  retryPayloads,
  unsafePayloadVersion,
  renameFailure,
}: WorkspaceNoticesProps) {
  const notice = content.getNotice(
    (objectId) => contentSaveIssues.has(objectId) || objectId === focusedDocumentId,
  );
  const undoError = 'detail' in undo.state ? undo.state.detail : undefined;
  return (
    <>
      <EditNotice controls={move} />
      <EditNotice controls={geometry} />
      {notice && (
        <OperationNotice
          id="whiteboard-content-unknown"
          level="warning"
          message={notice.message}
          actions={[{ id: 'retry-content', label: '重试原保存', onActivate: notice.retry }]}
        />
      )}
      {renameFailure && (
        <OperationNotice
          id="whiteboard-rename-failed"
          level="error"
          message={renameFailure.message}
          actions={
            renameFailure.retry && [
              { id: 'retry-rename', label: '重试改名', onActivate: renameFailure.retry },
            ]
          }
        />
      )}
      {state.sceneError && (
        <OperationNotice
          id="whiteboard-reload-failed"
          level="error"
          message={'白板刷新失败。' + state.sceneError}
          actions={[{ id: 'reload', label: '重新加载', onActivate: reload }]}
        />
      )}
      {state.payloadError && (
        <OperationNotice
          id="whiteboard-payload-failed"
          level="warning"
          message={'对象正文加载失败。' + state.payloadError}
          actions={[{ id: 'retry-payloads', label: '重试正文', onActivate: retryPayloads }]}
        />
      )}
      {unsafePayloadVersion && (
        <OperationNotice
          id="whiteboard-payload-version"
          level="warning"
          message="部分对象的正文版本超出当前画布的安全整数范围。"
        />
      )}
      {[...contentSaveIssues.values()].map(({ objectId, kind, message, retry, discard }) => (
        <OperationNotice
          key={objectId}
          id={'whiteboard-content-save-' + objectId}
          level="error"
          message={message}
          presentation="banner"
          actions={[
            ...(retry
              ? [
                  {
                    id: 'retry',
                    label: kind === 'table' ? '重试保存表格' : '重试保存文字',
                    onActivate: retry,
                  },
                ]
              : []),
            {
              id: 'discard',
              label: kind === 'table' ? '退出表格修改' : '退出文字修改',
              onActivate: discard,
            },
          ]}
        />
      ))}
      {sourceIssue && (
        <OperationNotice
          id="native-source-unavailable"
          level="warning"
          message={sourceIssue}
          dismissible
          onDismiss={dismissSourceIssue}
        />
      )}
      {clipboardIssue && (
        <OperationNotice
          id="canvas-clipboard-error"
          level="warning"
          message={clipboardIssue}
          dismissible
          onDismiss={dismissClipboardIssue}
        />
      )}
      {undoError && (
        <OperationNotice
          id="canvas-history-error"
          level="warning"
          message={undoError}
          actions={
            undo.state.kind === 'unknown'
              ? [
                  {
                    id: 'check',
                    label: '查询回执',
                    onActivate: undo.checkReceipt,
                    disabled: !undo.canRetry,
                  },
                  {
                    id: 'retry',
                    label: '重试',
                    onActivate: undo.retry,
                    disabled: !undo.canRetry,
                  },
                ]
              : undefined
          }
        />
      )}
    </>
  );
}

type EditControls = ReturnType<typeof useMoveSession> | ReturnType<typeof useGeometryEdits>;

function EditNotice({ controls }: { readonly controls: EditControls }) {
  const { state, checkReceipt, canRetry } = controls;
  if (!('detail' in state)) {
    return null;
  }

  const move = 'retryMove' in controls;
  const id = (move ? 'whiteboard-move-' : 'whiteboard-geometry-') + state.kind;
  if (state.kind === 'unknown') {
    return (
      <OperationNotice
        id={id}
        level="warning"
        message={'保存结果未知。' + state.detail}
        actions={[
          {
            id: move ? 'check-receipt' : 'check-geometry',
            label: '查询回执',
            onActivate: checkReceipt,
          },
          {
            id: move ? 'retry-move' : 'retry-geometry',
            label: move ? '重试原移动' : '重试原编辑',
            disabled: !canRetry,
            onActivate: move ? controls.retryMove : controls.retryEdit,
          },
        ]}
      />
    );
  }

  const rejected = state.kind === 'rejected';
  const prefixes = move
    ? { rejected: '移动未保存。', conflict: '移动冲突。' }
    : { rejected: '编辑未保存。', conflict: '' };

  return (
    <OperationNotice
      id={id}
      level={rejected ? 'error' : 'warning'}
      message={prefixes[state.kind] + state.detail}
    />
  );
}
