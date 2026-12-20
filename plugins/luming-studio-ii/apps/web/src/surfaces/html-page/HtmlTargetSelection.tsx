import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { WorkNoteHint } from '../../ui/base/index.js';
import type {
  LocatedHtmlTarget,
  PreviewArea as Area,
  locateHtmlTargets,
} from './HtmlPagePreview.js';

type LocatedSelection = Awaited<ReturnType<typeof locateHtmlTargets>>;

const pickHint = '点击或拖动选择网页内容，按 Esc 退出。';
export const unavailableSelection = '原选区已无法确定，请重新选择。修改要求已保留。';

export type LocateTargets = (
  area: Area | 'selected-element',
  remember?: boolean,
) => Promise<LocatedSelection>;
export interface Selection extends LocatedSelection {
  area: Area;
  release: Pick<Area, 'x' | 'y'>;
  kind: 'element' | 'area';
  layout: string;
  opening: number;
  unavailable?: string | undefined;
}

const trackInterval = 400;

function sameLocation(previous: Selection, located: LocatedSelection) {
  const sameViewport =
    previous.viewportWidth === located.viewportWidth &&
    previous.viewportHeight === located.viewportHeight;
  const sameScroll =
    previous.scroll.x === located.scroll.x && previous.scroll.y === located.scroll.y;

  return (
    sameViewport &&
    sameScroll &&
    JSON.stringify(previous.targets) === JSON.stringify(located.targets)
  );
}

function sameElementIdentity(original: LocatedHtmlTarget, target: LocatedHtmlTarget) {
  if (original.tag !== target.tag || original.nodeId !== target.nodeId) {
    return false;
  }

  const stableSelector = (selector: string) =>
    selector.length > 0 && !selector.includes(':nth-child(');

  if (stableSelector(original.selector) || stableSelector(target.selector)) {
    return original.selector === target.selector;
  }

  return original.excerpt === target.excerpt;
}

function reconcileSelection(
  selection: Selection | null,
  located: LocatedSelection | undefined,
  layout: string,
  opening: number,
  problem?: string,
): Selection | null {
  if (!selection) {
    return selection;
  }

  const sameView = selection.layout === layout && selection.opening === opening;
  function unavailableResult(current: Selection) {
    const unavailable = problem ? problem + ' 修改要求已保留，请重新选择。' : unavailableSelection;
    return sameView && current.unavailable === unavailable
      ? current
      : { ...current, layout, opening, unavailable };
  }
  if (selection.kind === 'area') {
    if (!located || selection.layout !== layout || !sameLocation(selection, located)) {
      return unavailableResult(selection);
    }

    return { ...selection, opening, unavailable: undefined };
  }

  const original = selection.targets[0];
  const target = located?.targets[0];
  if (!located || !original || !target) {
    return unavailableResult(selection);
  }
  if (!sameElementIdentity(original, target)) {
    return unavailableResult(selection);
  }
  if (sameView && !selection.unavailable && sameLocation(selection, located)) {
    return selection;
  }

  const rect = target.rect;
  const { x, y, width, height } = rect;
  const sameRect = JSON.stringify(selection.area) === JSON.stringify(rect);
  return {
    ...located,
    kind: 'element',
    layout,
    opening,
    area: rect,
    release: sameRect ? selection.release : { x: x + width / 2, y: y + height / 2 },
  };
}

function selectionTrackingTarget(selection: Selection | null, layout: string, opening: number) {
  if (selection?.kind === 'element') {
    return 'selected-element' as const;
  }
  if (selection?.layout === layout && selection.opening !== opening) {
    return selection.area;
  }

  return undefined;
}

function point(e: PointerEvent<HTMLDivElement>): Area {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    width: 0,
    height: 0,
  };
}

