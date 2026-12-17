import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Canvas,
  type CanvasObjectPayload,
  type CanvasObjectViewProps,
  type CanvasProps,
} from '../../src/ui/domain/canvas/index.js';
import { studioObjectExtensions } from '../../src/ui/domain/objects/index.js';
import { createControlFixture } from '../support/render-control.js';

const geometry = { x: 80, y: 70, width: 320, height: 180, rotation: 0 };
const documentObject = {
  id: 'doc',
  kind: 'document',
  label: '文档',
  geometry,
  version: 1,
  locked: true,
} as const;
const scene = {
  boardId: 'legacy-native',
  revision: 1,
  objects: [
    documentObject,
    { id: 'todo', kind: 'todo', label: '清单', geometry: { ...geometry, x: 440 }, version: 1 },
    { id: 'video', kind: 'video', label: '视频', geometry: { ...geometry, y: 310 }, version: 1 },
  ],
} satisfies CanvasProps['scene'];
const payloads = new Map<string, CanvasObjectPayload>([
  [
    'doc',
    {
      version: 1,
      value: { title: '文档', version: 1, document: { schemaVersion: 1, blocks: [] } },
    },
  ],
  ['todo', { version: 1, value: { id: 'todo', revision: 1, title: '清单', items: [] } }],
  ['video', { version: 1, value: { src: 'https://example.test/demo.mp4' } }],
]);

function scrollTo(this: HTMLElement, options: ScrollToOptions) {
  this.scrollTop = options.top ?? this.scrollTop;
  this.scrollLeft = options.left ?? this.scrollLeft;
}

if (typeof HTMLElement.prototype.scrollTo !== 'function') {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: scrollTo, configurable: true });
}

function element(root: HTMLElement, selector: string) {
  const match = root.querySelector<HTMLElement>(selector);
  if (!match) {
    throw new Error('Expected a Canvas element for ' + selector);
  }

  return match;
}

function wheel(target: HTMLElement, options: WheelEventInit = {}) {
  const event = new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    deltaY: 12,
    ...options,
  });
  act(() => {
    target.dispatchEvent(event);
  });

  return event.defaultPrevented;
}

async function flushFrame() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

