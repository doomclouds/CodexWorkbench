import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import './WorkbenchScrollArea.css';

const revealDistance = 16;
const idleDelay = 700;
const minThumbHeight = 28;
const lineStep = 40;

interface ScrollMetrics {
  viewportHeight: number;
  thumbHeight: number;
  maximum: number;
  position: number;
}

interface ScrollbarDrag {
  pointerId: number;
  grabOffset: number;
}

interface WorkbenchScrollbarProps {
  label: string;
  viewportId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
}

function releasePointer(thumb: HTMLDivElement, pointerId: number) {
  if (thumb.hasPointerCapture(pointerId)) {
    thumb.releasePointerCapture(pointerId);
  }
}

function WorkbenchScrollbar({
  label,
  viewportId,
  viewportRef,
  contentRef,
}: WorkbenchScrollbarProps) {
  const thumbRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ScrollbarDrag>(undefined);
  const [metrics, setMetrics] = useState<ScrollMetrics>();
  const [recentScroll, setRecentScroll] = useState(false);
  const [nearEdge, setNearEdge] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const viewportElement = viewportRef.current;
    const content = contentRef.current;
    const thumbElement = thumbRef.current;
    if (!viewportElement || !content || !thumbElement) {
      return;
    }

    const viewport = viewportElement;
    const thumb = thumbElement;
    let frame: number | undefined;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let pointerNearEdge = false;

    function refresh() {
      frame = undefined;
      const viewportHeight = viewport.clientHeight;
      const contentHeight = viewport.scrollHeight;
      const maximum = Math.max(contentHeight - viewportHeight, 0);
      if (
        maximum === 0 ||
        viewportHeight === 0 ||
        getComputedStyle(viewport).overflowY === 'visible'
      ) {
        const drag = dragRef.current;
        if (drag) {
          dragRef.current = undefined;
          setDragging(false);
          releasePointer(thumb, drag.pointerId);
        }
        setMetrics(undefined);
        return;
      }

      const thumbHeight = Math.min(
        viewportHeight,
        Math.max(minThumbHeight, (viewportHeight * viewportHeight) / contentHeight),
      );
      const position = Math.min(Math.max(viewport.scrollTop, 0), maximum);
      setMetrics((previous) => {
        const sameViewport =
          previous?.viewportHeight === viewportHeight && previous.thumbHeight === thumbHeight;
        const samePosition = previous?.maximum === maximum && previous.position === position;
        return sameViewport && samePosition
          ? previous
          : { viewportHeight, thumbHeight, maximum, position };
      });
    }

    function scheduleRefresh() {
      if (frame === undefined) {
        frame = requestAnimationFrame(refresh);
      }
    }

    function onScroll() {
      scheduleRefresh();
      clearTimeout(idleTimer);
      setRecentScroll(true);
      idleTimer = setTimeout(() => setRecentScroll(false), idleDelay);
    }

    function updateProximity(next: boolean) {
      if (pointerNearEdge !== next) {
        pointerNearEdge = next;
        setNearEdge(next);
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') {
        return;
      }

      const rect = viewport.getBoundingClientRect();
      updateProximity(
        event.clientX >= rect.right - revealDistance &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY < rect.bottom,
      );
    }

    function onPointerLeave() {
      updateProximity(false);
    }

    const view = viewport.ownerDocument.defaultView;
    const observer =
      typeof view?.ResizeObserver === 'function'
        ? new view.ResizeObserver(scheduleRefresh)
        : undefined;
    observer?.observe(viewport);
    observer?.observe(content);
    viewport.addEventListener('scroll', onScroll, { passive: true });
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerleave', onPointerLeave);
    scheduleRefresh();

    return () => {
      observer?.disconnect();
      viewport.removeEventListener('scroll', onScroll);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerleave', onPointerLeave);
      clearTimeout(idleTimer);
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
      }
      const drag = dragRef.current;
      if (drag) {
        dragRef.current = undefined;
        releasePointer(thumb, drag.pointerId);
      }
    };
  }, [contentRef, viewportRef]);

  function handleDragStart(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || dragRef.current) {
      return;
    }

    const thumb = event.currentTarget;
    thumb.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      grabOffset: event.clientY - thumb.getBoundingClientRect().top,
    };
    setDragging(true);
    event.preventDefault();
  }

  function handleDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    const drag = dragRef.current;
    if (!viewport || !metrics || drag?.pointerId !== event.pointerId) {
      return;
    }

    const thumbTravel = metrics.viewportHeight - metrics.thumbHeight;
    if (thumbTravel > 0) {
      const target = event.clientY - viewport.getBoundingClientRect().top - drag.grabOffset;
      viewport.scrollTop = (target / thumbTravel) * metrics.maximum;
    }
  }

  function handleDragEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }

    dragRef.current = undefined;
    setDragging(false);
    releasePointer(event.currentTarget, event.pointerId);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    const usesModifier = event.altKey || event.ctrlKey || event.metaKey;
    if (!viewport || !metrics || usesModifier) {
      return;
    }

    let target: number;
    switch (event.key) {
      case 'ArrowDown':
        target = viewport.scrollTop + lineStep;
        break;
      case 'ArrowUp':
        target = viewport.scrollTop - lineStep;
        break;
      case 'PageDown':
        target = viewport.scrollTop + metrics.viewportHeight;
        break;
      case 'PageUp':
        target = viewport.scrollTop - metrics.viewportHeight;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = metrics.maximum;
        break;
      default:
        return;
    }
    event.preventDefault();
    viewport.scrollTop = target;
  }

  const thumbOffset = metrics
    ? (metrics.position / metrics.maximum) * (metrics.viewportHeight - metrics.thumbHeight)
    : 0;

  return (
    <div className="studio-workbench-scroll-positioner">
      <div
        className="studio-workbench-scroll-track"
        hidden={!metrics}
        data-visible={recentScroll || nearEdge || dragging || undefined}
        data-dragging={dragging || undefined}
        style={{ height: metrics?.viewportHeight }}
      >
        <div
          ref={thumbRef}
          className="studio-workbench-scroll-thumb"
          role="scrollbar"
          tabIndex={0}
          aria-label={label}
          aria-controls={viewportId}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={metrics?.maximum ?? 0}
          aria-valuenow={metrics?.position ?? 0}
          style={{ height: metrics?.thumbHeight, transform: `translateY(${thumbOffset}px)` }}
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          onLostPointerCapture={handleDragEnd}
          onKeyDown={handleKeyDown}
        />
      </div>
    </div>
  );
}

export function WorkbenchScrollArea({
  children,
  className,
  scope,
  label = '作品区域',
  scrollbarLabel = '作品滚动条',
}: {
  children: ReactNode;
  className?: string;
  scope?: string;
  label?: string;
  scrollbarLabel?: string;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const viewportId = useId();

  useLayoutEffect(() => {
    if (scope && viewportRef.current) {
      viewportRef.current.scrollTop = 0;
    }
  }, [scope]);

  return (
    <div
      className={
        className ? `studio-workbench-scroll-area ${className}` : 'studio-workbench-scroll-area'
      }
    >
      <div
        ref={viewportRef}
        id={viewportId}
        className="studio-workbench-scroll-viewport"
        role="region"
        aria-label={label}
        tabIndex={0}
      >
        <WorkbenchScrollbar
          label={scrollbarLabel}
          viewportId={viewportId}
          viewportRef={viewportRef}
          contentRef={contentRef}
        />
        <div ref={contentRef} className="studio-workbench-scroll-content">
          {children}
        </div>
      </div>
    </div>
  );
}
