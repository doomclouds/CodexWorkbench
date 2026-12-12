import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
  Lightbulb,
  LoaderCircle,
  Lock,
  Maximize,
  MessageSquare,
  Moon,
  Share2,
  Sun,
} from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from 'react';

import { WorkHeader, WorkNoteTools } from '../../ui/base/index.js';
import type { BoardPresenceSlot, WhiteboardEditorFeatures } from './board-features.js';
import type { BoardTitleEditor } from './use-board-title.js';
import type { useBoardPanels } from './use-board-panels.js';
import type { useWorkspaceAnnotation } from './use-workspace-annotation.js';
import type { useWorkspaceEditing } from './use-workspace-editing.js';
import './board-chrome.css';

const boardStatuses = {
  saved: { label: '已保存', icon: Check, pending: false },
  saving: { label: '保存中', icon: LoaderCircle, pending: true },
  checking: { label: '正在查询回执', icon: LoaderCircle, pending: true },
  readonly: { label: '只读', icon: Lock, pending: false },
  connecting: { label: '正在连接白板', icon: LoaderCircle, pending: true },
  reconnecting: { label: '正在重新连接白板', icon: LoaderCircle, pending: true },
  'save-issue': { label: '保存未完成', icon: AlertCircle, pending: false },
} as const;

type BoardHeaderStatus = keyof typeof boardStatuses;

interface WorkspaceHeaderProps {
  readonly title: string;
  readonly watching: boolean;
  readonly documentReading: boolean;
  readonly writeAccess: boolean;
  readonly trashed?: boolean;
  readonly room?: BoardPresenceSlot;
  readonly onBack?: () => void;
  readonly titleEditor?: BoardTitleEditor;
  readonly panels: ReturnType<typeof useBoardPanels>;
  readonly annotation: ReturnType<typeof useWorkspaceAnnotation>;
  readonly editing: ReturnType<typeof useWorkspaceEditing>;
  readonly features: WhiteboardEditorFeatures;
  readonly children: ReactNode;
}

function boardStatus({ room, writeAccess, editing }: WorkspaceHeaderProps): BoardHeaderStatus {
  const { moving, move, geometry } = editing;
  if (room?.connection) {
    return room.connection;
  }
  if (!writeAccess) {
    return 'readonly';
  }

  const { kind } = geometry.hasPendingEdit && !moving ? geometry.state : move.state;
  switch (kind) {
    case 'saving':
    case 'checking':
      return kind;
    case 'saved':
    case 'idle':
      return 'saved';
    case 'conflict':
    case 'rejected':
    case 'unknown':
      return 'save-issue';
  }
}

const unavailable = '当前白板服务暂未提供此操作';
const lanSharingLabel = '局域网共享已开启';

function BoardStatus({ status }: { status: BoardHeaderStatus }) {
  const { label, icon: Icon, pending } = boardStatuses[status];

  return (
    <span
      className="whiteboard-chrome__status"
      data-status={status}
      role="status"
      aria-busy={pending || undefined}
      aria-label={label}
      title={label}
    >
      <Icon size={15} aria-hidden="true" />
      <span className="whiteboard-chrome__status-label">{label}</span>
    </span>
  );
}

function FeedbackTools({ panels, annotation }: WorkspaceHeaderProps) {
  return (
    <WorkNoteTools
      annotationIcon={
        <MessageSquare size={20} fill={annotation.active ? 'currentColor' : 'none'} />
      }
      listIcon={<ChevronDown size={15} />}
      active={annotation.active}
      open={panels.feedbackOpen}
      onAnnotate={annotation.onToggleAnnotation}
      onList={panels.actions.onToggleFeedback}
      unresolved={annotation.unresolved}
      unavailable={unavailable}
      shortcut="9"
    />
  );
}

