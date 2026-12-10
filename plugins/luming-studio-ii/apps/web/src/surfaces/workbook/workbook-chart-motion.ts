import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { WorkbookChart } from '../../data/workbooks/index.js';

export interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

export interface WorkbookChartViewport {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly scale?: number | undefined;
}

type Position = WorkbookChart['position'];

interface MotionOptions {
  readonly anchor: ChartPoint;
  readonly viewport: WorkbookChartViewport;
  readonly position: Position;
  readonly getPositionAt: (point: ChartPoint) => Position | undefined;
  readonly onMove: (position: Position) => void;
  readonly disabled?: boolean | undefined;
}

interface Drag {
  readonly pointerId: number;
  readonly origin: ChartPoint;
  readonly pointer: ChartPoint;
  moved: boolean;
}

const keyboardMovement = {
  ArrowUp: { row: -1, column: 0 },
  ArrowDown: { row: 1, column: 0 },
  ArrowLeft: { row: 0, column: -1 },
  ArrowRight: { row: 0, column: 1 },
} as const;

function clamp(value: number, upper: number): number {
  return Math.min(Math.max(value, 0), Math.max(upper, 0));
}

export function useWorkbookChartMotion({
  anchor,
  viewport,
  position,
  getPositionAt,
  onMove,
  disabled,
}: MotionOptions) {
  const drag = useRef<Drag>(null);
  const [preview, setPreview] = useState<ChartPoint>();

  function pointAt(event: PointerEvent<HTMLButtonElement>, gesture: Drag): ChartPoint {
    return {
      x: clamp(gesture.origin.x + event.clientX - gesture.pointer.x, viewport.width - 42),
      y: clamp(gesture.origin.y + event.clientY - gesture.pointer.y, viewport.height - 24),
    };
  }

  function finish(pointerId: number) {
    if (drag.current?.pointerId === pointerId) {
      drag.current = null;
      setPreview(undefined);
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    const beginsPrimaryPointer = event.isPrimary && event.button === 0;
    if (!beginsPrimaryPointer || disabled || drag.current) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      origin: anchor,
      pointer: { x: event.clientX, y: event.clientY },
      moved: false,
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    if (gesture?.pointerId !== event.pointerId || disabled) {
      return;
    }

    const moved = Math.hypot(event.clientX - gesture.pointer.x, event.clientY - gesture.pointer.y);

    if (moved >= 3 || gesture.moved) {
      gesture.moved = true;
      setPreview(pointAt(event, gesture));
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    if (gesture?.pointerId !== event.pointerId) {
      return;
    }

    finish(event.pointerId);
    if (!gesture.moved || disabled) {
      return;
    }

    const next = getPositionAt(pointAt(event, gesture));
    if (next) {
      onMove(next);
    }
  }

  function handlePointerCancel(event: PointerEvent<HTMLButtonElement>) {
    finish(event.pointerId);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    if (event.key === 'Escape' && gesture) {
      event.preventDefault();
      event.stopPropagation();
      finish(gesture.pointerId);
      event.currentTarget.releasePointerCapture(gesture.pointerId);
      return;
    }

    const movement = keyboardMovement[event.key as keyof typeof keyboardMovement];
    if (disabled || gesture || !movement) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    onMove({
      ...position,
      row: clamp(position.row + movement.row, 10_000),
      column: clamp(position.column + movement.column, 127),
    });
  }

  return {
    point: preview ?? anchor,
    moving: preview !== undefined,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onLostPointerCapture: handlePointerCancel,
      onKeyDown: handleKeyDown,
    },
  };
}
