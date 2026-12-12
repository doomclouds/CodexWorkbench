import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type {
  CanvasFitScope,
  CanvasHandle,
  CanvasPoint,
  CanvasViewport,
  CanvasViewportRequest,
  CanvasViewportSize,
} from '../../ui/domain/canvas/index.js';
import { isTodoOverview } from '../../ui/domain/objects/todo/index.js';
import type { projectScene } from './canvas-projection.js';
import type { BoardViewContext, WhiteboardEditorFeatures } from './board-features.js';
import { useBoardPresentation } from './use-board-presentation.js';
import { createWorkspaceFeed, useViewportFeed } from './viewport-feed.js';
import type { WorkspaceViewportFeed } from './viewport-feed.js';

type SceneObjects = NonNullable<ReturnType<typeof projectScene>>['objectsById'];
type BoardViewportChange =
  | { readonly fit: CanvasFitScope }
  | { readonly zoom: number }
  | { readonly viewport: CanvasViewport };

interface BoardViewReporterProps extends BoardViewContext {
  readonly viewportFeed: WorkspaceViewportFeed;
  readonly enabled: boolean;
  readonly onViewContext?: WhiteboardEditorFeatures['onViewContext'];
}

export function BoardViewReporter({
  boardId,
  selectedIds,
  viewport,
  viewportFeed,
  focusedObjectId,
  returnViewport,
  enabled,
  onViewContext,
}: BoardViewReporterProps) {
  const { x, y, zoom } = useViewportFeed(
    viewport,
    enabled && onViewContext ? viewportFeed : undefined,
  );
  const publish = useEffectEvent((context: BoardViewContext | undefined) =>
    onViewContext?.(context),
  );
  useEffect(() => {
    publish(
      enabled
        ? { boardId, selectedIds, viewport: { x, y, zoom }, focusedObjectId, returnViewport }
        : undefined,
    );
  }, [boardId, selectedIds, x, y, zoom, focusedObjectId, returnViewport, enabled]);
  useEffect(() => () => publish(undefined), []);

  return null;
}

export function readInitialWorkspaceView(
  initial: WhiteboardEditorFeatures['initialBoardView'],
  boardId: string,
  objectsById: SceneObjects,
) {
  const restored = initial?.boardId === boardId ? initial : undefined;
  const savedFocus = restored?.focusedObjectId;
  const returnViewport = restored?.returnViewport;
  const focus =
    savedFocus && objectsById.has(savedFocus) ? { id: savedFocus, returnViewport } : undefined;
  const viewport =
    savedFocus && !focus ? (returnViewport ?? restored?.viewport) : restored?.viewport;
  const viewportRequest: CanvasViewportRequest | undefined =
    focus && !viewport ? { fit: 'auto', requestId: '0' } : undefined;

  return {
    selectedIds: restored?.selectedIds ?? [],
    viewport,
    viewportRequest,
    focus,
  };
}