function between(a: Area, b: Area): Area {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function Highlight({ area }: { area: Area }) {
  return (
    <span
      className="html-context-target"
      style={{
        left: area.x * 100 + '%',
        top: area.y * 100 + '%',
        width: area.width * 100 + '%',
        height: area.height * 100 + '%',
      }}
    />
  );
}

export function useHtmlTargetSelection(
  locate: LocateTargets,
  layout: string,
  opening: number,
  open: boolean,
  onClose: () => void,
) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const focusOverlay = useCallback((node: HTMLDivElement | null) => {
    element.current = node;
    node?.focus({ preventScroll: true });
  }, []);
  const start = useRef<Area | null>(null);
  const request = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [hover, setHover] = useState<{ target: LocatedHtmlTarget; x: number; y: number }>();
  const [drag, setDrag] = useState<Area>();
  const [message, setMessage] = useState(pickHint);
  useEffect(
    () => () => {
      clearTimeout(timeout.current);
      request.current++;
    },
    [],
  );

  const trackingTarget = selectionTrackingTarget(selection, layout, opening);
  const changedView = Boolean(
    selection && (selection.layout !== layout || selection.opening !== opening),
  );
  const relocating = changedView && trackingTarget !== undefined;
  const needsSelection = Boolean(selection?.unavailable || changedView);

  useEffect(() => {
    if (!open || trackingTarget === undefined) {
      return;
    }

    const target = trackingTarget;
    let canceled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function observe(located: LocatedSelection | undefined, problem?: string) {
      if (!canceled) {
        setSelection((current) => reconcileSelection(current, located, layout, opening, problem));
      }
    }

    function track() {
      void locate(target)
        .then(observe)
        .catch((error: unknown) =>
          observe(undefined, error instanceof Error ? error.message : '页面重新定位失败。'),
        )
        .finally(() => {
          if (!canceled && target === 'selected-element') {
            timer = setTimeout(track, trackInterval);
          }
        });
    }
    track();

    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [layout, locate, open, opening, trackingTarget]);

  async function validateSelection() {
    if (!selection || needsSelection) {
      return undefined;
    }

    const located = await locate(
      selection.kind === 'element' ? 'selected-element' : selection.area,
    );
    const current = reconcileSelection(selection, located, layout, opening);
    setSelection(current);
    return current?.unavailable ? undefined : current;
  }

  function reselect() {
    clearHover();
    setSelection(null);
    setMessage(pickHint);
    element.current?.focus({ preventScroll: true });
  }

  function clearHover() {
    clearTimeout(timeout.current);
    request.current++;
    setHover(undefined);
  }
  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (selection || !event.isPrimary) {
      return;
    }

    const here = point(event);
    if (start.current) {
      setDrag(between(start.current, here));
      return;
    }
    if (drag) {
      return;
    }

    clearHover();
    const id = request.current;
    timeout.current = setTimeout(() => {
      void locate(here)
        .then(({ targets: [target] }) => {
          if (id === request.current && target) {
            setHover({ target, x: event.clientX, y: event.clientY });
          }
        })
        .catch((error) => {
          if (id === request.current) {
            setMessage(error instanceof Error ? error.message : '无法定位');
          }
        });
    }, 65);
  }

  function choose(area: Area, release: Selection['release']) {
    clearHover();
    const id = request.current;
    setMessage('正在定位…');
    setDrag(area);
    const point = !area.width && !area.height;
    locate(area, point)
      .then((located) => {
        if (request.current !== id) {
          return;
        }

        const chosen = area.width && area.height ? area : (located.targets[0]?.rect ?? area);
        setSelection({
          area: chosen,
          ...located,
          release,
          layout,
          opening,
          kind: point && located.targets.length ? 'element' : 'area',
        });
        setMessage(pickHint);
        setDrag(undefined);
      })
      .catch((e: unknown) => {
        if (request.current === id) {
          setDrag(undefined);
          setMessage((e instanceof Error ? e.message : '无法定位') + '，请重新选择。');
        }
      });
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || !event.isPrimary) {
      return;
    }

    const here = point(event);
    const area = between(start.current, here);
    const rect = event.currentTarget.getBoundingClientRect();
    start.current = null;
    choose(area.width * rect.width >= 4 && area.height * rect.height >= 4 ? area : here, here);
  }

  const overlay = (
    <div
      className="html-context-overlay"
      role="button"
      aria-label="点击或拖动框选内容，按 Enter 选择整个画面"
      tabIndex={0}
      ref={focusOverlay}
      onPointerDown={(event) => {
        if (selection || !event.isPrimary || event.button !== 0) {
          return;
        }

        clearHover();
        start.current = point(event);
        setDrag(start.current);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onLostPointerCapture={() => {
        if (start.current) {
          start.current = null;
          setDrag(undefined);
        }
      }}
      onPointerLeave={() => {
        if (!drag) {
          clearHover();
        }
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) {
          return;
        }

        if (event.key === 'Escape' && !selection) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        if (event.key === 'Enter' && !selection) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          const stage = event.currentTarget.closest('.html-stage')?.getBoundingClientRect() ?? rect;
          const center = Math.max(rect.left, stage.left) + Math.min(rect.right, stage.right);
          choose(
            { x: 0, y: 0, width: 1, height: 1 },
            {
              x: rect.width ? (center / 2 - rect.left) / rect.width : 0.5,
              y: 0.5,
            },
          );
        }
      }}
    >
      {selection && !needsSelection && <Highlight area={selection.area} />}
      {drag && <Highlight area={drag} />}
      {hover && (
        <>
          <Highlight area={hover.target.rect} />
          <span
            className="html-context-hint"
            role="tooltip"
            style={{
              left: 'clamp(8px, ' + (hover.x + 12) + 'px, 100vw - 248px)',
              top: 'min(' + (hover.y + 14) + 'px, 100dvh - 42px)',
            }}
          >
            {hover.target.tag} ·{' '}
            {hover.target.excerpt || hover.target.nodeId || hover.target.selector}
          </span>
        </>
      )}
      {!selection && <WorkNoteHint>{message}</WorkNoteHint>}
    </div>
  );

  return { selection, overlay, reselect, relocating, needsSelection, validateSelection };
}
