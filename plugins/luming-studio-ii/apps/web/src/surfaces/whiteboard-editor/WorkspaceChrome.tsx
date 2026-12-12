import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import type { BoardEditReceipt } from '../../data/whiteboard/index.js';
import { Canvas, type CanvasProps, type CanvasViewport } from '../../ui/domain/canvas/index.js';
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
import { useViewportFeed } from './viewport-feed.js';
import type { WorkspaceViewportFeed } from './viewport-feed.js';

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
