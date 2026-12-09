import { Lightbulb } from 'lucide-react';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import type { BoardEditReceipt } from '../../data/whiteboard/index.js';
import { OperationNotice } from '../../ui/base/index.js';
import {
  Canvas,
  type CanvasObject,
  type CanvasProps,
  type CanvasViewport,
} from '../../ui/domain/canvas/index.js';
import {
  BoardDocumentChrome,
  BoardHeader,
  BoardSelectionViewing,
  BoardToolbar,
  type BoardHeaderStatus,
  type BoardTool,
} from './BoardChrome.js';
import { MoveNotice } from './MoveFeedback.js';
import type {
  BoardFeedbackFrame,
  BoardExportContext,
  BoardHistoryFrame,
  BoardMediaAction,
  BoardMediaUpload,
  BoardSuggestionFrame,
  BoardSuggestionListFrame,
  WhiteboardEditorFeatures,
} from './board-features.js';
import {
  GeometryNotice,
  GeometrySelectionActions,
  GeometrySelectionObjectControls,
} from './geometry-controls.js';
import type { GeometryActionContext } from './GeometryBoardMenu.js';
import type { useGeometryEdits } from './geometry-session.js';
import type { useMoveSession } from './move-session.js';
import type { BoardTitleEditor } from './use-board-title.js';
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

interface WorkspaceSelectionBarProps {
  readonly selection: readonly CanvasObject[];
  readonly locks: GeometryActionContext['locks'];
  readonly editAvailable: boolean;
  readonly formatAvailable: boolean;
  readonly inlineEditing?: boolean;
  readonly canEdit: boolean;
  readonly moreOpen: boolean;
  readonly onOpenViewing: BoardAnchorAction;
  readonly onEditObject: (id: string) => void;
  readonly svgSourcePending?: boolean;
  readonly onAction: WorkspaceGeometry['handleSelectionAction'];
  readonly onOpenMore: BoardAnchorAction;
  readonly onSelectAll: () => void;
  readonly onAnnotate?: () => void;
  readonly onCreateSection: NonNullable<GeometryActionContext['onCreateSection']>;
  readonly onRenameSection?: GeometryActionContext['onRenameSection'];
  readonly clipboard?: GeometryActionContext['clipboard'];
  readonly textStyleById?: Parameters<typeof GeometrySelectionObjectControls>[0]['textStyleById'];
  readonly customColors?: readonly string[];
  readonly onFormatObject?: Parameters<typeof GeometrySelectionObjectControls>[0]['onFormatObject'];
}

export function WorkspaceSelectionBar({
  selection,
  locks,
  editAvailable,
  formatAvailable,
  inlineEditing,
  canEdit,
  moreOpen,
  onOpenViewing,
  onEditObject,
  svgSourcePending,
  onAction,
  onOpenMore,
  onSelectAll,
  onAnnotate,
  onCreateSection,
  onRenameSection,
  clipboard,
  textStyleById,
  customColors,
  onFormatObject,
}: WorkspaceSelectionBarProps) {
  return (
    <>
      <BoardSelectionViewing onOpen={onOpenViewing} />
      {editAvailable && (
        <>
          <GeometrySelectionObjectControls
            selection={selection.map((object) =>
              locks.ids.has(object.id) && !object.locked ? { ...object, locked: true } : object,
            )}
            canEdit={formatAvailable}
            disabled={!canEdit}
            inlineEditing={inlineEditing}
            onEditObject={onEditObject}
            svgSourcePending={svgSourcePending}
            onAction={onAction}
            textStyleById={textStyleById}
            customColors={customColors}
            onFormatObject={onFormatObject}
          />
          <GeometrySelectionActions
            selection={selection}
            locks={locks}
            canEdit={canEdit}
            onAction={onAction}
            onOpenMore={onOpenMore}
            moreOpen={moreOpen}
            onSelectAll={onSelectAll}
            onAnnotate={onAnnotate}
            onCreateSection={onCreateSection}
            onRenameSection={onRenameSection}
            clipboard={clipboard}
          />
        </>
      )}
    </>
  );
}

interface WorkspaceHeaderProps {
  readonly title: string;
  readonly watching: boolean;
  readonly documentReading: boolean;
  readonly historyPreview: boolean;
  readonly historyOpen: boolean;
  readonly feedbackOpen: boolean;
  readonly suggestionsOpen: boolean;
  readonly shareOpen: boolean;
  readonly lanSharing: boolean;
  readonly consumeShareEntry?: () => boolean;
  readonly annotationActive: boolean;
  readonly unresolvedFeedback: boolean;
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
  readonly onBack?: () => void;
  readonly titleEditor?: BoardTitleEditor;
  readonly theme?: WhiteboardEditorFeatures['theme'];
  readonly onOpenShare?: BoardAnchorAction;
  readonly onOpenHistory?: BoardAnchorAction;
  readonly onToggleFeedback?: BoardAnchorAction;
  readonly onOpenSuggestions?: BoardAnchorAction;
  readonly onToggleAnnotation?: () => void;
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
  const {
    title,
    watching,
    documentReading,
    historyPreview,
    historyOpen,
    feedbackOpen,
    shareOpen,
    lanSharing,
    annotationActive,
    unresolvedFeedback,
    move,
    geometry,
    notice,
    readNotices,
    onBack,
    titleEditor,
    onOpenShare,
    onOpenHistory,
    onToggleFeedback,
    onToggleAnnotation,
  } = props;

