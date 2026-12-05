import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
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
import type { GeometryToolbarProps } from './GeometryToolbar.js';
import type { WhiteboardEditorFeatures } from './board-features.js';
import type { BoardTitleEditor } from './use-board-title.js';
import './board-chrome.css';

export { GeometryToolbar as BoardToolbar } from './GeometryToolbar.js';

export type BoardTool = GeometryToolbarProps['tool'];

const boardStatuses = {
  saved: { label: '已保存', icon: Check, pending: false },
  saving: { label: '保存中', icon: LoaderCircle, pending: true },
  checking: { label: '正在查询回执', icon: LoaderCircle, pending: true },
  readonly: { label: '只读', icon: Lock, pending: false },
  connecting: { label: '正在连接白板', icon: LoaderCircle, pending: true },
  reconnecting: { label: '正在重新连接白板', icon: LoaderCircle, pending: true },
  'save-issue': { label: '保存未完成', icon: AlertCircle, pending: false },
} as const;

export type BoardHeaderStatus = keyof typeof boardStatuses;

interface BoardHeaderProps {
  readonly title: string;
  readonly status: BoardHeaderStatus;
  readonly participants?: ReactNode;
  readonly canManage?: boolean;
  readonly onBack?: () => void;
  readonly titleEditor?: BoardTitleEditor;
  readonly theme?: WhiteboardEditorFeatures['theme'];
  readonly onOpenHistory?: (trigger: HTMLButtonElement) => void;
  readonly historyOpen?: boolean;
  readonly onOpenShare?: (trigger: HTMLButtonElement) => void;
  readonly shareOpen?: boolean;
  readonly lanSharing?: boolean;
  readonly consumeShareEntry?: () => boolean;
  readonly onToggleFeedback?: (trigger: HTMLButtonElement) => void;
  readonly feedbackOpen?: boolean;
  readonly annotationActive?: boolean;
  readonly onToggleAnnotation?: () => void;
  readonly unresolvedFeedback?: boolean;
}

type FeedbackToolsProps = Pick<
  BoardHeaderProps,
  | 'onToggleFeedback'
  | 'feedbackOpen'
  | 'annotationActive'
  | 'onToggleAnnotation'
  | 'unresolvedFeedback'
>;

export function BoardDocumentChrome(props: FeedbackToolsProps) {
  return (
    <header className="whiteboard-chrome whiteboard-chrome--document">
      <FeedbackTools {...props} />
    </header>
  );
}

const unavailable = '当前白板服务暂未提供此操作';
const lanSharingLabel = '局域网共享已开启';

function BoardStatus({ status }: Pick<BoardHeaderProps, 'status'>) {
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

function FeedbackTools({
  onToggleFeedback,
  feedbackOpen = false,
  annotationActive = false,
  onToggleAnnotation,
  unresolvedFeedback = false,
}: FeedbackToolsProps) {
  return (
    <WorkNoteTools
      annotationIcon={<MessageSquare size={20} fill={annotationActive ? 'currentColor' : 'none'} />}
      listIcon={<ChevronDown size={15} />}
      active={annotationActive}
      open={feedbackOpen}
      onAnnotate={onToggleAnnotation}
      onList={onToggleFeedback}
      unresolved={unresolvedFeedback}
      unavailable={unavailable}
      shortcut="9"
    />
  );
}

function BoardThemeButton({ theme }: Pick<BoardHeaderProps, 'theme'>) {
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

export function BoardHeader({
  title,
  status,
  participants,
  onBack,
  titleEditor,
  theme,
  canManage = onBack !== undefined || titleEditor !== undefined,
  onOpenHistory,
  historyOpen = false,
  onOpenShare,
  shareOpen = false,
  lanSharing = false,
  consumeShareEntry,
  onToggleFeedback,
  feedbackOpen,
  annotationActive,
  onToggleAnnotation,
  unresolvedFeedback,
}: BoardHeaderProps) {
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
      titleEditor={canManage ? titleEditor : undefined}
      status={<BoardStatus status={status} />}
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
          {participants}
          <button
            className="whiteboard-chrome__action"
            aria-label="版本历史"
            aria-expanded={historyOpen}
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
            aria-expanded={onOpenShare ? shareOpen : undefined}
            aria-haspopup={onOpenShare ? 'dialog' : undefined}
            type="button"
            disabled={!onOpenShare}
            onClick={(event) => onOpenShare?.(event.currentTarget)}
          >
            <Share2 size={19} />
            <span className="whiteboard-chrome__share-label">分享</span>
            {lanSharing && <span className="whiteboard-chrome__lan-dot" aria-hidden="true" />}
          </button>
          <FeedbackTools
            onToggleFeedback={onToggleFeedback}
            feedbackOpen={feedbackOpen}
            annotationActive={annotationActive}
            onToggleAnnotation={onToggleAnnotation}
            unresolvedFeedback={unresolvedFeedback}
          />
        </>
      }
    />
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
