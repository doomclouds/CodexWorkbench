import { create, toBinary } from '@bufbuild/protobuf';
import { WhiteboardService as wireService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import type { BoardRoomObserver, BoardRoomSession } from '../../src/data/rooms/index.js';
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
const revisedPng = Uint8Array.of(...png, 1);
const target: SvgPreviewTarget = { objectId, payloadVersion: 0n, edge: 256 };
const object: WhiteboardObject = {
  id: objectId,
  kind: 'svg',
  label: '图解',
  geometryVersion: 0n,
  payloadVersion: 0n,
  locked: false,
  geometry: { x: 350, y: 220, width: 90, height: 90, rotation: 0 },
};

function previewFixture(
  {
    enabled = true,
    hit = true,
    missingFirst = 0,
    width = object.geometry.width,
    objects = [object],
    squarePreviews = false,
    missedEdge = 0,
    devicePixelRatio = 1,
    beforeDecode = undefined as (() => Promise<void>) | undefined,
  } = {},
  refresh?: {
    room: BoardRoomSession;
    preview: Promise<void>;
    source?: Promise<string | undefined>;
  },
) {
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

      if (refresh?.source) {
        const replacement = await refresh.source;
        if (replacement === undefined) {
          return ids.map((id) => ({ kind: 'unavailable', id, reason: 'SVG 不可用' }));
        }

        return ids.map((id) => ({
          kind: 'loaded',
          payload: { id, version: 1n, body: { kind: 'svg', value: { source: replacement } } },
        }));
      }

      return ids.map((id) => ({
        kind: 'loaded',
        payload: { id, version: 0n, body: { kind: 'svg', value: { source } } },
      }));
    },
    async getSvgPreviews(requestedBoard, targets) {
      previewReads.push({ requestedBoard, targets });
      if (targets.some(({ payloadVersion }) => payloadVersion > 0n)) {
        await refresh?.preview;
      }

      return {
        processedCount: targets.length,
        previews: hit
          ? targets
              .slice(missingFirst)
              .filter(({ edge, payloadVersion }) => {
                const replaceFromSource = payloadVersion > 0n && refresh?.source;
                return edge !== missedEdge && !replaceFromSource;
              })
              .map((target) => {
                const versionedPng = target.payloadVersion > 0n ? revisedPng : png;
                return {
                  ...target,
                  png: squarePreviews ? Uint8Array.of(target.edge / 128) : versionedPng,
                };
              })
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
    devicePixelRatio,
    room: refresh?.room,
    async prepareSvgPreview(bytes) {
      if (beforeDecode) {
        await beforeDecode();
      }

      const size = squarePreviews ? bytes[0]! * 128 : 256;
      const overview = squarePreviews ? 'blob:preview-' + String(size) : 'blob:preview';
      const url = bytes === revisedPng ? 'blob:revised-preview' : overview;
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

test('fills a free preview decoder without waiting for a slower image', async () => {
  const gates: (() => void)[] = [];
  const objects = Array.from({ length: 7 }, (_, index) => ({
    ...object,
    id: 'item-' + String(index),
  }));
  const { app, released, previewReads } = previewFixture({
    objects,
    beforeDecode: () =>
      new Promise<void>((resolve) => {
        gates.push(resolve);
      }),
  });

  try {
    await app.open(boardId);
    expect(gates).toHaveLength(5);
    await app.update(() => gates[2]!());
    expect(gates).toHaveLength(6);
    await app.update(() => gates[5]!());
    expect(gates).toHaveLength(7);
    await app.update(() => gates.forEach((resume) => resume()));
    expect(previewReads).toHaveLength(1);
    expect(app.host.querySelectorAll('[data-svg-preview-edge="256"] img')).toHaveLength(7);
  } finally {
    app.dispose();
  }
  expect(released).toHaveLength(7);
});

test.each([0, 5])(
  'displays a partial preview page with %i misses and releases late images',
  async (missingFirst) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const objects = Array.from({ length: 37 }, (_, index) => ({
      ...object,
      id: 'preview-' + String(index),
    }));
    let started = 0;
    const { app, released, previewReads, payloadReads } = previewFixture({
      missingFirst,
      objects,
      beforeDecode: async () => {
        started += 1;
        if (started > 32 - missingFirst) {
          await pending;
        }
      },
    });

    try {
      await app.open(boardId);
      await expect.poll(() => started).toBe(37 - missingFirst);
      expect(previewReads).toHaveLength(1);
      expect(app.host.querySelectorAll('[data-svg-preview-edge="256"] img')).toHaveLength(
        32 - missingFirst,
      );
      expect(payloadReads.flatMap((request) => request.ids)).toHaveLength(missingFirst);
      expect(released).toHaveLength(0);
    } finally {
      app.dispose();
      finish();
    }
    await expect.poll(() => released).toHaveLength(37 - missingFirst);
  },
);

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

test.each([
  { replaces: 'preview', expected: 'blob:revised-preview' },
  { replaces: 'invalid source', nextSource: '\ud800' },
  { replaces: 'unavailable source' },
])(
  'keeps the visible SVG while a room update reads $replaces',
  async ({ replaces, nextSource, expected }) => {
    let observer: BoardRoomObserver | undefined;
    let resolvePreview!: () => void;
    let resolveSource!: (source: string | undefined) => void;
    const preview = new Promise<void>((resolve) => {
      resolvePreview = resolve;
    });
    const requestedSource = new Promise<string | undefined>((resolve) => {
      resolveSource = resolve;
    });
    const room: BoardRoomSession = {
      open(source) {
        observer = source;
        return () => {
          observer = undefined;
        };
      },
      subscribe: () => () => undefined,
      getSnapshot: () => roomState,
      publishPresence: () => undefined,
      changeTimer: async () => {
        throw new Error('Unexpected timer command.');
      },
      getTimerReceipt: async () => undefined,
      now: () => 0,
      schedule: () => () => undefined,
    };
    const roomState = {
      status: 'online',
      actorId: 'author',
      viewId: 'local',
      boardRevision: 0n,
      canEdit: true,
      participants: [],
    } as const;
    const replacement = replaces === 'preview' ? undefined : requestedSource;
    const { app, previewReads, payloadReads } = previewFixture(
      {},
      { room, preview, source: replacement },
    );
    const image = () => app.host.querySelector('.studio-ui-svg-object img');
    const edited = { ...object, label: '新版图解', payloadVersion: 1n };
    try {
      await app.open(boardId);
      const previousImage = image();
      expect(previousImage?.getAttribute('src')).toBe('blob:preview');
      await app.update(() => {
        observer?.onContentChanged?.({
          revision: 1n,
          changedObjectIds: [objectId],
          changedObjects: [edited],
          removedObjectIds: [],
          refreshScene: false,
        });
      });
      expect(previewReads.at(-1)?.targets).toEqual([{ ...target, payloadVersion: 1n }]);
      expect(image()).toBe(previousImage);
      expect(image()?.getAttribute('src')).toBe('blob:preview');
      expect(app.host.querySelector('[data-svg-loading]')).toBeNull();

      await app.update(resolvePreview);
      if (replacement) {
        expect(payloadReads).toEqual([{ requestedBoard: boardId, ids: [objectId] }]);
        expect(image()).toBe(previousImage);
        await app.update(() => resolveSource(nextSource));
      }
      if (expected) {
        expect(image()).toBe(previousImage);
        expect(image()?.getAttribute('src')).toBe(expected);
        expect(image()?.getAttribute('alt')).toBe(edited.label);
      } else {
        expect(image()).toBeNull();
      }
      if (replaces === 'invalid source') {
        expect(app.host.textContent).toContain('SVG 图解无法显示。');
      }
    } finally {
      resolvePreview();
      resolveSource(undefined);
      app.dispose();
    }
  },
);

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
  const { app, payloadReads } = previewFixture({
    width: 125,
    missedEdge: 256,
    devicePixelRatio: 2,
  });

  try {
    await app.open(boardId);

    expect(app.host.querySelector('[data-svg-preview-edge="640"] img')).not.toBeNull();
    expect(payloadReads).toEqual([]);
  } finally {
    app.dispose();
  }
});

test('switches pixel tiers in overview and loads SVG source when selecting the object', async () => {
  const { app, payloadReads, previewReads } = previewFixture({ devicePixelRatio: 2 });
  try {
    await app.open(boardId);
    await app.click('缩放菜单');
    await app.click('150%');

    expect(previewReads.flatMap(({ targets }) => targets.map(({ edge }) => edge))).toEqual([
      256, 640,
    ]);
    expect(app.host.querySelector('[data-svg-preview-edge="640"] img')).not.toBeNull();
    expect(payloadReads).toEqual([]);

    await app.drag({ x: 375, y: 265 }, { x: 375, y: 265 });

    expect(payloadReads).toEqual([{ requestedBoard: boardId, ids: [objectId] }]);
  } finally {
    app.dispose();
  }
});

test('requests the original at a readable display size while keeping the available preview', async () => {
  const { app, payloadReads, previewReads } = previewFixture();
  try {
    await app.open(boardId);
    expect(payloadReads).toEqual([]);
    await app.click('缩放菜单');
    await app.click('200%');

    expect(previewReads).toEqual([{ requestedBoard: boardId, targets: [target] }]);
    expect(app.host.querySelector('[data-svg-preview-edge="256"] img')).not.toBeNull();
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
    width: 62,
    squarePreviews: true,
    devicePixelRatio: 5,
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
