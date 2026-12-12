import { Lightbulb } from 'lucide-react';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import type { BoardEditReceipt } from '../../data/whiteboard/index.js';
import { OperationNotice } from '../../ui/base/index.js';
import { Canvas, type CanvasProps, type CanvasViewport } from '../../ui/domain/canvas/index.js';
import {
  BoardDocumentChrome,
  BoardHeader,
  type BoardHeaderProps,
  type BoardHeaderStatus,
} from './BoardChrome.js';
import { EditNotice } from './WorkspaceNotices.js';
import { GeometryToolbar, type GeometryToolbarProps } from './GeometryToolbar.js';
import type {
  BoardFeedbackFrame,
  BoardHistoryFrame,
  BoardMediaAction,
  BoardMediaUpload,
  BoardSuggestionFrame,
  BoardSuggestionListFrame,
  WhiteboardEditorFeatures,
} from './board-features.js';
import type { useGeometryEdits } from './geometry-session.js';
import type { useMoveSession } from './move-session.js';
import type { useContentEdits } from './use-content-edits.js';
import { useViewportFeed } from './viewport-feed.js';
import type { WorkspaceViewportFeed } from './viewport-feed.js';

type BoardAnchorAction = (trigger: HTMLButtonElement) => void;
type WorkspaceMove = ReturnType<typeof useMoveSession>;
type WorkspaceGeometry = ReturnType<typeof useGeometryEdits>;
type ContentNotice = ReturnType<ReturnType<typeof useContentEdits>['getNotice']>;
type AppliedEdit = Extract<BoardEditReceipt, { kind: 'applied' }>;

interface WorkspaceCanvasProps {
  readonly viewOnly: boolean;
  readonly annotating: boolean;
  readonly input: CanvasProps;
}

function ignoreSelection() {
  return undefined;
}

const MemoCanvas = memo(Canvas);
const idleNudge = { kind: 'idle' } as const;

type CanvasEventCallbacks = Pick<
  CanvasProps,
  | 'onSelectionChange'
  | 'onToolChange'
  | 'onContextMenu'
  | 'onEditIntent'
  | 'onObjectIntent'
  | 'onAnnotateContent'
  | 'onOpenNativeSource'
  | 'onOpenPresentation'
  | 'onClosePresentation'
  | 'onViewportPreview'
  | 'onWorldPointerChange'
  | 'onGesturePreviewChange'
>;

function useCanvasCallbacks(input: CanvasProps) {
  const current = useRef(input);
  useLayoutEffect(() => {
    current.current = input;
  }, [input]);

  const callbacks = useMemo<Required<CanvasEventCallbacks>>(
    () => ({
      onSelectionChange: (ids) => current.current.onSelectionChange(ids),
      onToolChange: (tool) => current.current.onToolChange?.(tool),
      onContextMenu: (anchor, ids) => current.current.onContextMenu?.(anchor, ids),
      onEditIntent: (intent) => current.current.onEditIntent(intent),
      onObjectIntent: (intent) =>
        current.current.onObjectIntent?.(intent) ?? { ok: false, message: '当前对象不可编辑。' },
      onAnnotateContent: (id, request) => current.current.onAnnotateContent?.(id, request),
      onOpenNativeSource: (source) => current.current.onOpenNativeSource?.(source),
      onOpenPresentation: (ids) => current.current.onOpenPresentation?.(ids),
      onClosePresentation: () => current.current.onClosePresentation?.(),
      onViewportPreview: (viewport) => current.current.onViewportPreview?.(viewport),
      onWorldPointerChange: (point) => current.current.onWorldPointerChange?.(point),
      onGesturePreviewChange: (preview) => current.current.onGesturePreviewChange?.(preview),
    }),
    [],
  );

  return {
    onSelectionChange: callbacks.onSelectionChange,
    onEditIntent: callbacks.onEditIntent,
    onToolChange: input.onToolChange && callbacks.onToolChange,
    onContextMenu: input.onContextMenu && callbacks.onContextMenu,
    onObjectIntent: input.onObjectIntent && callbacks.onObjectIntent,
    onAnnotateContent: input.onAnnotateContent && callbacks.onAnnotateContent,
    onOpenNativeSource: input.onOpenNativeSource && callbacks.onOpenNativeSource,
    onOpenPresentation: input.onOpenPresentation && callbacks.onOpenPresentation,
    onClosePresentation: input.onClosePresentation && callbacks.onClosePresentation,
    onViewportPreview: input.onViewportPreview && callbacks.onViewportPreview,
    onWorldPointerChange: input.onWorldPointerChange && callbacks.onWorldPointerChange,
    onGesturePreviewChange: input.onGesturePreviewChange && callbacks.onGesturePreviewChange,
  };
}