function BoardThemeButton({ theme }: Pick<WhiteboardEditorFeatures, 'theme'>) {
  if (!theme) {
    return null;
  }

  const dark = theme.resolvedTheme === 'dark';
  const label = dark ? '切换为明亮主题' : '切换为暗色主题';

  return (
    <button
      className="whiteboard-chrome__action"
      aria-label={label}
      title={label}
      type="button"
      onClick={() => theme.onThemeChange(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}

function BoardHeader(props: WorkspaceHeaderProps) {
  const { title, titleEditor, onBack, room, features, panels } = props;
  const { onOpenHistory, onOpenSuggestions, onOpenShare } = panels.actions;
  const { suggestionTrigger } = panels;
  const { theme, consumeShareEntry } = features;
  const lanSharing = features.lanSharing ?? panels.lanSharing;
  const canManage = (props.trashed || props.writeAccess) && Boolean(onBack || titleEditor);
  const shareButton = useRef<HTMLButtonElement>(null);
  const canOpenOnEntry = Boolean(onOpenShare && consumeShareEntry);
  const shareHint = onOpenShare ? '分享（可导出本地副本）' : '当前白板服务暂未接通分享';
  const openShareEntry = useEffectEvent(() => {
    const anchor = shareButton.current;
    if (anchor && onOpenShare && consumeShareEntry?.()) {
      onOpenShare(anchor);
    }
  });

  useLayoutEffect(() => {
    if (canOpenOnEntry) {
      openShareEntry();
    }
  }, [canOpenOnEntry]);

  return (
    <WorkHeader
      title={title}
      titleLabel="白板名称"
      titleEditor={canManage && !panels.previewing ? titleEditor : undefined}
      status={<BoardStatus status={boardStatus(props)} />}
      leading={
        <>
          {canManage && onBack && (
            <button
              className="whiteboard-chrome__action whiteboard-chrome__back"
              type="button"
              aria-label="返回 Luming Studio II"
              onClick={onBack}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          {!canManage && (
            <Share2 className="whiteboard-chrome__guest" size={22} aria-hidden="true" />
          )}
        </>
      }
      actions={
        <>
          {room?.participants}
          {onOpenSuggestions && (
            <button
              ref={suggestionTrigger}
              type="button"
              className="whiteboard-chrome__action"
              aria-label="私人建议"
              aria-haspopup="dialog"
              aria-expanded={Boolean(panels.suggestionAnchor)}
              title="私人建议"
              onClick={(event) => onOpenSuggestions(event.currentTarget)}
            >
              <Lightbulb size={18} aria-hidden="true" />
            </button>
          )}
          <button
            className="whiteboard-chrome__action"
            aria-label="版本历史"
            aria-expanded={Boolean(panels.historyAnchor)}
            title={onOpenHistory ? '版本历史' : unavailable}
            type="button"
            disabled={!onOpenHistory}
            onClick={(event) => onOpenHistory?.(event.currentTarget)}
          >
            <Clock3 size={20} />
          </button>
          <BoardThemeButton theme={theme} />
          <button
            ref={shareButton}
            className="whiteboard-chrome__action whiteboard-chrome__share"
            aria-label="分享"
            aria-description={lanSharing ? lanSharingLabel : undefined}
            title={lanSharing ? lanSharingLabel : shareHint}
            aria-expanded={onOpenShare ? Boolean(panels.exportAnchor) : undefined}
            aria-haspopup={onOpenShare ? 'dialog' : undefined}
            type="button"
            disabled={!onOpenShare}
            onClick={(event) => onOpenShare?.(event.currentTarget)}
          >
            <Share2 size={19} />
            <span className="whiteboard-chrome__share-label">分享</span>
            {lanSharing && <span className="whiteboard-chrome__lan-dot" aria-hidden="true" />}
          </button>
          <FeedbackTools {...props} />
        </>
      }
    />
  );
}

export function WorkspaceHeader(props: WorkspaceHeaderProps) {
  if (props.documentReading) {
    return (
      <header className="whiteboard-chrome whiteboard-chrome--document">
        <FeedbackTools {...props} />
      </header>
    );
  }

  return (
    <div hidden={props.watching}>
      <BoardHeader {...props} />
      <div className="whiteboard-editor__notices" role="region" aria-label="操作通知">
        {props.children}
      </div>
    </div>
  );
}

interface SelectionViewingProps {
  readonly onOpen: (trigger: HTMLButtonElement) => void;
}

export function BoardSelectionViewing({ onOpen }: SelectionViewingProps) {
  return (
    <button
      className="whiteboard-chrome__action whiteboard-chrome__selection-viewing"
      type="button"
      aria-label="全屏观看选区"
      title="全屏观看选区"
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Maximize size={18} />
    </button>
  );
}
