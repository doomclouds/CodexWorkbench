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

type WorkspaceHandlers = Pick<
  CanvasProps,
  | 'onToolChange'
  | 'onContextMenu'
  | 'onOpenNativeSource'
  | 'onOpenPresentation'
  | 'onClosePresentation'
  | 'onObjectIntent'
>;

interface WorkspaceCanvasProps {
  readonly viewOnly: boolean;
  readonly input: CanvasProps & Required<WorkspaceHandlers>;
}

function ignoreSelection() {
  return undefined;
}

const MemoCanvas = memo(Canvas);

export function WorkspaceCanvas({ viewOnly, input }: WorkspaceCanvasProps) {
  const { annotationActive: annotating } = input;
  const current = useRef(input);
  useLayoutEffect(() => {
    current.current = input;
  }, [input]);

  const callbacks = useMemo(
    () =>
      ({
        onSelectionChange: (ids) => current.current.onSelectionChange(ids),
        onToolChange: (tool) => current.current.onToolChange(tool),
        onContextMenu: (anchor, ids) => current.current.onContextMenu(anchor, ids),
        onEditIntent: (intent) => current.current.onEditIntent(intent),
        onObjectIntent: (intent) => current.current.onObjectIntent(intent),
        onAnnotateContent: (id, request) => current.current.onAnnotateContent?.(id, request),
        onOpenNativeSource: (source) => current.current.onOpenNativeSource(source),
        onOpenPresentation: (ids) => current.current.onOpenPresentation(ids),
        onClosePresentation: () => current.current.onClosePresentation(),
        onViewportPreview: (viewport) => current.current.onViewportPreview?.(viewport),
        onWorldPointerChange: (point) => current.current.onWorldPointerChange?.(point),
        onGesturePreviewChange: (preview) => current.current.onGesturePreviewChange?.(preview),
      }) satisfies Partial<CanvasProps>,
    [],
  );

  const selectionActions =
    input.selection.length === 0 || annotating ? undefined : input.selectionActions;
  const blocked = viewOnly || annotating;

  return (
    <MemoCanvas
      {...input}
      {...callbacks}
      selection={viewOnly ? [] : input.selection}
      tool={viewOnly ? 'select' : input.tool}
      pendingEdits={viewOnly ? undefined : input.pendingEdits}
      onSelectionChange={blocked ? ignoreSelection : callbacks.onSelectionChange}
      canEdit={input.canEdit && !annotating}
      canDraw={input.canDraw && !blocked}
      hasContentEditPermission={input.canEdit}
      selectionActions={selectionActions}
      onContextMenu={blocked ? undefined : callbacks.onContextMenu}
      onAnnotateContent={input.onAnnotateContent && callbacks.onAnnotateContent}
      onViewportPreview={input.onViewportPreview && callbacks.onViewportPreview}
      onWorldPointerChange={input.onWorldPointerChange && callbacks.onWorldPointerChange}
      onGesturePreviewChange={input.onGesturePreviewChange && callbacks.onGesturePreviewChange}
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
