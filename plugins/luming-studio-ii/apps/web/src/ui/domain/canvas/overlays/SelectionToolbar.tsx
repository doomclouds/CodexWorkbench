import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { CanvasPoint, CanvasRect } from '../contracts.js';
import { mergeRects, rectsIntersect, type CanvasViewportSize } from '../viewport/index.js';

const margin = 12;
const gap = 8;
const tightGap = 4;
const titleSelector = '[data-canvas-external-title], [data-canvas-section-title]';
const handleSelector = '[data-canvas-handle], [data-canvas-port], [data-canvas-connector-handle]';

function wider(first?: CanvasRect, second?: CanvasRect) {
  return second && (!first || second.width > first.width) ? second : first;
}

function placeToolbar(
  anchor: CanvasRect,
  size: CanvasViewportSize,
  viewport: CanvasViewportSize,
  obstacles: readonly CanvasRect[],
  spacing = gap,
) {
  const right = viewport.width - margin;
  const bottom = viewport.height - margin - size.height;
  const width = Math.min(size.width, right - margin);
  if (size.height <= 0 || width <= 0 || bottom < margin) {
    return;
  }

  const center = anchor.x + anchor.width / 2;
  const above = anchor.y - spacing - size.height;
  const below = anchor.y + anchor.height + spacing;
  const fallbackRows = [
    margin,
    bottom,
    ...obstacles.flatMap((rect) => [
      rect.y - spacing - size.height,
      rect.y + rect.height + spacing,
    ]),
  ].sort((a, b) => Math.abs(a - above) - Math.abs(b - above));
  const rows = new Set([above, below, ...fallbackRows]);
  const sortedObstacles = [...obstacles].sort((a, b) => a.x - b.x);
  let compact: CanvasRect | undefined;
  for (const y of rows) {
    if (y < margin || y > bottom) {
      continue;
    }

    const slots: Array<{ left: number; right: number }> = [];
    let left = margin;
    for (const obstacle of sortedObstacles) {
      if (y + size.height + spacing <= obstacle.y || y >= obstacle.y + obstacle.height + spacing) {
        continue;
      }

      const end = Math.min(right, obstacle.x - spacing);
      if (end > left) {
        slots.push({ left, right: end });
      }
      left = Math.max(left, obstacle.x + obstacle.width + spacing);
    }
    if (left < right) {
      slots.push({ left, right });
    }
    const candidates = slots
      .map((slot) => {
        const available = Math.min(width, slot.right - slot.left);
        const x = Math.max(slot.left, Math.min(center - available / 2, slot.right - available));

        return { x, y, width: available, height: size.height };
      })
      .sort((a, b) => Math.abs(a.x + a.width / 2 - center) - Math.abs(b.x + b.width / 2 - center));
    const full = candidates.find((candidate) => candidate.width === width);
    if (full) {
      return full;
    }

    compact = candidates.reduce(
      (best, candidate) => (candidate.width >= Math.min(96, width) ? wider(best, candidate) : best),
      compact,
    );
  }

  return compact;
}

function chooseToolbar(
  target: CanvasRect,
  size: CanvasViewportSize,
  viewport: CanvasViewportSize,
  anchor: CanvasRect,
  obstacles: readonly CanvasRect[],
) {
  const framed = [anchor, ...obstacles];
  const requiredWidth = Math.min(size.width, viewport.width - margin * 2);
  let best: CanvasRect | undefined;
  for (const spacing of [gap, tightGap, 0]) {
    best = wider(best, placeToolbar(target, size, viewport, framed, spacing));
    if (best?.width === requiredWidth) {
      return best;
    }
  }

  if (best && best.width >= Math.min(220, requiredWidth)) {
    return best;
  }

  for (const spacing of [tightGap, 0]) {
    best = wider(best, placeToolbar(target, size, viewport, obstacles, spacing));
    if (best?.width === requiredWidth) {
      return best;
    }
  }
  return best;
}

function visibleRect(bounds: DOMRect, canvas: DOMRect, clip = canvas): CanvasRect | undefined {
  const left = Math.max(bounds.left, canvas.left, clip.left);
  const top = Math.max(bounds.top, canvas.top, clip.top);
  const width = Math.min(bounds.right, canvas.right, clip.right) - left;
  const height = Math.min(bounds.bottom, canvas.bottom, clip.bottom) - top;

  return width > 0 && height > 0
    ? { x: left - canvas.left, y: top - canvas.top, width, height }
    : undefined;
}

