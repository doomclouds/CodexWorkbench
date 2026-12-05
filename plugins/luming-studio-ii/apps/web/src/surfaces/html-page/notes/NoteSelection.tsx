import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { HtmlPageNote, HtmlPageNoteTarget } from '../../../data/html-pages/index.js';
import type { LocatedHtmlTarget } from '../HtmlPagePreview.js';

type Area = Pick<HtmlPageNote, 'x' | 'y' | 'width' | 'height'>;
interface LocatedSelection {
  targets: readonly LocatedHtmlTarget[];
  viewportWidth: number;
  viewportHeight: number;
  scroll: { x: number; y: number };
}
export type LocateTargets = (area: Area) => Promise<LocatedSelection>;
export interface Selection extends LocatedSelection {
  area: Area;
  side: 'left' | 'right';
  vertical: 'top' | 'bottom';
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
      className="html-note-target"
      style={{
        left: area.x * 100 + '%',
        top: area.y * 100 + '%',
        width: area.width * 100 + '%',
        height: area.height * 100 + '%',
      }}
    />
  );
}

export function NoteContext({ targets }: { targets: readonly HtmlPageNoteTarget[] }) {
  return (
    <div className="html-note-context">
      {targets.length === 0 && <span>仅记录画面位置，请补充复现步骤。</span>}
      {targets.map((t, i) => (
        <div key={i}>
          <strong>{t.tag}</strong> {t.excerpt}
          <br />
          <code>
            {t.nodeId && !t.selector.includes(t.nodeId)
              ? t.nodeId + ' · ' + t.selector
              : t.selector}
          </code>
        </div>
      ))}
    </div>
  );
}

interface Props {
  selection: Selection | null;
  locate: LocateTargets;
  onSelect: (selection: Selection) => void;
  onClose: () => void;
}

function focusOverlay(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true });
}

export function NoteSelection({ selection, locate, onSelect, onClose }: Props) {
  const start = useRef<Area | null>(null);
  const request = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [hover, setHover] = useState<{ target: LocatedHtmlTarget; x: number; y: number }>();
  const [drag, setDrag] = useState<Area>();
  const [message, setMessage] = useState('点击或拖动框选 · Esc 取消');
  useEffect(
    () => () => {
      clearTimeout(timeout.current);
      request.current++;
    },
    [],
  );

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

  function choose(area: Area, x: number, y: number) {
    clearHover();
    const id = request.current;
    setMessage('正在定位…');
    setDrag(area);
    locate(area)
      .then((located) => {
        if (request.current !== id) {
          return;
        }

        const chosen = area.width && area.height ? area : (located.targets[0]?.rect ?? area);
        onSelect({
          area: chosen,
          ...located,
          side: x < 0 ? 'right' : 'left',
          vertical: y < 0 ? 'bottom' : 'top',
        });
        setMessage('点击或拖动框选 · Esc 取消');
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
    const stage = event.currentTarget.closest('.html-stage')?.getBoundingClientRect() ?? rect;
    start.current = null;
    choose(
      area.width * rect.width >= 4 && area.height * rect.height >= 4 ? area : here,
      event.clientX - stage.left - stage.width / 2,
      event.clientY - stage.top - stage.height / 2,
    );
  }

  return (
    <div
      className="html-note-overlay"
      role="button"
      aria-label="点击或拖动框选备注位置，按 Enter 选择整个画面"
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
        if (event.key === 'Escape') {
          onClose();
        }
        if (event.key === 'Enter') {
          choose({ x: 0, y: 0, width: 1, height: 1 }, 0, 0);
        }
      }}
    >
      {selection && <Highlight area={selection.area} />}
      {drag && <Highlight area={drag} />}
      {hover && (
        <>
          <Highlight area={hover.target.rect} />
          <span
            className="html-note-hint"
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
      {!selection && !hover && (
        <span className="html-note-help" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