  if (documentReading) {
    return (
      <BoardDocumentChrome
        onToggleFeedback={onToggleFeedback}
        feedbackOpen={feedbackOpen}
        annotationActive={annotationActive}
        unresolvedFeedback={unresolvedFeedback}
        onToggleAnnotation={onToggleAnnotation}
      />
    );
  }

  return (
    <div hidden={watching}>
      <BoardHeader
        title={title}
        canManage={(props.trashed || props.writeAccess) && Boolean(onBack || titleEditor)}
        onBack={onBack}
        titleEditor={historyPreview ? undefined : titleEditor}
        theme={props.theme}
        status={boardStatus(props)}
        participants={headerParticipants(props)}
        onOpenShare={historyPreview ? undefined : onOpenShare}
        shareOpen={shareOpen}
        lanSharing={lanSharing}
        consumeShareEntry={props.consumeShareEntry}
        onOpenHistory={onOpenHistory}
        historyOpen={historyOpen}
        onToggleFeedback={onToggleFeedback}
        feedbackOpen={feedbackOpen}
        annotationActive={annotationActive}
        unresolvedFeedback={unresolvedFeedback}
        onToggleAnnotation={historyPreview ? undefined : onToggleAnnotation}
      />
      <div className="whiteboard-editor__notices" role="region" aria-label="操作通知">
        <MoveNotice controls={move} />
        <GeometryNotice controls={geometry} />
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

interface WorkspaceToolbarProps {
  readonly boardId: string;
  readonly tool: BoardTool;
  readonly viewport: CanvasViewport;
  readonly viewportFeed?: WorkspaceViewportFeed;
  readonly visible: boolean;
  readonly canInsertImage: boolean;
  readonly mediaPaused: boolean;
  readonly canEditGeometry: boolean;
  readonly renderMedia?: WhiteboardEditorFeatures['renderMedia'];
  readonly onApplied: (receipt: AppliedEdit, ids?: readonly string[]) => void;
  readonly onToolChange: (tool: BoardTool) => void;
  readonly onCanvasFocus: () => void;
  readonly singleKeys: boolean;
  readonly penColor: string;
  readonly onPenColorChange: (color: string) => void;
  readonly onAddSvg?: () => void;
  readonly onAddLink?: () => void;
  readonly placementPoint: () => { readonly x: number; readonly y: number } | undefined;
  readonly onUploadReady: (upload: BoardMediaUpload | undefined) => void;
}

export function WorkspaceToolbar({
  boardId,
  tool,
  viewport,
  viewportFeed,
  visible,
  canInsertImage,
  mediaPaused,
  canEditGeometry,
  renderMedia,
  onApplied,
  onToolChange,
  onCanvasFocus,
  singleKeys,
  penColor,
  onPenColorChange,
  onAddSvg,
  onAddLink,
  placementPoint,
  onUploadReady,
}: WorkspaceToolbarProps) {
  const presentedViewport = useViewportFeed(viewport, renderMedia ? viewportFeed : undefined);
  if (!visible && !renderMedia) {
    return null;
  }

  function renderTools(mediaAction?: BoardMediaAction) {
    return (
      <BoardToolbar
        tool={tool}
        onToolChange={onToolChange}
        canEditGeometry={canEditGeometry}
        onCanvasFocus={onCanvasFocus}
        mediaAction={mediaAction}
        singleKeys={singleKeys}
        penColor={penColor}
        onPenColorChange={onPenColorChange}
        onAddSvg={onAddSvg}
        onAddLink={onAddLink}
      />
    );
  }

  return renderMedia
    ? renderMedia({
        boardId,
        canEdit: canInsertImage,
        paused: mediaPaused || !visible,
        viewport: presentedViewport,
        placementPoint,
        onUploadReady,
        renderTools,
        onApplied: (receipt) =>
          onApplied(
            receipt,
            receipt.objects.map(({ id }) => id),
          ),
        onExitPlacement: () => onToolChange('select'),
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

interface WorkspaceExportProps {
  readonly anchor?: HTMLButtonElement;
  readonly context: BoardExportContext;
  readonly render?: WhiteboardEditorFeatures['renderExport'];
  readonly onClose: () => void;
  readonly onLanSharingChange: (active: boolean) => void;
}

export function WorkspaceExport({
  anchor,
  context,
  render,
  onClose,
  onLanSharingChange,
}: WorkspaceExportProps) {
  if (!render) {
    return null;
  }

  return render({
    anchor: anchor ?? null,
    context,
    onLanSharingChange,
    onRequestClose: onClose,
    restoreFocus: () => anchor?.focus({ preventScroll: true }),
  });
}
