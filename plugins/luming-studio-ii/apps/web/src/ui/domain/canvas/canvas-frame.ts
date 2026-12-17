import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import type {
  CanvasCreateIntent,
  CanvasDuplicateIntent,
  CanvasEditIntent,
  CanvasMoveIntent,
  CanvasPoint,
  CanvasProps,
  CanvasRect,
  CanvasViewport,
} from './contracts.js';
import type { AlignmentGuide } from './gestures/index.js';
import { useCanvasCamera } from './canvas-camera.js';
import { getViewportBounds, normalizeViewport, rectContainsRect } from './viewport/index.js';
import type { CanvasViewportSize } from './viewport/index.js';

type CanvasRoot = RefObject<HTMLDivElement | null>;

export interface CanvasFrame {
  viewport: CanvasViewport;
  continuousZoom?: boolean;
  panning?: boolean;
  localMove?: CanvasMoveIntent;
  gesturePointer?: CanvasPoint;
  preview?: Extract<CanvasEditIntent, { changes: readonly unknown[] }>;
  draft?: CanvasCreateIntent | CanvasDuplicateIntent;
  placementHover?: { requestId: string; point: CanvasPoint };
  marquee?: CanvasRect;
  guides?: readonly AlignmentGuide[];
  ports?: readonly CanvasPoint[];
  activePort?: CanvasPoint;
}

interface ScheduledFrame {
  view: Window;
  id: number;
}

export interface CanvasFrameController {
  read: () => CanvasFrame;
  preparePan: () => void;
  update: (next: CanvasFrame, timing?: 'now' | 'frame') => void;
  draw: (resolve: () => CanvasFrame) => void;
}

interface CanvasFrameSnapshot {
  frame: CanvasFrame;
  viewportRequestId?: string;
  detailZoom: number;
}

function detailZoomAfter(previous: number, next: CanvasFrame, settled: boolean) {
  const { zoom } = next.viewport;
  const jumped = Math.max(zoom / previous, previous / zoom) >= 2;

  return settled || !next.continuousZoom || jumped ? zoom : previous;
}

function sameBareViewport(previous: CanvasFrame, next: CanvasFrame) {
  const bare = Object.keys(previous).length === 1 && Object.keys(next).length === 1;

  return bare && previous.viewport === next.viewport;
}

function continueZoomDuringPan(next: CanvasFrame, previous: CanvasViewport, zoomActive: boolean) {
  const { viewport } = next;
  const zoomChanged = viewport.zoom !== previous.zoom;
  if (!next.panning || (!zoomActive && !zoomChanged)) {
    return next;
  }

  const stationary = !zoomChanged && viewport.x === previous.x && viewport.y === previous.y;
  return { ...next, continuousZoom: true, viewport: stationary ? previous : viewport };
}

