import { create, toBinary } from '@bufbuild/protobuf';
import { WhiteboardService as wireService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import {
  createWhiteboardService,
  type SvgPreviewTarget,
  type WhiteboardObject,
  type WhiteboardService,
} from '../../src/data/whiteboard/index.js';
import { createAppMock } from '../support/whiteboard-app-mock.js';

const boardId = 'preview-board';
const objectId = 'preview-svg';
const source =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><title>正文</title></svg>';
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const target: SvgPreviewTarget = { objectId, payloadVersion: 0n, edge: 256 };
const object: WhiteboardObject = {
  id: objectId,
  kind: 'svg',
  label: '图解',
  geometryVersion: 0n,
  payloadVersion: 0n,
  locked: false,
  geometry: { x: 350, y: 220, width: 200, height: 120, rotation: 0 },
};

function previewFixture({
  enabled = true,
  hit = true,
  width = 200,
  objects = [object],
  squarePreviews = false,
  missedEdge = 0,
} = {}) {
  const released: string[] = [];
  const payloadReads: { requestedBoard: string; ids: readonly string[] }[] = [];
  const previewReads: { requestedBoard: string; targets: readonly SvgPreviewTarget[] }[] = [];
  const service: WhiteboardService = {
    async getScene() {
      return {
        boardId,
        title: '图解缓存板',
        revision: 0n,
        canEdit: true,
        objects: objects.map((object) => ({ ...object, geometry: { ...object.geometry, width } })),
        svgPreviews: enabled,
      };
    },
    async getPayloads(requestedBoard, ids) {
      payloadReads.push({ requestedBoard, ids });

      return ids.map((id) => ({
        kind: 'loaded',
        payload: { id, version: 0n, body: { kind: 'svg', value: { source } } },
      }));
    },
    async getSvgPreviews(requestedBoard, targets) {
      previewReads.push({ requestedBoard, targets });

      return {
        processedCount: targets.length,
        previews: hit
          ? targets
              .filter(({ edge }) => edge !== missedEdge)
              .map((target) => ({
                ...target,
                png: squarePreviews ? Uint8Array.of(target.edge / 128) : png,
              }))
          : [],
      };
    },
    async moveObjects() {
      throw new Error('Unexpected move.');
    },
    async getReceipt() {
      return undefined;
    },
  };
  const app = createAppMock(service, {
    async prepareSvgPreview(bytes) {
      const size = squarePreviews ? bytes[0]! * 128 : 256;
      const url = squarePreviews ? 'blob:preview-' + String(size) : 'blob:preview';
      return {
        url,
        width: size,
        height: squarePreviews ? size : 154,
        release: () => {
          released.push(url);
        },
      };
    },
  });

  return { app, released, payloadReads, previewReads };
}

test('opens the whiteboard with a versioned overview PNG and releases it on close', async () => {
  const { app, released, payloadReads, previewReads } = previewFixture();
  try {
    await app.open(boardId);

    expect(previewReads).toEqual([{ requestedBoard: boardId, targets: [target] }]);
    expect(payloadReads).toEqual([]);
    const preview = app.host.querySelector('[data-svg-preview-edge="256"] img');
    expect(preview?.getAttribute('src')).toBe('blob:preview');
    expect(preview?.getAttribute('alt')).toBe('图解');
  } finally {
    app.dispose();
  }
  expect(released).toEqual(['blob:preview']);
});

test('falls back to real SVG after a preview miss and preserves the older service path', async () => {
  for (const enabled of [true, false]) {
    const { app, payloadReads, previewReads } = previewFixture({ enabled, hit: false });
    try {
      await app.open(boardId);

      expect(previewReads).toHaveLength(enabled ? 1 : 0);
      expect(payloadReads).toEqual([{ requestedBoard: boardId, ids: [objectId] }]);
      const raw = app.host.querySelector('.studio-ui-svg-object img');
      expect(raw?.getAttribute('src')).toContain(encodeURIComponent(source));
    } finally {
      app.dispose();
    }
  }
});

test('uses an already requested higher preview when the preferred tier is missing', async () => {
  const { app, payloadReads } = previewFixture({ width: 245, missedEdge: 256 });
  try {
    await app.open(boardId);

    expect(app.host.querySelector('[data-svg-preview-edge="640"] img')).not.toBeNull();
    expect(payloadReads).toEqual([]);
  } finally {
    app.dispose();
  }
});

test('switches previews on zoom and loads SVG source only after selecting the object', async () => {
  const { app, payloadReads, previewReads } = previewFixture();
  try {
    await app.open(boardId);
    await app.click('缩放菜单');
    await app.click('200%');

    expect(previewReads.flatMap(({ targets }) => targets.map(({ edge }) => edge))).toEqual([
      256, 640,
    ]);
    expect(app.host.querySelector('[data-svg-preview-edge="640"] img')).not.toBeNull();
    expect(payloadReads).toEqual([]);

    await app.drag({ x: 450, y: 265 }, { x: 450, y: 265 });

    expect(payloadReads).toEqual([{ requestedBoard: boardId, ids: [objectId] }]);
  } finally {
    app.dispose();
  }
});

test('shows the 1024 preview before reading source above the largest display tier', async () => {
  const { app, payloadReads, previewReads } = previewFixture({ width: 450 });
  try {
    await app.open(boardId);
    await app.click('缩放菜单');
    await app.click('200%');

    expect(previewReads.flatMap(({ targets }) => targets.map(({ edge }) => edge))).toEqual([
      640, 1024,
    ]);
    expect(app.host.querySelector('[data-svg-preview-edge="1024"] img')).not.toBeNull();
    expect(payloadReads).toEqual([]);

    await app.update(() => {
      app.canvas().dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          clientX: 450,
          clientY: 265,
          deltaY: -300,
        }),
      );
    });

    await expect.poll(() => payloadReads).toEqual([{ requestedBoard: boardId, ids: [objectId] }]);
  } finally {
    app.dispose();
  }
});

