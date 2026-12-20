import { useLayoutEffect, useState, type MouseEvent } from 'react';
import type { WhiteboardObject } from '../../data/whiteboard/index.js';
import type {
  CanvasGeometry,
  CanvasPresentation,
  CanvasProps,
  CanvasRect,
  CanvasViewport,
  CanvasViewportSize,
} from '../../ui/domain/canvas/index.js';
import type { BoardFeedbackFrame } from './board-features.js';
import { isCanvasAnnotationTarget } from './canvas-annotation.js';
import type { projectPayloads, projectScene } from './canvas-projection.js';
import { useAnnotationRange } from './use-annotation-range.js';

type SceneProjection = NonNullable<ReturnType<typeof projectScene>>;

function feedbackCoordinates(
  viewport: CanvasViewport,
  geometry: CanvasGeometry | undefined,
  size: CanvasViewportSize | undefined,
): BoardFeedbackFrame['viewport'] {
  if (!geometry || !size || size.width <= 0) {
    return viewport;
  }

  const zoom = size.width / geometry.width;
  const zoomY = size.height / geometry.height;
  return { x: -geometry.x * zoom, y: -geometry.y * zoomY, zoom, zoomY };
}

export function readFeedbackView(
  scope: CanvasPresentation | undefined,
  projection: SceneProjection,
  viewport: CanvasViewport,
  viewportSize: CanvasViewportSize | undefined,
  history: boolean,
) {
  const focusedObjectId = scope?.focusObjectId;
  const documentReading = Boolean(focusedObjectId);
  const geometry = focusedObjectId
    ? projection.objectsById.get(focusedObjectId)?.geometry
    : undefined;

  return {
    documentReading,
    focusedObjectId,
    viewport: feedbackCoordinates(viewport, geometry, viewportSize),
    hidingFeedback: history || Boolean(scope && !documentReading),
  };
}

function equalBounds(previous: CanvasRect, next: CanvasRect) {
  const sameOrigin = previous.x === next.x && previous.y === next.y;
  const sameSize = previous.width === next.width && previous.height === next.height;

  return sameOrigin && sameSize;
}

export function useReadingFeedbackBounds(
  canvas: HTMLDivElement | null,
  paper: HTMLDivElement | null,
) {
  const [measurement, setMeasurement] = useState<{ paper: HTMLDivElement; bounds: CanvasRect }>();
  useLayoutEffect(() => {
    const scroll = paper?.parentElement;
    if (!canvas || !paper || !scroll) {
      return;
    }

    const measure = () => {
      const origin = canvas.getBoundingClientRect();
      const page = paper.getBoundingClientRect();
      const frame = scroll.getBoundingClientRect();
      const left = Math.max(origin.left, page.left, frame.left);
      const top = Math.max(origin.top, page.top, frame.top);
      const bounds = {
        x: left - origin.left,
        y: top - origin.top,
        width: Math.max(0, Math.min(origin.right, page.right, frame.right) - left),
        height: Math.max(0, Math.min(origin.bottom, page.bottom, frame.bottom) - top),
      };
      setMeasurement((previous) =>
        previous?.paper === paper && equalBounds(previous.bounds, bounds)
          ? previous
          : { paper, bounds },
      );
    };

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(canvas);
    observer?.observe(paper);
    observer?.observe(scroll);
    scroll.addEventListener('scroll', measure, { passive: true });
    measure();

    return () => {
      observer?.disconnect();
      scroll.removeEventListener('scroll', measure);
    };
  }, [canvas, paper]);

  return measurement && measurement.paper === paper ? measurement.bounds : null;
}

interface WorkspaceAnnotationOptions {
  readonly canComment: boolean;
  readonly feedbackEnabled: boolean;
  readonly documentReading: boolean;
  readonly viewport: BoardFeedbackFrame['viewport'];
  readonly canvasArea: HTMLDivElement | null;
  readonly objects: readonly WhiteboardObject[];
  readonly objectsById: SceneProjection['objectsById'];
  readonly revision: bigint;
  readonly payloadById: ReturnType<typeof projectPayloads>['payloadById'];
  readonly selection: readonly string[];
  readonly onActivate: () => void;
  readonly onToggle: () => void;
  readonly onExit: () => void;
}