export function WorkspaceCanvas({ viewOnly, annotating, input }: WorkspaceCanvasProps) {
  const callbacks = useCanvasCallbacks(input);
  const hasPenStyle = input.penStyle !== undefined;
  const stroke = input.penStyle?.stroke;
  const width = input.penStyle?.width;
  const penStyle = useMemo(
    () => (hasPenStyle ? { stroke, width } : undefined),
    [hasPenStyle, stroke, width],
  );
  const selectionActions =
    input.selection.length === 0 || annotating ? undefined : input.selectionActions;
  const contextMenu = viewOnly || annotating ? undefined : input.onContextMenu;

  return (
    <MemoCanvas
      {...input}
      {...callbacks}
      penStyle={penStyle}
      nudgeSave={input.nudgeSave?.kind === 'idle' ? idleNudge : input.nudgeSave}
      selection={viewOnly ? [] : input.selection}
      tool={viewOnly ? 'select' : input.tool}
      pendingEdits={viewOnly ? undefined : input.pendingEdits}
      onSelectionChange={viewOnly || annotating ? ignoreSelection : callbacks.onSelectionChange}
      canEdit={input.canEdit && !annotating}
      canDraw={input.canDraw && !viewOnly && !annotating}
      hasContentEditPermission={input.canEdit}
      selectionActions={selectionActions}
      onContextMenu={contextMenu && callbacks.onContextMenu}
    />
  );
}

interface WorkspaceHeaderProps extends Omit<
  BoardHeaderProps,
  'status' | 'participants' | 'canManage'
> {
  readonly watching: boolean;
  readonly documentReading: boolean;
  readonly historyPreview: boolean;
  readonly suggestionsOpen: boolean;
  readonly writeAccess: boolean;
  readonly room?: {
    readonly connection?: 'connecting' | 'reconnecting';
    readonly participants: ReactNode;
  };
  readonly trashed?: boolean;
  readonly moving: boolean;
  readonly move: WorkspaceMove;
  readonly geometry: WorkspaceGeometry;
  readonly notice: ContentNotice;
  readonly readNotices: ReactNode;
  readonly suggestionTrigger: Ref<HTMLButtonElement>;
  readonly onOpenSuggestions?: BoardAnchorAction;
}

function boardStatus({
  room,
  writeAccess,
  moving,
  geometry,
  move,
}: WorkspaceHeaderProps): BoardHeaderStatus {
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
    case 'unsupported':
      return 'save-issue';
  }
}

function headerParticipants({
  room,
  suggestionsOpen,
  suggestionTrigger,
  onOpenSuggestions,
}: WorkspaceHeaderProps) {
  return (
    <>
      {room?.participants}
      {onOpenSuggestions && (
        <button
          ref={suggestionTrigger}
          type="button"
          className="whiteboard-chrome__action"
          aria-label="私人建议"
          aria-haspopup="dialog"
          aria-expanded={suggestionsOpen}
          title="私人建议"
          onClick={(event) => onOpenSuggestions(event.currentTarget)}
        >
          <Lightbulb size={18} aria-hidden="true" />
        </button>
      )}
    </>
  );
}

