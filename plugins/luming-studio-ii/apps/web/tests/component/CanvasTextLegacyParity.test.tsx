import { expect, test, vi } from 'vitest';
import { Canvas, type CanvasScene } from '../../src/ui/domain/canvas/index.js';
import {
  connectorExtension,
  noteExtension,
  sectionExtension,
  shapeExtension,
  textExtension,
} from '../../src/ui/domain/objects/text/index.js';
import { createControlFixture } from '../support/render-control.js';

const scene: CanvasScene = {
  boardId: 'caption-parity',
  revision: 3,
  objects: [
    {
      id: 'shape',
      kind: 'shape',
      label: '形状标题',
      geometry: { x: 40, y: 40, width: 200, height: 80, rotation: 0 },
      version: 1,
    },
    {
      id: 'section',
      kind: 'section',
      label: '分区标题',
      geometry: { x: 40, y: 160, width: 200, height: 90, rotation: 0 },
      version: 1,
    },
    {
      id: 'connector',
      kind: 'connector',
      label: '连线标题',
      geometry: { x: 40, y: 300, width: 200, height: 30, rotation: 0 },
      version: 1,
      connection: { start: { point: { x: 40, y: 300 } }, end: { point: { x: 240, y: 330 } } },
    },
  ],
};

test('zooming the canvas keeps mounted text and note content and still accepts new payloads', () => {
  const fixture = createControlFixture();
  const bounds = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 720, 500));
  const read = vi.fn((id: string) => ({ text: '原文' + id }));
  const objects = (['text', 'note'] as const).map((kind, i) => ({
    id: kind,
    kind,
    label: kind,
    version: 1,
    geometry: { x: 40, y: i * 100 + 40, width: 160, height: 80, rotation: 0 },
  }));
  const payloadById = new Map(
    objects.map(({ id }) => [
      id,
      {
        version: 1,
        get value() {
          return read(id);
        },
      },
    ]),
  );
  const props = {
    scene: { ...scene, objects },
    viewId: 'text-zoom',
    label: '缩放文字与便签',
    selection: [],
    tool: 'select' as const,
    canEdit: false,
    objectExtensions: [textExtension, noteExtension],
    onSelectionChange: vi.fn(),
    onEditIntent: vi.fn(),
  };

  try {
    fixture.render(<Canvas {...props} payloadById={payloadById} />);
    expect(fixture.host.textContent).toContain('原文text');
    expect(fixture.host.textContent).toContain('原文note');
    const world = fixture.host.querySelector<HTMLElement>('.studio-canvas__world');
    read.mockClear();
    for (const zoom of [0.125, 1.25, 0.5]) {
      const viewportRequest = { requestId: String(zoom), viewport: { x: 0, y: 0, zoom } };
      fixture.render(
        <Canvas {...props} payloadById={payloadById} viewportRequest={viewportRequest} />,
      );
      expect(world?.style.transform).toContain('scale(' + zoom + ')');
    }
    expect(read).not.toHaveBeenCalled();
    const updated = new Map(payloadById);
    updated.set('text', { version: 2, value: { text: '已更新' } });
    fixture.render(<Canvas {...props} payloadById={updated} />);
    expect(fixture.host.textContent).toContain('已更新');
    expect(fixture.host.textContent).toContain('原文note');
    expect(read).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
    bounds.mockRestore();
  }
});

test('rechecks concealed labels on a mixed overview when the payload or zoom changes', () => {
  const fixture = createControlFixture();
  const bounds = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 900, 600));
  const objects = Array.from({ length: 260 }, (_, i) => ({
    ...scene.objects[0]!,
    id: 'item-' + i,
    geometry: { x: (i % 20) * 100, y: Math.floor(i / 20) * 80, width: 96, height: 70, rotation: 0 },
  }));
  const mixed = {
    ...scene,
    objects: [...objects, { ...objects[0]!, id: 'text', kind: 'text' as const }],
  };
  const draw = (zoom: number, version: number, fontSize: number) =>
    fixture.render(
      <Canvas
        viewId="overview"
        label="图形概览"
        scene={mixed}
        selection={[]}
        tool="select"
        canEdit={false}
        initialViewport={{ x: 0, y: 0, zoom: 0.35 }}
        viewportRequest={{ requestId: String(zoom), viewport: { x: 0, y: 0, zoom } }}
        objectExtensions={[shapeExtension, textExtension]}
        payloadById={new Map([['item-0', { version, value: { text: '更新标签', fontSize } }]])}
        onSelectionChange={vi.fn()}
        onEditIntent={vi.fn()}
      />,
    );

  try {
    draw(0.35, 1, 12);
    expect(fixture.host.querySelectorAll('[data-canvas-object]').length).toBeGreaterThan(256);
    expect(fixture.host.textContent).not.toContain('更新标签');
    draw(0.35, 2, 32);
    expect(fixture.host.textContent).toContain('更新标签');
    draw(0.2, 2, 32);
    expect(fixture.host.textContent).not.toContain('更新标签');
    draw(0.4, 2, 32);
    expect(fixture.host.textContent).toContain('更新标签');
  } finally {
    fixture.dispose();
    bounds.mockRestore();
  }
});

test('renders the persisted shape, section, and connector caption once through the Canvas extensions', () => {
  const fixture = createControlFixture();
  const bounds = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 720, 500));

  try {
    const payloadById = new Map(
      scene.objects.map(({ id, label }) => [
        id,
        { version: 3, value: { text: label, bold: true, italic: true } },
      ]),
    );
    fixture.render(
      <Canvas
        viewId="caption-parity-view"
        label="复开白板"
        scene={scene}
        selection={[]}
        tool="select"
        canEdit={false}
        initialViewport={{ x: 0, y: 0, zoom: 1 }}
        objectExtensions={[shapeExtension, sectionExtension, connectorExtension]}
        payloadById={payloadById}
        onSelectionChange={vi.fn()}
        onEditIntent={vi.fn()}
      />,
    );

    for (const { id, label } of scene.objects) {
      const object = fixture.host.querySelector(`[data-canvas-object="${id}"]`);
      expect(object?.textContent).toBe(label);
      const text = object?.querySelector<HTMLElement>('.studio-ui-text-object');
      expect(text?.style.fontWeight).toBe('700');
      expect(text?.style.fontStyle).toBe('italic');
    }
  } finally {
    fixture.dispose();
    bounds.mockRestore();
  }
});