function currentInputLine(editors: readonly Element[], canvas: DOMRect) {
  const selection = editors[0]?.ownerDocument.getSelection();
  const focus = selection?.focusNode;
  const editor = focus && editors.find((element) => element.contains(focus));
  if (!selection || !focus || !editor) {
    return;
  }

  const range = editor.ownerDocument.createRange();
  range.setStart(focus, selection.focusOffset);
  range.collapse(true);
  const caret = range.getBoundingClientRect?.();
  const bounds = visibleRect(editor.getBoundingClientRect(), canvas);
  if (!caret || !bounds) {
    return;
  }

  const top = Math.max(caret.top - canvas.top, bounds.y);
  const bottom = Math.min(caret.bottom - canvas.top, bounds.y + bounds.height);
  if (bottom > top) {
    return {
      line: { ...bounds, y: top, height: bottom - top },
      point: { x: caret.left - canvas.left, y: (top + bottom) / 2 },
    };
  }
}

function titleRect(title: Element, canvas: DOMRect, row?: CanvasRect) {
  const bounds = title.getBoundingClientRect();
  const grip = title.querySelector('[data-canvas-drag-surface="title"]');
  const gripRect = grip ? visibleRect(grip.getBoundingClientRect(), canvas) : undefined;
  const outer = visibleRect(bounds, canvas);
  if (!outer || (row && !rectsIntersect(row, outer))) {
    return gripRect;
  }

  if (title.hasAttribute('data-canvas-section-title')) {
    const visibility = title.ownerDocument.defaultView?.getComputedStyle(title).visibility;

    return visibility === 'hidden' ? undefined : outer;
  }

  if (!title.textContent?.trim()) {
    return gripRect;
  }

  const range = title.ownerDocument.createRange();
  range.selectNodeContents(title);

  const text = visibleRect(range.getBoundingClientRect?.() ?? bounds, canvas, bounds);
  return gripRect && text ? mergeRects([gripRect, text]) : (gripRect ?? text);
}

function positionAgainstTitles(
  anchor: CanvasRect,
  target: CanvasRect,
  size: CanvasViewportSize,
  viewport: CanvasViewportSize,
  canvas: DOMRect,
  controls: readonly CanvasRect[],
  editors: readonly CanvasRect[],
  inputLine: CanvasRect | undefined,
  titles: readonly Element[],
) {
  const y = target.y - gap - size.height;
  const row = { x: 0, y: y - gap, width: viewport.width, height: size.height + 2 * gap };
  const obstacles = (band?: CanvasRect) => [
    ...controls,
    ...titles.flatMap((title) => titleRect(title, canvas, band) ?? []),
  ];

  if (y >= margin && y + size.height <= viewport.height - margin) {
    const top = placeToolbar(target, size, viewport, [anchor, ...obstacles(row), ...editors]);
    if (top?.y === y && top.width === Math.min(size.width, viewport.width - 2 * margin)) {
      return top;
    }
  }

  const fixed = obstacles();
  if (editors.length) {
    const preferred = chooseToolbar(target, size, viewport, anchor, [...fixed, ...editors]);
    if (preferred) {
      return preferred;
    }
  }

  if (inputLine) {
    const inputClear = chooseToolbar(target, size, viewport, anchor, [...fixed, inputLine]);
    if (inputClear) {
      return inputClear;
    }
  }

  return chooseToolbar(target, size, viewport, anchor, fixed);
}

interface SelectionToolbarProps {
  readonly anchor: CanvasRect;
  readonly selectionIds: readonly string[];
  readonly viewportSize: CanvasViewportSize;
  readonly children: ReactNode;
  readonly protectedPoint?: CanvasPoint;
}