export function WorkspaceHeader(props: WorkspaceHeaderProps) {
  const { watching, documentReading, historyPreview, move, geometry, notice, readNotices } = props;

  const feedback = {
    onToggleFeedback: props.onToggleFeedback,
    feedbackOpen: props.feedbackOpen,
    annotationActive: props.annotationActive,
    unresolvedFeedback: props.unresolvedFeedback,
    onToggleAnnotation: props.onToggleAnnotation,
  };

  if (documentReading) {
    return <BoardDocumentChrome {...feedback} />;
  }

  return (
    <div hidden={watching}>
      <BoardHeader
        {...feedback}
        title={props.title}
        onBack={props.onBack}
        theme={props.theme}
        onOpenHistory={props.onOpenHistory}
        historyOpen={props.historyOpen}
        shareOpen={props.shareOpen}
        lanSharing={props.lanSharing}
        consumeShareEntry={props.consumeShareEntry}
        canManage={
          (props.trashed || props.writeAccess) && Boolean(props.onBack || props.titleEditor)
        }
        titleEditor={historyPreview ? undefined : props.titleEditor}
        status={boardStatus(props)}
        participants={headerParticipants(props)}
        onOpenShare={historyPreview ? undefined : props.onOpenShare}
        onToggleAnnotation={historyPreview ? undefined : props.onToggleAnnotation}
      />
      <div className="whiteboard-editor__notices" role="region" aria-label="操作通知">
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
        {readNotices}
      </div>
    </div>
  );
}

interface WorkspaceToolbarProps extends Omit<GeometryToolbarProps, 'mediaAction'> {
  readonly boardId: string;
  readonly viewport: CanvasViewport;
  readonly viewportFeed?: WorkspaceViewportFeed;
  readonly writeAccess: boolean;
  readonly mediaPaused: boolean;
  readonly renderMedia?: WhiteboardEditorFeatures['renderMedia'];
  readonly onApplied: (receipt: AppliedEdit, ids?: readonly string[]) => void;
  readonly placementPoint: () => { readonly x: number; readonly y: number } | undefined;
  readonly onUploadReady: (upload: BoardMediaUpload | undefined) => void;
}

export function WorkspaceToolbar({
  boardId,
  viewport,
  viewportFeed,
  writeAccess,
  mediaPaused,
  renderMedia,
  onApplied,
  placementPoint,
  onUploadReady,
  ...tools
}: WorkspaceToolbarProps) {
  const presentedViewport = useViewportFeed(viewport, renderMedia ? viewportFeed : undefined);
  if (!writeAccess && !renderMedia) {
    return null;
  }

  function renderTools(mediaAction?: BoardMediaAction) {
    return <GeometryToolbar {...tools} mediaAction={mediaAction} />;
  }

  return renderMedia
    ? renderMedia({
        boardId,
        canEdit: writeAccess,
        paused: mediaPaused || !writeAccess,
        viewport: presentedViewport,
        placementPoint,
        onUploadReady,
        renderTools,
        onApplied: (receipt) =>
          onApplied(
            receipt,
            receipt.objects.map(({ id }) => id),
          ),
        onExitPlacement: () => tools.onToolChange('select'),
      })
    : renderTools();
}

interface WorkspacePanelsProps {
  readonly features: WhiteboardEditorFeatures;
  readonly feedback: BoardFeedbackFrame;
  readonly viewportFeed?: WorkspaceViewportFeed;
  readonly history: BoardHistoryFrame;
  readonly suggestions: BoardSuggestionFrame;
}

export function WorkspacePanels({
  features,
  feedback,
  viewportFeed,
  history,
  suggestions,
}: WorkspacePanelsProps) {
  const { renderFeedback, renderHistory, renderSuggestions } = features;
  const viewport = useViewportFeed(feedback.viewport, renderFeedback ? viewportFeed : undefined);
  if (!renderFeedback) {
    return (
      <>
        {renderHistory?.(history)}
        {renderSuggestions?.(suggestions)}
      </>
    );
  }

  const inline =
    renderSuggestions &&
    ((frame: BoardSuggestionListFrame) =>
      renderSuggestions({
        ...suggestions,
        anchor: null,
        inline: { ...frame, previewHost: suggestions.previewHost ?? null },
      }));

  return (
    <>
      {renderFeedback({ ...feedback, viewport, renderSuggestions: inline })}
      {renderHistory?.(history)}
    </>
  );
}