describe('Canvas legacy native content parity', () => {
  let fixture: ReturnType<typeof createControlFixture>;

  beforeEach(() => {
    fixture = createControlFixture();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 900, 550),
    );
  });

  afterEach(() => {
    fixture.dispose();
    vi.restoreAllMocks();
  });

  function render(props: Partial<CanvasProps> = {}) {
    fixture.render(
      <Canvas
        viewId="native-parity"
        label="白板画布"
        scene={scene}
        selection={[]}
        tool="select"
        canEdit
        initialViewport={{ x: 0, y: 0, zoom: 1 }}
        objectExtensions={studioObjectExtensions}
        payloadById={payloads}
        {...props}
        onSelectionChange={props.onSelectionChange ?? vi.fn()}
        onEditIntent={props.onEditIntent ?? vi.fn()}
      />,
    );
  }

  it.each([
    { fill: undefined, scheme: 'light', zoom: 1 },
    { fill: '#232730', scheme: 'dark', zoom: 0.25 },
  ])(
    'preserves document and todo paper at zoom $zoom before empty payloads arrive',
    ({ fill, scheme, zoom }) => {
      fixture.host.style.colorScheme = 'dark';
      const sceneWithPaper = {
        ...scene,
        objects: scene.objects.map((object) =>
          object.kind === 'document' || object.kind === 'todo' ? { ...object, fill } : object,
        ),
      };
      const props = { scene: sceneWithPaper, initialViewport: { x: 0, y: 0, zoom } };

      render({ ...props, payloadById: new Map() });
      const docFrame = element(fixture.host, '[data-document-content-unavailable]');
      const todoFrame = element(fixture.host, '[data-todo-content-unavailable]');
      const paper = element(docFrame, '.studio-document-unavailable');
      const todoPaper = todoFrame.style.getPropertyValue('--todo-paper');

      expect(docFrame.dataset.paperScheme).toBe(scheme);
      expect(todoFrame.dataset.todoScheme).toBe(fill ? scheme : undefined);
      expect(docFrame.querySelector('.studio-document-title')?.textContent).toBe('文档');
      expect(todoFrame.querySelector('.studio-object-todo__title')?.textContent).toBe('清单');
      expect(paper.style.backgroundColor).not.toBe('');
      expect(todoPaper).toBe(fill ?? '');

      render(props);
      expect(fixture.host.querySelector('[data-document-content-unavailable]')).toBeNull();
      expect(fixture.host.querySelector('[data-todo-content-unavailable]')).toBeNull();
      expect(element(fixture.host, '.studio-document-paper').style.backgroundColor).toBe(
        paper.style.backgroundColor,
      );
      expect(
        element(fixture.host, '[data-todo-id="todo"]').style.getPropertyValue('--todo-paper'),
      ).toBe(todoPaper);
    },
  );

  it.each([
    { zoom: 0.05, width: 540, height: 420, docLayout: 'outline', todoLayout: 'outline', size: 12 },
    { zoom: 0.05, width: 1280, height: 560, docLayout: 'thumbnail', todoLayout: 'title', size: 12 },
    { zoom: 0.18, width: 540, height: 420, docLayout: 'thumbnail', todoLayout: 'title', size: 12 },
    {
      zoom: 0.4,
      width: 680,
      height: 560,
      docLayout: 'compact',
      todoLayout: undefined,
      size: 12.24,
    },
  ])(
    'uses the same native title layout at $zoom for $width px cards while loading',
    ({ zoom, width, height, docLayout, todoLayout, size }) => {
      const props = {
        scene: {
          ...scene,
          objects: scene.objects.map((object) =>
            object.kind === 'document' || object.kind === 'todo'
              ? { ...object, geometry: { ...object.geometry, width, height } }
              : object,
          ),
        },
        initialViewport: { x: 0, y: 0, zoom },
      };

      render({ ...props, payloadById: new Map() });
      const waitingDoc = element(fixture.host, '[data-document-content-unavailable]');
      const waitingTodo = element(fixture.host, '[data-todo-content-unavailable]');
      expect(waitingDoc.dataset.documentLayout).toBe(docLayout);
      expect(waitingTodo.dataset.todoHeadingLayout).toBe(todoLayout);
      const titleSize = waitingTodo.style.getPropertyValue('--todo-title-size');
      expect(Number.parseFloat(titleSize) * zoom).toBeCloseTo(size);

      render(props);
      expect(element(fixture.host, '.studio-document-surface').dataset.documentLayout).toBe(
        docLayout,
      );
      const todo = element(fixture.host, '[data-todo-id="todo"]');
      expect(todo.dataset.todoHeadingLayout).toBe(todoLayout);
      expect(todo.style.getPropertyValue('--todo-title-size')).toBe(titleSize);
    },
  );

  it('keeps outline bodies mounted and restores the current permissions when zooming in during a save', async () => {
    const onObjectIntent = vi.fn();
    const initialViewport = { x: 0, y: 0, zoom: 0.1 };
    const props = { initialViewport, onObjectIntent };
    const { host } = fixture;
    const edit = '[aria-label="编辑文档"]';
    const move = '[aria-label="移动任务清单"]';
    render(props);
    const doc = element(host, '[aria-label="文档正文"]');
    const todo = element(host, '[data-todo-id="todo"]');
    expect(host.querySelector('.studio-document-top')).toBeNull();
    expect(host.querySelector('.studio-object-todo__heading')).toBeNull();
    render({ ...props, canEdit: false });
    render({
      ...props,
      canEdit: false,
      viewportRequest: { requestId: 'detail', viewport: { x: 0, y: 0, zoom: 1 } },
    });
    await flushFrame();
    expect(element(host, '[aria-label="文档正文"]')).toBe(doc);
    expect(host.querySelector(edit)).toBeNull();
    expect(host.querySelector(move)).toBeNull();
    expect(element(host, '[aria-label="阅读文档"]')).toBeTruthy();
    render(props);
    expect(element(host, edit).matches(':disabled')).toBe(false);
    expect(element(host, move).matches(':disabled')).toBe(false);
    render({ ...props, viewportRequest: { requestId: 'out', viewport: initialViewport } });
    await flushFrame();
    expect(host.querySelector(edit)).toBeNull();
    expect(host.querySelector(move)).toBeNull();
    expect(element(host, '[aria-label="文档正文"]')).toBe(doc);
    expect(element(host, '[data-todo-id="todo"]')).toBe(todo);
    expect(onObjectIntent).not.toHaveBeenCalled();
  });

  it('keeps idle outline views independent of board writes and resubscribes while retained', () => {
    const observe = vi.fn<(props: CanvasObjectViewProps) => void>();
    const todo = studioObjectExtensions.find(({ kind }) => kind === 'todo')!;
    function View(props: CanvasObjectViewProps) {
      observe(props);

      return <span>{props.object.label}</span>;
    }

    const props = {
      initialViewport: { x: 0, y: 0, zoom: 0.1 },
      objectExtensions: [{ ...todo, View }],
      onObjectIntent: vi.fn(),
      selection: [],
    };
    render(props);
    const retain = observe.mock.lastCall?.[0].onRetentionChange;
    expect(retain).toBeDefined();
    expect(observe.mock.lastCall?.[0].readOnly).toBe(true);
    observe.mockClear();
    render({ ...props, canEdit: false });
    render(props);
    expect(observe).not.toHaveBeenCalled();
    act(() => retain?.(true));
    expect(observe.mock.lastCall?.[0].readOnly).toBe(false);
    render({ ...props, canEdit: false });
    expect(observe.mock.lastCall?.[0].readOnly).toBe(true);
    render(props);
    expect(observe.mock.lastCall?.[0].readOnly).toBe(false);
    act(() => retain?.(false));
    expect(observe.mock.lastCall?.[0].readOnly).toBe(true);
    render({ ...props, selection: ['todo'] });
    expect(observe.mock.lastCall?.[0].readOnly).toBe(false);
  });

  it('leaves document and todo scrolling with Canvas until the body owns a single selection', () => {
    render();
    const doc = element(fixture.host, '[aria-label="文档正文"]');
    const todo = element(fixture.host, '[aria-label="任务列表"]');
    const expand = element(fixture.host, '[aria-label="展开文档"]');
    const expandTodo = element(fixture.host, '[aria-label="展开任务清单"]');
    expect(expand.closest('[inert]')).toBeNull();
    expect(expandTodo.closest('[inert]')).toBeNull();
    expect(doc.closest('[inert]')).not.toBeNull();
    expect(todo.closest('[inert]')).not.toBeNull();
    expect(wheel(doc)).toBe(true);
    expect(wheel(todo)).toBe(true);

    render({ selection: ['doc'] });
    expect(doc.closest('[inert]')).toBeNull();
    expect(wheel(doc)).toBe(false);
    expect(wheel(todo)).toBe(true);

    render({ selection: ['todo'] });
    expect(todo.closest('[inert]')).toBeNull();
    expect(wheel(doc)).toBe(true);
    expect(wheel(todo)).toBe(false);

    render({ selection: ['doc', 'todo'] });
    expect(wheel(doc)).toBe(true);
    expect(wheel(todo)).toBe(true);
  });

  it('keeps the move grip on a selected native video and respects edit permission', () => {
    const selector = '[data-canvas-object="video"] button[aria-label="移动 视频"]';
    render({ selection: ['video'] });
    expect(element(fixture.host, selector).matches(':disabled')).toBe(false);
    render({ selection: ['video'], canEdit: false });
    expect(element(fixture.host, selector).matches(':disabled')).toBe(true);
    render({ selection: ['todo'] });
    expect(fixture.host.querySelector(selector)).toBeNull();
  });

  it('releases video controls and wheel ownership below 128 by 72 screen pixels', async () => {
    render({ initialViewport: { x: 0, y: 0, zoom: 0.4 } });
    const video = fixture.host.querySelector('video');
    if (!video) {
      throw new Error('Expected the video extension to render its player.');
    }

    expect(video.controls).toBe(true);
    expect(wheel(video)).toBe(false);
    render({
      viewportRequest: { requestId: 'shrink-video', viewport: { x: 0, y: 0, zoom: 0.39 } },
    });
    await flushFrame();
    expect(fixture.host.querySelector('video')).toBe(video);
    expect(video.controls).toBe(false);
    expect(wheel(video)).toBe(true);
  });

  it('updates unselected video controls immediately when a wheel zoom crosses the pixel threshold', async () => {
    render({ initialViewport: { x: 0, y: 0, zoom: 0.4 } });
    const video = fixture.host.querySelector('video');
    if (!video) {
      throw new Error('Expected the video extension to render its player.');
    }

    expect(video.controls).toBe(true);
    const root = element(fixture.host, '[data-canvas-root]');
    expect(wheel(root, { ctrlKey: true, deltaY: 20 })).toBe(true);
    await flushFrame();

    expect(video.controls).toBe(false);
    expect(wheel(video)).toBe(true);
  });

  it('skips hidden heading updates within an outline and restores current detail on entry', async () => {
    render({ initialViewport: { x: 0, y: 0, zoom: 0.1 } });
    const todo = element(fixture.host, '[data-todo-id="todo"]');
    const doc = element(fixture.host, '.studio-document-surface');
    const style = todo.style.cssText;
    const setZoom = (zoom: number) =>
      render({ viewportRequest: { requestId: String(zoom), viewport: { x: 0, y: 0, zoom } } });

    setZoom(0.13);
    await flushFrame();
    expect(doc.dataset.documentLayout).toBe('outline');
    expect(todo.dataset.todoHeadingLayout).toBe('outline');
    expect(todo.style.cssText).toBe(style);
    setZoom(0.25);
    await flushFrame();
    expect(doc.dataset.documentLayout).toBe('thumbnail');
    expect(todo.dataset.todoHeadingLayout).toBe('title');
    expect(todo.style.getPropertyValue('--todo-screen-unit')).toBe('4px');
    setZoom(1);
    await flushFrame();
    expect(doc.dataset.documentLayout).toBe('detail');
    expect(todo.dataset.todoHeadingLayout).toBeUndefined();
    expect(todo.style.getPropertyValue('--todo-screen-unit')).toBe('1px');
  });

  it('holds offscreen layouts until the same document and todo come back into view', async () => {
    render({ initialViewport: { x: 0, y: 0, zoom: 0.1 } });
    const doc = element(fixture.host, '.studio-document-surface');
    const todo = element(fixture.host, '[data-todo-id="todo"]');
    expect(doc.dataset.documentLayout).toBe('outline');
    expect(todo.dataset.todoHeadingLayout).toBe('outline');

    render({
      viewportRequest: { requestId: 'away', viewport: { x: -9000, y: 0, zoom: 2 } },
    });
    await flushFrame();
    expect(doc.dataset.documentLayout).toBe('outline');
    expect(todo.dataset.todoHeadingLayout).toBe('outline');

    render({
      viewportRequest: { requestId: 'back', viewport: { x: 0, y: 0, zoom: 1 } },
    });
    await flushFrame();
    expect(element(fixture.host, '.studio-document-surface')).toBe(doc);
    expect(element(fixture.host, '[data-todo-id="todo"]')).toBe(todo);
    expect(doc.dataset.documentLayout).toBe('detail');
    expect(todo.dataset.todoHeadingLayout).toBeUndefined();
  });

  it('uses live detail when a remote preview moves a retained outline back onscreen', async () => {
    render({ initialViewport: { x: 0, y: 0, zoom: 0.1 } });
    const todo = element(fixture.host, '[data-todo-id="todo"]');
    const away = { requestId: 'away', viewport: { x: -9000, y: 0, zoom: 1 } };
    render({ viewportRequest: away });
    await flushFrame();
    expect(todo.dataset.todoHeadingLayout).toBe('outline');
    render({
      viewportRequest: away,
      remoteGesturePreviews: [
        {
          kind: 'move',
          changes: [{ id: 'todo', expectedVersion: 1, geometry: { ...geometry, x: 9040 } }],
        },
      ],
    });
    await flushFrame();
    expect(element(fixture.host, '[data-canvas-object="todo"]').style.left).toBe('9040px');
    expect(todo.dataset.todoHeadingLayout).toBeUndefined();
  });

  it('caps only visited offscreen bodies after shrinking a cached overview', async () => {
    const tableGeometry = { x: 0, y: 70, width: 12, height: 12, rotation: 0 };
    const table = { kind: 'table', label: '表格', version: 1 } as const;
    const tables = Array.from({ length: 260 }, (_, index) => ({
      ...table,
      id: 'offscreen-table-' + index,
      geometry: { ...tableGeometry, x: index * 24 },
    })) satisfies CanvasProps['scene']['objects'];
    const onscreen = {
      ...table,
      id: 'onscreen-table',
      geometry: { ...tableGeometry, x: 8_000 },
    };
    const cachedTables = new Map<string, CanvasObjectPayload>(payloads);
    for (const { id } of [...tables, onscreen]) {
      cachedTables.set(id, { version: 1, value: { id, width: tableGeometry.width, version: 1 } });
    }

    const overview: Partial<CanvasProps> = {
      scene: { ...scene, objects: [documentObject, ...tables, onscreen] },
      selection: ['doc'],
      payloadById: cachedTables,
      initialViewport: { x: 0, y: 0, zoom: 0.1 },
    };
    render(overview);
    const offscreenSelector = '[data-canvas-object^="offscreen-table-"]';
    expect(fixture.host.querySelectorAll(offscreenSelector)).toHaveLength(tables.length);
    const focused = element(fixture.host, '[aria-label="文档正文"]');
    act(() => {
      focused.focus();
    });
    expect(document.activeElement).toBe(focused);

    render({
      ...overview,
      viewportRequest: { requestId: 'narrow', viewport: { x: -7_900, y: 0, zoom: 1 } },
    });
    await flushFrame();

    const retained = fixture.host.querySelectorAll(offscreenSelector);
    expect(retained).toHaveLength(256);
    expect(retained[0]?.getAttribute('data-canvas-object')).toBe('offscreen-table-4');
    expect(fixture.host.querySelector('[data-canvas-object="onscreen-table"]')).not.toBeNull();
    expect(document.activeElement).toBe(focused);
  });
});
