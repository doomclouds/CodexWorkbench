import { useEffect, useMemo, useState, type RefObject, type UIEvent } from 'react';
import {
  measureWorksheetAxes,
  worksheetChartGeometry,
  type WorksheetPoint,
  type WorksheetRowLayout,
  type WorksheetSheet,
  type WorksheetViewport,
} from './worksheet-geometry.js';

function renderedScrollbar(engine: HTMLElement, axis: 'x' | 'y') {
  const marker = engine.querySelector('.luckysheet-scrollbar-' + axis);
  if (marker instanceof HTMLElement) {
    return marker;
  }
}

function viewportFor(engine: HTMLDivElement, canvas: HTMLElement): WorksheetViewport {
  const origin = engine.getBoundingClientRect();
  const cells = canvas.getBoundingClientRect();
  const vertical = renderedScrollbar(engine, 'y')?.getBoundingClientRect();
  const horizontal = renderedScrollbar(engine, 'x')?.getBoundingClientRect();
  const right = vertical?.width ? Math.min(vertical.left, cells.right) : cells.right;
  const bottom = horizontal?.height ? Math.min(horizontal.top, cells.bottom) : cells.bottom;
  return {
    left: cells.left - origin.left,
    top: cells.top - origin.top,
    width: Math.max(0, right - cells.left),
    height: Math.max(0, bottom - cells.top),
  };
}

function scrollFor(engine: HTMLDivElement): WorksheetPoint {
  return {
    x: renderedScrollbar(engine, 'x')?.scrollLeft ?? 0,
    y: renderedScrollbar(engine, 'y')?.scrollTop ?? 0,
  };
}

function wheelUnits(event: WheelEvent, windowSize: number) {
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return windowSize;
  }

  return event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : 1;
}

function panChartViewport(engine: HTMLDivElement, event: WheelEvent) {
  const target = event.target;
  const isChart = target instanceof Element && target.closest('.workbook-chart-layer');
  if (!isChart || event.ctrlKey || event.metaKey) {
    return;
  }

  const horizontal = renderedScrollbar(engine, 'x');
  const vertical = renderedScrollbar(engine, 'y');
  const shiftAxis = event.shiftKey && event.deltaX === 0;
  const deltaX = shiftAxis ? event.deltaY : event.deltaX;
  const deltaY = shiftAxis ? 0 : event.deltaY;
  const before = scrollFor(engine);

  if (horizontal && deltaX) {
    horizontal.scrollLeft += deltaX * wheelUnits(event, horizontal.clientWidth);
  }
  if (vertical && deltaY) {
    vertical.scrollTop += deltaY * wheelUnits(event, vertical.clientHeight);
  }

  const current = scrollFor(engine);
  if (current.x !== before.x || current.y !== before.y) {
    event.preventDefault();
  }
}

function equalViewport(previous: WorksheetViewport | undefined, current: WorksheetViewport) {
  return (
    previous?.left === current.left &&
    previous.top === current.top &&
    previous.width === current.width &&
    previous.height === current.height
  );
}

function useWorksheetViewport(engine: RefObject<HTMLDivElement | null>, sheetId: string) {
  const [bounds, setBounds] = useState<WorksheetViewport>();
  const [scroll, setScroll] = useState<WorksheetPoint>({ x: 0, y: 0 });

  useEffect(() => {
    const element = engine.current;
    if (!element) {
      return;
    }

    let frame = 0;
    const reader = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    const loader = new MutationObserver(observeGrid);
    const editor = element.parentElement;

    function onChartWheel(event: WheelEvent) {
      if (element) {
        panChartViewport(element, event);
      }
    }

    function measure() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const cells = element?.querySelector<HTMLElement>('.fortune-cell-area');
        if (cells && element) {
          const next = viewportFor(element, cells);
          const actualScroll = scrollFor(element);
          setBounds((current) => (equalViewport(current, next) ? current : next));
          setScroll(actualScroll);
        }
      });
    }

    function observeGrid() {
      const cells = element?.querySelector<HTMLElement>('.fortune-cell-area');
      if (cells) {
        reader?.observe(cells);
        loader.disconnect();
        measure();
      }
    }

    editor?.addEventListener('wheel', onChartWheel, { passive: false });
    reader?.observe(element);
    loader.observe(element, { childList: true, subtree: true });
    observeGrid();

    return () => {
      editor?.removeEventListener('wheel', onChartWheel);
      loader.disconnect();
      reader?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [engine, sheetId]);

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const { target } = event;
    if (target instanceof HTMLElement && target.classList.contains('luckysheet-scrollbars')) {
      const actual = scrollFor(event.currentTarget);
      setScroll(actual);
    }
  }

  return { bounds, scroll, handleScroll };
}

export function useWorksheetCharts(
  engine: RefObject<HTMLDivElement | null>,
  sheetId: string,
  sheet: WorksheetSheet | undefined,
  rowLayout?: WorksheetRowLayout,
) {
  const { bounds, scroll, handleScroll } = useWorksheetViewport(engine, sheetId);
  const axes = useMemo(
    () =>
      sheet && measureWorksheetAxes(sheet, rowLayout?.sheetId === sheetId ? rowLayout : undefined),
    [sheet, sheetId, rowLayout],
  );
  const geometry = bounds && axes ? worksheetChartGeometry(axes, bounds, scroll) : undefined;
  return {
    viewport: geometry?.viewport,
    minimumPosition: geometry?.minimumPosition,
    getCellPosition: geometry?.getCellPosition,
    getContextBounds: geometry?.getContextBounds,
    getContextCell: geometry?.getContextCell,
    getPositionAt: geometry?.getPositionAt,
    handleScroll,
  };
}