export function useWorkspaceAnnotation({
  canComment,
  feedbackEnabled,
  documentReading,
  viewport,
  canvasArea,
  objects,
  objectsById,
  revision,
  payloadById,
  selection,
  onActivate,
  onToggle,
  onExit,
}: WorkspaceAnnotationOptions) {
  const [annotationActive, setAnnotationActive] = useState(false);
  const [unresolvedFeedback, setUnresolvedFeedback] = useState(false);
  const [annotationRequest, setAnnotationRequest] =
    useState<BoardFeedbackFrame['annotationRequest']>();
  const [contentAnnotationRequest, setContentAnnotationRequest] =
    useState<BoardFeedbackFrame['contentAnnotationRequest']>();
  const [pointAnnotationRequest, setPointAnnotationRequest] =
    useState<BoardFeedbackFrame['pointAnnotationRequest']>();

  const enabled = canComment && feedbackEnabled;

  function changeAnnotation(active: boolean) {
    if (active) {
      onActivate();
    } else {
      annotationRange.cancel();
      onExit();
    }

    setAnnotationActive(active);
  }

  function handleToggleAnnotation() {
    onToggle();
    changeAnnotation(!annotationActive);
  }

  const annotationRange = useAnnotationRange({
    enabled: canComment && annotationActive && !documentReading,
    viewport,
    objects,
    revision,
  });

  function handleCanvasAnnotation(event: MouseEvent<HTMLDivElement>) {
    const accepting = canComment && annotationActive && event.detail > 0;
    const hit = !event.defaultPrevented && isCanvasAnnotationTarget(event.target);
    if (annotationRange.takeClickSuppression() || !accepting || !hit) {
      return;
    }

    const bounds = canvasArea?.getBoundingClientRect();
    if (!bounds) {
      return;
    }

    event.preventDefault();
    const x = (event.clientX - bounds.left - viewport.x) / viewport.zoom;
    const y = (event.clientY - bounds.top - viewport.y) / (viewport.zoomY ?? viewport.zoom);
    setPointAnnotationRequest((current) => ({
      sequence: (current?.sequence ?? 0) + 1,
      point: { x, y },
    }));
  }

  function handleAnnotateSelection() {
    if (selection.length > 1) {
      annotationRange.annotateSelected(selection);
      return;
    }
    const [objectId] = selection;
    if (objectId) {
      setAnnotationRequest((current) => ({ objectId, sequence: (current?.sequence ?? 0) + 1 }));
    }
  }

  const attachContentAnnotation: NonNullable<CanvasProps['onAnnotateContent']> = (id, request) => {
    const version = payloadById.get(id)?.version;
    const object = objectsById.get(id);
    if (!canComment || !object || version === undefined) {
      return;
    }

    const { u, v, target: content, excerpt } = request;
    if (content.kind === 'object') {
      setAnnotationRequest((current) => ({
        objectId: id,
        sequence: (current?.sequence ?? 0) + 1,
        u,
        v,
      }));

      return;
    }

    setContentAnnotationRequest((current) => ({
      sequence: (current?.sequence ?? 0) + 1,
      excerpt,
      target: {
        kind: 'content',
        objectId: id,
        geometryVersion: BigInt(object.version),
        payloadVersion: BigInt(version),
        u,
        v,
        content,
      },
    }));
  };

  return {
    active: annotationActive,
    unresolved: unresolvedFeedback,
    unavailable: feedbackEnabled && !canComment ? '当前仅可查看备注' : '当前白板服务暂未提供此操作',
    reset: () => setAnnotationActive(false),
    range: annotationRange,
    onClick: handleCanvasAnnotation,
    onAnnotateContent: enabled ? attachContentAnnotation : undefined,
    onToggleAnnotation: enabled ? handleToggleAnnotation : undefined,
    onAnnotate: enabled ? handleAnnotateSelection : undefined,
    feedback: {
      annotationActive,
      onUnresolvedChange: setUnresolvedFeedback,
      onAnnotationActiveChange: changeAnnotation,
      annotationRequest,
      contentAnnotationRequest,
      pointAnnotationRequest,
      selectionAnnotationRequest: annotationRange.request,
    },
  };
}