export function SelectionToolbar({
  anchor,
  selectionIds,
  viewportSize,
  children,
  protectedPoint,
}: SelectionToolbarProps) {
  const toolbar = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = toolbar.current;
    const canvas = node?.closest('[data-canvas-root]');
    if (!node || !canvas) {
      return;
    }

    const host = canvas.closest('[data-canvas-toolbar-scope]');
    const fixed = [
      ...(host?.querySelectorAll('[data-canvas-toolbar-obstacle], [data-floating-group]') ?? []),
    ];
    const layers = [...(host?.querySelectorAll('[data-canvas-toolbar-layers]') ?? [])];
    const handles = [...(node.parentElement?.querySelectorAll(handleSelector) ?? [])];
    const titles = [...canvas.querySelectorAll(titleSelector)];
    const selected = new Set(selectionIds);

    const place = () => {
      const canvasBounds = canvas.getBoundingClientRect();
      node.style.removeProperty('max-inline-size');
      node.removeAttribute('data-canvas-toolbar-compact');
      node.removeAttribute('data-canvas-toolbar-wrapped');
      const bounds = node.getBoundingClientRect();
      const size = {
        width: bounds.width + Math.max(0, node.scrollWidth - node.clientWidth),
        height: bounds.height,
      };
      const absolute = (elements: readonly Element[]) =>
        elements.flatMap(
          (element) => visibleRect(element.getBoundingClientRect(), canvasBounds) ?? [],
        );
      const activeEditors = [...canvas.querySelectorAll('[contenteditable="true"]')];
      const panels = layers.flatMap((layer) => [...layer.querySelectorAll('[data-placement]')]);
      const controlBounds = absolute([...fixed, ...panels]);
      const editorBounds = absolute(activeEditors);
      const input = currentInputLine(activeEditors, canvasBounds);
      const handleBounds = absolute(handles);
      const selectedTitles: CanvasRect[] = [];
      const nearbyTitles: Element[] = [];
      for (const title of titles) {
        const id = title.closest('[data-canvas-object]')?.getAttribute('data-canvas-object');
        if (id && selected.has(id)) {
          const rect = titleRect(title, canvasBounds);
          if (rect) {
            selectedTitles.push(rect);
          }
        } else {
          nearbyTitles.push(title);
        }
      }

      const target = mergeRects([anchor, ...handleBounds, ...selectedTitles]) ?? anchor;
      const center = {
        x: anchor.x + anchor.width / 2,
        y: anchor.y + anchor.height / 2,
      };
      const points = [center];
      if (protectedPoint) {
        points.push(protectedPoint);
      }
      if (input) {
        points.push(input.point);
      }
      const interactionPoints = points.map(({ x, y }) => ({
        x: x - 18,
        y: y - 18,
        width: 36,
        height: 36,
      }));
      const controls = [...controlBounds, ...handleBounds, ...selectedTitles, ...interactionPoints];
      const visible = rectsIntersect(target, { x: 0, y: 0, ...viewportSize });
      const findPosition = (toolbarSize: CanvasViewportSize) =>
        positionAgainstTitles(
          anchor,
          target,
          toolbarSize,
          viewportSize,
          canvasBounds,
          controls,
          editorBounds,
          input?.line,
          nearbyTitles,
        );
      let position = visible && findPosition(size);
      node.style.visibility = position ? 'visible' : 'hidden';
      if (position) {
        if (position.width < size.width) {
          node.setAttribute('data-canvas-toolbar-compact', '');
          node.style.maxInlineSize = position.width + 'px';
        }

        if (node.scrollWidth > node.clientWidth) {
          node.setAttribute('data-canvas-toolbar-wrapped', '');
          const wrapped = { width: position.width, height: node.getBoundingClientRect().height };
          const preferred = findPosition(wrapped);

          if (preferred?.width === wrapped.width && !rectsIntersect(preferred, anchor)) {
            position = preferred;
          } else {
            node.removeAttribute('data-canvas-toolbar-wrapped');
          }
        }

        node.style.left = position.x + 'px';
        node.style.top = position.y + 'px';
      }
    };

    const Observer = node.ownerDocument.defaultView?.ResizeObserver;
    const observer = Observer ? new Observer(place) : undefined;
    if (observer) {
      for (const element of [node, canvas, ...fixed, ...titles]) {
        observer.observe(element);
      }
    } else {
      place();
    }

    const changes = new MutationObserver((records) => {
      const removed = records.some(({ removedNodes }) =>
        [...removedNodes].some(
          (child) => child instanceof Element && child.hasAttribute('data-placement'),
        ),
      );

      if (removed || records.some(({ type }) => type === 'attributes')) {
        place();
      }
    });

    for (const layer of layers) {
      changes.observe(layer, {
        childList: true,
        attributeFilter: ['data-placement'],
        subtree: true,
      });
    }
    for (const element of fixed) {
      changes.observe(element, { attributeFilter: ['style'] });
    }

    const document = canvas.ownerDocument;
    const trackInputLine = () => {
      const editor = document.activeElement?.closest('[contenteditable="true"]');
      if (editor && canvas.contains(editor)) {
        place();
      }
    };
    document.addEventListener('selectionchange', trackInputLine);

    return () => {
      changes.disconnect();
      observer?.disconnect();
      document.removeEventListener('selectionchange', trackInputLine);
    };
  }, [anchor, selectionIds, viewportSize, protectedPoint]);

  return (
    <div
      ref={toolbar}
      className="studio-ui-canvas-selection-actions"
      data-canvas-controls=""
      data-canvas-selection-actions=""
      role="toolbar"
      aria-label="选区格式"
    >
      {children}
    </div>
  );
}
