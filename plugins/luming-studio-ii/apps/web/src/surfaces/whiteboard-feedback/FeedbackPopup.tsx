import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import type { FeedbackPoint } from '../../data/feedback/index.js';
import type { CanvasRect } from '../../ui/domain/canvas/index.js';
import {
  commentPopupGutter,
  commentPopupWidth,
  clusterPopupWidth,
  draftPopupWidth,
  placeComment,
  placeCommentCluster,
  placeDraft,
} from './feedback-layer-position.js';

interface FeedbackPopupProps {
  readonly kind: 'list' | 'pin' | 'draft' | 'cluster';
  readonly label: string;
  readonly anchor?: HTMLElement | null;
  readonly canvas: RefObject<HTMLDivElement | null>;
  readonly point?: FeedbackPoint;
  readonly draftOffset?: number;
  readonly readingBounds?: CanvasRect;
  readonly onClose: () => void;
  readonly onOutside?: () => void;
  readonly restoreFocus?: () => void;
  readonly children: ReactNode;
}

function addPixelPosition(
  layer: HTMLElement,
  position: { left: number; top: number; maxHeight: number },
) {
  layer.style.left = position.left + 'px';
  layer.style.top = position.top + 'px';
  layer.style.maxHeight = position.maxHeight + 'px';
}

function clusterAnchor(
  anchor: HTMLElement | null | undefined,
  canvas: DOMRect,
  viewportWidth: number,
) {
  if (anchor?.isConnected) {
    return anchor.getBoundingClientRect();
  }

  return new DOMRect(canvas.right || viewportWidth - 12, canvas.top + 2, 0, 0);
}

function visibleCanvas(bounds: DOMRectReadOnly, viewport: { width: number; height: number }) {
  if (!(bounds.width > 0 && bounds.height > 0)) {
    return { left: 0, top: 0, ...viewport };
  }

  const left = Math.max(0, bounds.left);
  const top = Math.max(0, bounds.top);

  return {
    left,
    top,
    width: Math.max(0, Math.min(viewport.width, bounds.right) - left),
    height: Math.max(0, Math.min(viewport.height, bounds.bottom) - top),
  };
}

function placeDraftClearOfControls(
  canvas: HTMLDivElement,
  point: FeedbackPoint,
  size: { width: number; height: number },
  viewport: ReturnType<typeof visibleCanvas>,
  offset: number,
) {
  const position = placeDraft(point, size, viewport, offset);
  const host = canvas.closest('[data-canvas-toolbar-scope]');
  const left = viewport.left + position.left;
  const top = viewport.top + position.top;
  const right = left + size.width;
  const bottom = top + Math.min(size.height, position.maxHeight);
  let availableHeight = viewport.height;

  for (const control of host?.querySelectorAll('[data-canvas-toolbar-obstacle]') ?? []) {
    const bounds = control.getBoundingClientRect();
    const lowerControl = bounds.height > 0 && bounds.top > viewport.top + viewport.height / 2;
    const overlapInline = left < bounds.right && right > bounds.left;
    const overlapBlock = top < bounds.bottom && bottom + commentPopupGutter > bounds.top;
    if (lowerControl && overlapInline && overlapBlock) {
      availableHeight = Math.min(availableHeight, bounds.top - viewport.top);
    }
  }

  if (availableHeight < viewport.height) {
    return placeDraft(
      { ...point, y: Math.min(point.y, availableHeight) },
      size,
      { ...viewport, height: availableHeight },
      offset,
    );
  }

  return position;
}