test('promotes visible previews after speculative 1024 images compete for the pixel budget', async () => {
  const objects = Array.from({ length: 18 }, (_, index) => ({
    ...object,
    id: 'row-' + String(index),
    geometry: { ...object.geometry, y: 146 + index * 17, height: 10 },
  }));
  const { app, released, payloadReads } = previewFixture({
    objects,
    width: 310,
    squarePreviews: true,
  });

  try {
    await app.open(boardId);
    await app.click('缩放菜单');
    await app.click('200%');

    expect(released).toContain('blob:preview-1024');
    expect(payloadReads).toEqual([]);
    await app.update(() => {
      app.canvas().dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          clientX: 450,
          clientY: 300,
          deltaY: -75,
        }),
      );
    });

    const visibleIds = objects.slice(1, -1).map(({ id }) => id);
    await expect
      .poll(() =>
        visibleIds.filter((id) =>
          app.host.querySelector(`[data-canvas-object="${id}"] [data-svg-preview-edge="1024"]`),
        ),
      )
      .toEqual(visibleIds);
    expect(app.host.querySelector('[aria-label="缩放菜单"]')?.textContent).toContain('224%');
    expect(app.host.querySelector('[data-canvas-object="row-17"]')).not.toBeNull();
    expect(payloadReads).toEqual([]);
  } finally {
    app.dispose();
  }
});

test('decodes a budgeted preview prefix and rejects a result for an unprocessed object', async () => {
  const method = wireService.method.getSvgPreviews;
  const second = { ...target, objectId: 'second-svg' };
  const service = (hit: SvgPreviewTarget) =>
    createWhiteboardService(async (path) => {
      expect(path).toBe('/luming.studio.v1.WhiteboardService/GetSvgPreviews');

      return toBinary(
        method.output,
        create(method.output, { boardId, processedCount: 1, previews: [{ ...hit, png }] }),
      );
    });
  await expect(service(target).getSvgPreviews?.(boardId, [target, second])).resolves.toEqual({
    processedCount: 1,
    previews: [{ ...target, png }],
  });
  await expect(service(second).getSvgPreviews?.(boardId, [target, second])).rejects.toThrow(
    '服务返回的 SVG 预览与请求不符。',
  );
});