export function useWorkspaceViewport(
  initial: ReturnType<typeof readInitialWorkspaceView>,
  objectsById: SceneObjects,
  canFollow: boolean,
) {
  const canvasRef = useRef<CanvasHandle>(null);
  const [canvasArea, setCanvasArea] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewportState] = useState<CanvasViewport>(
    () => initial.viewport ?? { x: 0, y: 0, zoom: 1 },
  );
  const [viewportFeed] = useState(() => createWorkspaceFeed(viewport));
  const publishedViewport = useRef(viewport);
  const setViewport = useCallback(
    (next: CanvasViewport) => {
      viewportFeed.update(next);
      publishedViewport.current = next;
      setViewportState(next);
    },
    [viewportFeed],
  );
  useEffect(() => {
    if (!canvasArea) {
      return;
    }

    function publishBeforeInput() {
      const latest = viewportFeed.read();
      if (latest !== publishedViewport.current) {
        setViewport(latest);
      }
    }

    canvasArea.addEventListener('pointerdown', publishBeforeInput, true);
    canvasArea.addEventListener('keydown', publishBeforeInput, true);

    return () => {
      canvasArea.removeEventListener('pointerdown', publishBeforeInput, true);
      canvasArea.removeEventListener('keydown', publishBeforeInput, true);
    };
  }, [canvasArea, setViewport, viewportFeed]);
  const [viewportSize, setViewportSize] = useState<CanvasViewportSize>();
  const [detachSequence, setDetachSequence] = useState(0);
  const [viewportRequest, setViewportRequest] = useState<CanvasViewportRequest | undefined>(
    initial.viewportRequest,
  );

  function requestViewport(request: BoardViewportChange) {
    setViewportRequest((current) => ({
      ...request,
      requestId: String(Number(current?.requestId ?? 0) + 1),
    }));
  }

  function detachFollow() {
    if (canFollow) {
      setDetachSequence((sequence) => sequence + 1);
    }
  }

  function manualFit(fit: CanvasFitScope) {
    detachFollow();
    requestViewport({ fit });
  }

  function restoreViewport(restored: CanvasViewport) {
    requestViewport({ viewport: restored });
  }

  function focusCanvas() {
    canvasRef.current?.focus();
  }

  function focusWorldPoint(point: CanvasPoint) {
    const center = placementPoint();
    if (center) {
      const { zoom } = viewportFeed.read();
      restoreViewport({
        x: center.x - point.x * zoom,
        y: center.y - point.y * zoom,
        zoom,
      });
    }
  }

  function fitPresentation() {
    requestViewport({ fit: 'auto' });
  }

  const presentation = useBoardPresentation({
    objects: objectsById,
    readViewport: viewportFeed.read,
    initialFocus: initial.focus,
    onRestore: restoreViewport,
    onFit: fitPresentation,
    focusCanvas,
    findViewingTrigger: () =>
      canvasArea?.querySelector<HTMLButtonElement>('.whiteboard-chrome__selection-viewing') ??
      undefined,
  });

  function focusContentObject(id: string) {
    const object = objectsById.get(id);
    const { scope, exit } = presentation;
    if (!object || scope?.focusObjectId === id) {
      return;
    }

    if (scope) {
      exit();
    }
    const { geometry, kind } = object;
    const { width, height } = geometry;
    const { zoom } = viewportFeed.read();
    if (kind === 'todo' && isTodoOverview(width * zoom, height * zoom)) {
      const fit = () => canvasRef.current?.fitToObjects([id]);
      if (scope) {
        requestAnimationFrame(fit);
      } else {
        fit();
      }
      return;
    }

    focusWorldPoint({ x: geometry.x + geometry.width / 2, y: geometry.y + geometry.height / 2 });
  }

  function placementPoint() {
    const bounds = canvasArea?.getBoundingClientRect();
    return bounds && { x: bounds.width / 2, y: bounds.height / 2 };
  }

  function worldCenter(): CanvasPoint {
    const center = placementPoint();
    const { x, y, zoom } = viewportFeed.read();

    return {
      x: ((center?.x ?? 0) - x) / zoom,
      y: ((center?.y ?? 0) - y) / zoom,
    };
  }

  return {
    ...presentation,
    canvasArea,
    setCanvasArea,
    viewport,
    viewportFeed,
    viewportSize,
    detachSequence,
    detachFollow,
    requestViewport,
    restoreViewport,
    manualFit,
    focusCanvas,
    focusWorldPoint,
    focusContentObject,
    placementPoint,
    worldCenter,
    canvas: {
      ref: canvasRef,
      initialViewport: initial.viewport,
      viewportRequest,
      presentation: presentation.scope,
      onClosePresentation: presentation.exit,
      onViewportChange: setViewport,
      onViewportSizeChange: setViewportSize,
    },
    viewing: {
      onZoom: (zoom: number) => requestViewport({ zoom }),
      onFit: fitPresentation,
      onExit: presentation.exit,
      onCanvasFocus: focusCanvas,
    },
    manualZoom: (zoom: number) => {
      detachFollow();
      requestViewport({ zoom });
    },
  };
}
