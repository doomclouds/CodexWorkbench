import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Canvas, type CanvasProps, type CanvasScene } from '../../src/ui/domain/canvas/index.js';
import { studioObjectExtensions } from '../../src/ui/domain/objects/index.js';
import { createControlFixture } from '../support/render-control.js';

const scene: CanvasScene = {
  boardId: 'selection-chrome',
  revision: 1,
  objects: [
    {
      id: 'card',
      kind: 'shape',
      label: '交互与校验',
      geometry: { x: 80, y: 120, width: 60, height: 40, rotation: 0 },
      version: 1,
    },
  ],
};

describe('Canvas selection chrome', () => {
  let fixture: ReturnType<typeof createControlFixture>;
  let controlBounds: DOMRect;
  let titleBounds: DOMRect;
  let handleBounds: DOMRect;
  let dockBounds: DOMRect;
  let canvasBounds: DOMRect;
  let editorBounds: DOMRect;
  let toolbarWidth: number;

  beforeEach(() => {
    fixture = createControlFixture();
    controlBounds = new DOMRect();
    titleBounds = new DOMRect();
    handleBounds = new DOMRect();
    dockBounds = new DOMRect();
    canvasBounds = new DOMRect(0, 0, 640, 480);
    editorBounds = new DOMRect();
    toolbarWidth = 100;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function bounds(
      this: HTMLElement,
    ) {
      if (this.hasAttribute('data-canvas-selection-actions')) {
        return new DOMRect(0, 0, toolbarWidth, 42);
      }
      if (this.hasAttribute('data-canvas-root')) {
        return canvasBounds;
      }
      if (this.hasAttribute('data-canvas-toolbar-obstacle')) {
        return this.hasAttribute('data-test-dock') ? dockBounds : controlBounds;
      }
      if (this.hasAttribute('data-canvas-section-title')) {
        return titleBounds;
      }
      if (this.hasAttribute('data-canvas-external-title')) {
        return titleBounds;
      }
      if (this.getAttribute('contenteditable') === 'true') {
        return editorBounds;
      }

      return this.hasAttribute('data-canvas-handle') ? handleBounds : new DOMRect();
    });
  });

  afterEach(() => {
    fixture.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function renderCanvas(props: Partial<CanvasProps> = {}) {
    const onSelectionChange = vi.fn();
    const onEditIntent = vi.fn();
    const onViewportChange = vi.fn();
    fixture.render(
      <div data-canvas-toolbar-scope="">
        <Canvas
          viewId="selection-chrome"
          label="选择状态画布"
          scene={scene}
          selection={['card']}
          tool="select"
          canEdit
          onSelectionChange={onSelectionChange}
          onEditIntent={onEditIntent}
          onViewportChange={onViewportChange}
          {...props}
        />
        <div data-canvas-toolbar-obstacle="">
          <button type="button">缩放</button>
        </div>
        <div data-canvas-toolbar-obstacle="" data-test-dock="" />
      </div>,
    );
    onViewportChange.mockClear();

    return { onSelectionChange, onEditIntent, onViewportChange };
  }

  it('shows four inert corner indicators for an editable move-only card', () => {
    renderCanvas({
      objectExtensions: [
        {
          kind: 'shape',
          capabilities: {
            move: true,
            resize: false,
            rotate: false,
            connect: false,
            content: 'passive',
          },
        },
      ],
    });

    const indicators = fixture.host.querySelectorAll('[data-canvas-static-corner]');
    expect(indicators).toHaveLength(4);
    expect(
      Array.from(indicators).every((node) => node.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
    expect(fixture.host.querySelector('[data-canvas-handle]')).toBeNull();
    expect(fixture.host.querySelector('[data-canvas-locked-corner]')).toBeNull();
  });

  it('keeps interactive resize controls and the locked corner treatment distinct', () => {
    renderCanvas();
    expect(fixture.host.querySelector('button[data-canvas-handle="nw"]')).not.toBeNull();
    expect(fixture.host.querySelector('[data-canvas-static-corner]')).toBeNull();

    renderCanvas({ canEdit: false });
    expect(fixture.host.querySelectorAll('[data-canvas-locked-corner]')).toHaveLength(4);
    expect(fixture.host.querySelector('[data-canvas-handle]')).toBeNull();
  });

  it('keeps selection actions in front of the canvas and exposes their own focus and pointer events', () => {
    const open = vi.fn();
    const { onSelectionChange, onEditIntent, onViewportChange } = renderCanvas({
      selectionActions: <button onClick={open}>观看选区</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');
    const action = toolbar?.querySelector('button');
    if (!toolbar || !action) {
      throw new Error('Expected selection actions above the card.');
    }

    expect(toolbar.style.left).toBe('60px');
    expect(toolbar.style.top).toBe('70px');

    act(() => {
      action.focus();
      action.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true }),
      );
      action.dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }),
      );
      action.click();
    });

    expect(document.activeElement).toBe(action);
    expect(open).toHaveBeenCalledOnce();
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(onEditIntent).not.toHaveBeenCalled();
    expect(onViewportChange).not.toHaveBeenCalled();
  });

  it('positions the toolbar once on the initial resize delivery and follows later size changes', () => {
    const callbacks = new Map<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: () => void) {}

        observe(target: Element) {
          callbacks.set(target, this.callback);
        }

        disconnect() {
          for (const [target, notify] of callbacks) {
            if (notify === this.callback) {
              callbacks.delete(target);
            }
          }
        }
      },
    );
    renderCanvas({ selectionActions: <button>观看选区</button> });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');
    const notify = toolbar && callbacks.get(toolbar);
    if (!toolbar || !notify) {
      throw new Error('Expected a resize observer for selection actions.');
    }

    expect(toolbar.style.left).toBe('');
    notify();
    expect(toolbar.style.left).toBe('60px');
    toolbarWidth = 120;
    notify();
    expect(toolbar.style.left).toBe('50px');
    renderCanvas({ selection: [] });
    expect(callbacks.has(toolbar)).toBe(false);
  });

  it('moves the action toolbar below a top-edge selection and clamps it inside the viewport', () => {
    renderCanvas({
      initialViewport: { x: -80, y: -110, zoom: 1 },
      selectionActions: <button>观看选区</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');

    expect(toolbar?.style.left).toBe('12px');
    expect(toolbar?.style.top).toBe('58px');
  });

  it('shifts the action toolbar sideways to keep the top-right viewport controls clear', () => {
    controlBounds = new DOMRect(490, 20, 136, 56);
    renderCanvas({
      initialViewport: { x: 415, y: 0, zoom: 1 },
      selectionActions: <button>观看选区</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');

    expect(toolbar?.style.visibility).toBe('visible');
    expect(toolbar?.style.left).toBe('382px');
    expect(toolbar?.style.top).toBe('70px');
  });

  it('keeps section titles and native content names readable in an overview', () => {
    const item = (
      id: string,
      kind: 'section' | 'document' | 'todo',
      x: number,
      y: number,
      width: number,
      height: number,
    ) => ({ id, kind, label: id, geometry: { x, y, width, height, rotation: 0 }, version: 1 });
    const denseScene = {
      ...scene,
      objects: [
        item('outer', 'section', 0, 0, 5000, 5000),
        item('document', 'document', 3900, 1500, 400, 400),
        item('todo', 'todo', 3900, 2100, 400, 400),
        item('first-section', 'section', 0, 2800, 2200, 1200),
        item('second-section', 'section', 1900, 2800, 2400, 1200),
      ],
    };
    renderCanvas({
      scene: denseScene,
      initialViewport: { x: 80, y: 120, zoom: 0.05 },
      objectExtensions: studioObjectExtensions,
      selection: [],
    });

    function frame(id: string) {
      return fixture.host.querySelector('[data-canvas-object="' + id + '"]');
    }

    for (const id of ['document', 'todo']) {
      expect(frame(id)?.getAttribute('title')).toBe(id);
    }
    const outerTitle = frame('outer')?.querySelector<HTMLElement>('[data-canvas-section-title]');
    expect(outerTitle?.style.getPropertyValue('--studio-ui-section-overview-font')).toBe('280px');
    const clipped = frame('second-section')?.querySelector('[data-canvas-section-title]');
    expect(clipped?.getAttribute('data-canvas-caption-below-threshold')).toBe('true');
  });

  it('places a full toolbar above the selection without measuring text ranges in distant rows', () => {
    titleBounds = new DOMRect(100, 360, 90, 33);
    const ranges = vi.spyOn(document, 'createRange');
    try {
      renderCanvas({
        scene: {
          ...scene,
          objects: [
            ...scene.objects,
            {
              id: 'far-section',
              kind: 'section',
              label: '远处标题',
              geometry: { x: 100, y: 395, width: 90, height: 80, rotation: 0 },
              version: 1,
            },
          ],
        },
        selectionActions: <button>观看选区</button>,
      });
      const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');
      expect(toolbar?.style.top).toBe('70px');
      expect(ranges).not.toHaveBeenCalled();
    } finally {
      ranges.mockRestore();
    }
  });

  it('uses the remaining space between the floating header and handles in a short canvas', () => {
    canvasBounds = new DOMRect(0, 0, 420, 345);
    controlBounds = new DOMRect(8, 8, 404, 40);
    handleBounds = new DOMRect(80, 92, 245, 144);
    dockBounds = new DOMRect(8, 233, 404, 104);
    toolbarWidth = 320;
    renderCanvas({ selectionActions: <button>编辑 SVG 源码</button> });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');

    expect(toolbar?.style.visibility).toBe('visible');
    const top = Number.parseFloat(toolbar?.style.top ?? '');
    expect(top).toBeGreaterThanOrEqual(controlBounds.bottom);
    expect(top + 42).toBeLessThanOrEqual(handleBounds.top);
  });

  it('keeps the toolbar clear of an editor when room is available', () => {
    editorBounds = new DOMRect(60, 60, 110, 55);
    renderCanvas({
      contentById: new Map([
        [
          'card',
          <div key="editor" contentEditable suppressContentEditableWarning>
            正文
          </div>,
        ],
      ]),
      selectionActions: <button>设置文字格式</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');
    const left = Number.parseFloat(toolbar?.style.left ?? '');
    const top = Number.parseFloat(toolbar?.style.top ?? '');

    expect(toolbar?.style.visibility).toBe('visible');
    expect(
      left + toolbarWidth <= editorBounds.left ||
        left >= editorBounds.right ||
        top + 42 <= editorBounds.top ||
        top >= editorBounds.bottom,
    ).toBe(true);
  });

  it('keeps formatting accessible and moves away from the caret line in a full-screen editor', () => {
    canvasBounds = new DOMRect(0, 0, 420, 345);
    editorBounds = canvasBounds;
    toolbarWidth = 380;
    controlBounds = new DOMRect(12, 90, 44, 210);
    dockBounds = new DOMRect(280, 295, 130, 40);
    const lineBounds = new DOMRect(30, 12, 0, 40);
    const createRange = document.createRange.bind(document);
    vi.spyOn(document, 'createRange').mockImplementation(() =>
      Object.assign(createRange(), { getBoundingClientRect: () => lineBounds }),
    );
    renderCanvas({
      scene: {
        ...scene,
        objects: [
          {
            ...scene.objects[0]!,
            geometry: { x: -90, y: -90, width: 600, height: 600, rotation: 0 },
          },
        ],
      },
      initialViewport: { x: 0, y: 0, zoom: 1 },
      contentById: new Map([
        [
          'card',
          <div key="editor" contentEditable suppressContentEditableWarning>
            正在编辑文字
          </div>,
        ],
      ]),
      selectionActions: <button>设置文字格式</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');
    const editor = fixture.host.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!toolbar || !editor?.firstChild) {
      throw new Error('Expected an editor and formatting toolbar.');
    }

    expect(toolbar.style.visibility).toBe('visible');
    expect(toolbar.style.top).toBe('12px');

    act(() => {
      editor.focus();
      document.getSelection()?.collapse(editor.firstChild, 0);
      document.dispatchEvent(new Event('selectionchange'));
    });

    expect(toolbar.style.visibility).toBe('visible');
    expect(Number.parseFloat(toolbar.style.top)).toBeGreaterThanOrEqual(lineBounds.bottom);
    expect(Number.parseFloat(toolbar.style.top) + 42).toBeLessThanOrEqual(canvasBounds.bottom);
  });

  it('keeps neighboring section titles and the selected object handles clear', () => {
    handleBounds = new DOMRect(80, 100, 10, 26);
    titleBounds = new DOMRect(100, 42, 90, 33);
    renderCanvas({
      scene: {
        ...scene,
        objects: [
          ...scene.objects,
          {
            id: 'nearby-section',
            kind: 'section',
            label: '相邻标题',
            geometry: { x: 100, y: 78, width: 90, height: 100, rotation: 0 },
            version: 1,
          },
        ],
      },
      selectionActions: <button>观看选区</button>,
    });
    const toolbar = fixture.host.querySelector<HTMLElement>('[data-canvas-selection-actions]');

    expect(toolbar?.style.visibility).toBe('visible');
    expect(toolbar?.style.left).toBe('198px');
    expect(toolbar?.style.top).toBe('50px');
  });
});
