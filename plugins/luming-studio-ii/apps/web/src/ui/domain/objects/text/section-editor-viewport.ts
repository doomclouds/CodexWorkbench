import { useLayoutEffect, useRef } from 'react';

const edgeGap = 8;
const titleProperties = ['translate', 'min-inline-size', 'max-inline-size'] as const;

function scaleOf(world: HTMLElement) {
  return world.getBoundingClientRect().width / world.offsetWidth;
}

function offset(start: number, size: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(start, maximum - size)) - start;
}

function setLength(style: CSSStyleDeclaration, property: string, value: number) {
  const length = `${value}px`;
  if (style.getPropertyValue(property) !== length) {
    style.setProperty(property, length);
  }
}

function keepEditorVisible(body: HTMLElement) {
  const title = body.closest<HTMLElement>('[data-canvas-section-title]');
  const editor = body.querySelector<HTMLElement>('.studio-ui-inline-text-editor');
  const canvas = body.closest<HTMLElement>('[data-canvas-root]');
  const world = body.closest<HTMLElement>('.studio-canvas__world');
  const view = body.ownerDocument.defaultView;
  if (!title || !editor || !canvas) {
    return;
  }

  const section = title.parentElement;
  if (!section || !world || !view) {
    return;
  }

  const original = titleProperties.map(
    (property) => [property, title.style.getPropertyValue(property)] as const,
  );
  const originalMaxHeight = editor.style.maxBlockSize;
  const scale = scaleOf(world);
  const width = Number.parseFloat(view.getComputedStyle(title).minInlineSize);
  const minimumWidth = Number.isFinite(width * scale) ? width * scale : 0;
  let x = 0;
  let y = 0;
  let frame: number | undefined;

  const position = () => {
    const bounds = canvas.getBoundingClientRect();
    const zoom = scaleOf(world);
    const gap = Math.min(edgeGap, bounds.width / 4, bounds.height / 4);
    const validScale = Number.isFinite(zoom) && zoom > 0;

    if (!validScale || !gap) {
      return;
    }

    const limit = bounds.width - gap * 2;
    setLength(title.style, 'max-inline-size', limit / zoom);
    setLength(title.style, 'min-inline-size', Math.min(minimumWidth, limit) / zoom);
    setLength(editor.style, 'max-block-size', (bounds.height - gap * 2) / zoom);

    const field = editor.getBoundingClientRect();
    const naturalX = field.x - x * zoom;
    const naturalY = field.y - y * zoom;
    const top = bounds.top + gap;
    const bottom = bounds.bottom - gap;
    const belowTopPort = section.getBoundingClientRect().top + gap;
    const preferredY = naturalY < top ? belowTopPort : naturalY;
    const fittedY = preferredY + offset(preferredY, field.height, top, bottom);
    x = offset(naturalX, field.width, bounds.left + gap, bounds.right - gap) / zoom;
    y = (fittedY - naturalY) / zoom;
    title.style.translate = x || y ? `${x}px ${y}px` : '';
  };

  const schedule = () => {
    if (frame !== undefined) {
      return;
    }

    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      position();
    });
  };

  position();
  const Observer = view.ResizeObserver;
  const resizing = Observer ? new Observer(schedule) : undefined;
  resizing?.observe(canvas);
  resizing?.observe(editor);
  const camera = new view.MutationObserver(schedule);
  camera.observe(world, { attributes: true, attributeFilter: ['style'] });
  camera.observe(section, { attributes: true, attributeFilter: ['style'] });

  return () => {
    resizing?.disconnect();
    camera.disconnect();
    if (frame !== undefined) {
      view.cancelAnimationFrame(frame);
    }
    for (const [property, value] of original) {
      title.style.setProperty(property, value);
    }
    editor.style.maxBlockSize = originalMaxHeight;
  };
}

export function useSectionEditorViewport(kind: string, editing: boolean) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (kind === 'section' && editing && body.current) {
      return keepEditorVisible(body.current);
    }
  }, [kind, editing]);

  return body;
}