export function useCanvasFrame(
  root: CanvasRoot,
  props: CanvasProps,
  size: CanvasViewportSize,
  keepStaticWindow: boolean,
) {
  const {
    initialViewport,
    onViewportChange,
    onViewportPreview,
    onZoomActivity,
    immediateStaticZoom,
  } = props;
  const animateZoom = useMemo(() => {
    const { objects } = props.scene;

    return (
      objects.length >= 64 && objects.every(({ kind }) => kind === 'document' || kind === 'todo')
    );
  }, [props.scene]);
  const finishZoom = useRef<((viewport: CanvasViewport) => void) | undefined>(undefined);
  const notifyZoomSettled = useCallback((viewport: CanvasViewport) => {
    finishZoom.current?.(viewport);
  }, []);
  const scheduled = useRef<ScheduledFrame | null>(null);
  const framePending = useCallback(() => scheduled.current !== null, []);
  const { grid, world, present, preparePan } = useCanvasCamera(
    animateZoom,
    notifyZoomSettled,
    framePending,
    props.immediateStaticZoom,
    Boolean(props.onZoomActivity),
  );
  const retain =
    (animateZoom || keepStaticWindow) &&
    !props.presentation &&
    !props.annotationActive &&
    props.selection.length === 0 &&
    !props.editObjectRequest;
  const shouldHoldViewport = useCallback(
    (previous: CanvasViewport, next: CanvasViewport) => {
      if (!retain || next.zoom / previous.zoom >= 2 || next.zoom <= previous.zoom) {
        return false;
      }

      return rectContainsRect(getViewportBounds(previous, size), getViewportBounds(next, size));
    },
    [retain, size],
  );
  const retainedViewportRef = useRef<(viewport: CanvasViewport) => void>(undefined);
  const [snapshot, setSnapshot] = useState<CanvasFrameSnapshot>(() => {
    const viewport = normalizeViewport(initialViewport);

    return { frame: { viewport }, detailZoom: viewport.zoom };
  });
  const { frame, viewportRequestId, detailZoom } = snapshot;
  const current = useRef(frame);
  const appliedRequest = useRef<string | undefined>(undefined);
  const committed = useRef(frame);
  const rendered = useRef(frame);
  const canHoldViewport = useRef(shouldHoldViewport);
  const viewportObserver = useRef(onViewportChange);
  const previewObserver = useRef(onViewportPreview);
  const reportedViewport = useRef<CanvasViewport | undefined>(undefined);
  const committedDetail = useRef(detailZoom);
  useLayoutEffect(() => {
    committedDetail.current = detailZoom;
  }, [detailZoom]);
  const drawing = useRef<(() => CanvasFrame) | undefined>(undefined);
  const zoomActive = useRef(false);

  const reportZoomActivity = useCallback(
    (active: boolean) => {
      if (zoomActive.current !== active) {
        zoomActive.current = active;
        onZoomActivity?.(active);
      }
    },
    [onZoomActivity],
  );
  useEffect(() => () => reportZoomActivity(false), [reportZoomActivity]);

  const publish = useCallback((next: CanvasFrame, settled = false) => {
    rendered.current = next;
    const viewportRequestId = appliedRequest.current;
    const detailZoom = detailZoomAfter(committedDetail.current, next, settled);
    setSnapshot((previous) => {
      const sameFrame = previous.frame === next && previous.viewportRequestId === viewportRequestId;

      return sameFrame && previous.detailZoom === detailZoom
        ? previous
        : { frame: next, viewportRequestId, detailZoom };
    });
  }, []);

  const reportViewport = useCallback((viewport: CanvasViewport) => {
    if (reportedViewport.current !== viewport) {
      reportedViewport.current = viewport;
      viewportObserver.current?.(viewport);
    }
  }, []);

  useLayoutEffect(() => {
    viewportObserver.current = onViewportChange;
    const wasPreviewing = Boolean(previewObserver.current);
    previewObserver.current = onViewportPreview;
    const latest = committed.current;
    const previewEnded = wasPreviewing && !onViewportPreview;
    if (previewEnded && reportedViewport.current !== latest.viewport) {
      publish(latest);
      reportViewport(latest.viewport);
    }
  }, [onViewportChange, onViewportPreview, publish, reportViewport]);

  const publishSettledViewport = useCallback(
    (viewport: CanvasViewport) => {
      const latest = committed.current;
      if (latest.viewport === viewport) {
        startTransition(() => {
          reportZoomActivity(false);
          publish(latest, true);
        });
        reportViewport(viewport);
      }
    },
    [publish, reportViewport, reportZoomActivity],
  );

  useLayoutEffect(() => {
    canHoldViewport.current = shouldHoldViewport;
    const latest = committed.current;
    const visible = rendered.current;
    if (latest !== visible && !shouldHoldViewport(visible.viewport, latest.viewport)) {
      publish(latest);
      reportViewport(latest.viewport);
    }
  }, [publish, reportViewport, shouldHoldViewport]);

  useEffect(() => {
    reportViewport(committed.current.viewport);
  }, [reportViewport]);

  const clearSchedule = useCallback(() => {
    const pending = scheduled.current;
    if (pending) {
      pending.view.cancelAnimationFrame(pending.id);
      scheduled.current = null;
    }
  }, []);

  useEffect(() => clearSchedule, [clearSchedule]);

  const commit = useCallback(() => {
    scheduled.current = null;
    const resolve = drawing.current;
    drawing.current = undefined;
    if (resolve) {
      current.current = resolve();
      if (sameBareViewport(committed.current, current.current)) {
        return;
      }
    }

    const frame = continueZoomDuringPan(
      current.current,
      committed.current.viewport,
      zoomActive.current,
    );

    const trackZoom = onZoomActivity || !immediateStaticZoom;
    if (
      trackZoom &&
      (!frame.continuousZoom || frame.viewport.zoom !== committed.current.viewport.zoom)
    ) {
      reportZoomActivity(Boolean(frame.continuousZoom));
    }
    committed.current = frame;
    present(frame.viewport, frame.continuousZoom);
    const liveDetail = immediateStaticZoom && frame.continuousZoom;
    const retainWindow =
      frame.continuousZoom && canHoldViewport.current(rendered.current.viewport, frame.viewport);

    if (!retainWindow) {
      publish(frame, liveDetail);
    } else if (liveDetail) {
      retainedViewportRef.current?.(frame.viewport);
    }

    const preview = retainWindow ? previewObserver.current : undefined;
    if (preview) {
      preview(frame.viewport);
    } else {
      reportViewport(frame.viewport);
    }
  }, [immediateStaticZoom, onZoomActivity, present, publish, reportViewport, reportZoomActivity]);

  const schedule = useCallback(() => {
    const view = root.current?.ownerDocument.defaultView;
    if (!view?.requestAnimationFrame) {
      commit();
    } else if (!scheduled.current) {
      scheduled.current = { view, id: view.requestAnimationFrame(commit) };
    }
  }, [root, commit]);

  const read = useCallback(() => current.current, []);
  const update = useCallback(
    (next: CanvasFrame, timing: 'now' | 'frame' = 'frame') => {
      drawing.current = undefined;
      current.current = next;
      if (timing === 'now') {
        clearSchedule();
        commit();
        return;
      }

      schedule();
    },
    [clearSchedule, commit, schedule],
  );
  const draw = useCallback(
    (resolve: () => CanvasFrame) => {
      drawing.current = resolve;
      schedule();
    },
    [schedule],
  );

  function applyViewportRequest(id: string, viewport: CanvasViewport) {
    appliedRequest.current = id;
    update({ viewport }, 'now');
  }

  useLayoutEffect(() => {
    finishZoom.current = publishSettledViewport;
  }, [publishSettledViewport]);

  return {
    world,
    grid,
    present,
    preparePan,
    retainedViewportRef,
    frame,
    viewportRequestId,
    detailZoom,
    applyViewportRequest,
    read,
    update,
    draw,
  };
}

export function useCanvasSize(root: CanvasRoot): CanvasViewportSize {
  const [size, setSize] = useState<CanvasViewportSize>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = root.current;
    const view = element?.ownerDocument.defaultView;
    if (!element || !view) {
      return;
    }

    const container = element;
    function measure() {
      const { width, height } = container.getBoundingClientRect();
      setSize((current) => {
        if (width === current.width && height === current.height) {
          return current;
        }

        return { width, height };
      });
    }

    measure();
    const observer =
      typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(measure) : undefined;
    observer?.observe(element);
    view.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      view.removeEventListener('resize', measure);
    };
  }, [root]);

  return size;
}