function positionPopup(
  layer: HTMLElement,
  canvas: HTMLDivElement,
  kind: Exclude<FeedbackPopupProps['kind'], 'list'>,
  anchor: HTMLElement | null | undefined,
  point: FeedbackPoint | undefined,
  readingBounds: CanvasRect | undefined,
  draftOffset: number,
) {
  const view = layer.ownerDocument.defaultView;
  if (!view) {
    return;
  }

  const viewport = { width: view.innerWidth, height: view.innerHeight };
  const bounds = canvas.getBoundingClientRect();
  const anchored = kind === 'cluster';
  const region = readingBounds
    ? new DOMRect(
        bounds.left + readingBounds.x,
        bounds.top + readingBounds.y,
        readingBounds.width,
        readingBounds.height,
      )
    : bounds;
  const canvasViewport = visibleCanvas(region, viewport);
  if (!anchored) {
    layer.style.maxWidth = Math.max(0, canvasViewport.width - commentPopupGutter * 2) + 'px';
  }
  const frame = layer.getBoundingClientRect();
  const contentHeight = layer.firstElementChild?.scrollHeight || frame.height;
  const kindWidth = { cluster: clusterPopupWidth, draft: draftPopupWidth, pin: commentPopupWidth }[
    kind
  ];
  const availableWidth = anchored
    ? viewport.width - 24
    : canvasViewport.width - commentPopupGutter * 2;
  const width = frame.width || Math.max(0, Math.min(kindWidth, availableWidth));
  const size = { width, height: contentHeight + (kind === 'draft' ? 0 : 2) };
  if (anchored) {
    const position = placeCommentCluster(
      clusterAnchor(anchor, bounds, viewport.width),
      size,
      viewport,
    );
    addPixelPosition(layer, position);
    layer.dataset.above = String(position.above);
    layer.style.setProperty('--feedback-popup-arrow', position.arrow + 'px');
    return;
  }

  if (point) {
    const local = {
      x: Math.max(0, Math.min(canvasViewport.width, bounds.left + point.x - canvasViewport.left)),
      y: Math.max(0, Math.min(canvasViewport.height, bounds.top + point.y - canvasViewport.top)),
    };
    const position =
      kind === 'draft'
        ? placeDraftClearOfControls(canvas, local, size, canvasViewport, draftOffset)
        : placeComment(local, size, canvasViewport);
    layer.toggleAttribute('data-constrained', size.height > position.maxHeight);
    addPixelPosition(layer, {
      left: position.left + canvasViewport.left,
      top: position.top + canvasViewport.top,
      maxHeight: position.maxHeight,
    });
  }
}

export function FeedbackPopup({
  kind,
  label,
  anchor,
  canvas,
  point,
  draftOffset = 0,
  readingBounds,
  onClose,
  onOutside,
  restoreFocus,
  children,
}: FeedbackPopupProps) {
  const root = useRef<HTMLDivElement>(null);
  const place = useEffectEvent(() => {
    if (kind !== 'list' && root.current && canvas.current) {
      positionPopup(root.current, canvas.current, kind, anchor, point, readingBounds, draftOffset);
    }
  });
  const closeFromOutside = useEffectEvent(() => onOutside?.());
  const restore = useEffectEvent(() => restoreFocus?.());

  useLayoutEffect(() => {
    place();
  }, [
    kind,
    anchor,
    canvas,
    point?.x,
    point?.y,
    readingBounds?.x,
    readingBounds?.y,
    readingBounds?.width,
    readingBounds?.height,
    draftOffset,
  ]);

  useLayoutEffect(() => {
    const layer = root.current;
    if (!layer) {
      return;
    }

    if (!layer.contains(layer.ownerDocument.activeElement)) {
      layer.focus({ preventScroll: true });
    }

    return () => {
      const { activeElement, body } = layer.ownerDocument;
      if (activeElement === body || layer.contains(activeElement)) {
        restore();
      }
    };
  }, []);

  useEffect(() => {
    const layer = root.current;
    const view = layer?.ownerDocument.defaultView;
    if (!layer || !view || kind === 'list') {
      return;
    }

    const { ownerDocument } = layer;
    function handlePlacement() {
      place();
    }

    function handleScroll(event: Event) {
      if (!(event.target instanceof Node) || !layer?.contains(event.target)) {
        place();
      }
    }

    function handleOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || layer?.contains(target) || anchor?.contains(target)) {
        return;
      }

      if (!target.closest('[role="menu"], dialog[open]')) {
        closeFromOutside();
      }
    }

    const observer =
      typeof view.ResizeObserver === 'function'
        ? new view.ResizeObserver(handlePlacement)
        : undefined;

    if (layer.firstElementChild) {
      observer?.observe(layer.firstElementChild);
    }
    if (anchor) {
      observer?.observe(anchor);
    }
    if (canvas.current) {
      observer?.observe(canvas.current);
    }

    view.addEventListener('resize', handlePlacement);
    ownerDocument.addEventListener('scroll', handleScroll, true);
    ownerDocument.addEventListener('pointerdown', handleOutside, true);

    return () => {
      observer?.disconnect();
      view.removeEventListener('resize', handlePlacement);
      ownerDocument.removeEventListener('scroll', handleScroll, true);
      ownerDocument.removeEventListener('pointerdown', handleOutside, true);
    };
  }, [anchor, canvas, kind]);

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const nested =
      event.target instanceof Element && event.target.closest('dialog[open], [role="menu"]');

    const handled = nested || event.defaultPrevented || event.nativeEvent.isComposing;
    if (event.key === 'Escape' && !handled) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <div
      className={'whiteboard-feedback__popup whiteboard-feedback__popup--' + kind}
      role="dialog"
      aria-label={label}
      aria-modal="false"
      tabIndex={-1}
      ref={root}
      onKeyDown={handleKeys}
    >
      <div className="whiteboard-feedback__popup-content">{children}</div>
    </div>
  );
}
