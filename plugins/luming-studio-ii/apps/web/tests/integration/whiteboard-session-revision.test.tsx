import { expect, test } from 'vitest';
import {
  createWhiteboardSession,
  type WhiteboardObject,
  type WhiteboardPayload,
  type WhiteboardPayloadResult,
  type WhiteboardScene,
  type WhiteboardSnapshot,
} from '../../src/data/whiteboard/index.js';

const boardId = 'revision-test-board';
const objectId = 'document';

type WhiteboardSession = ReturnType<typeof createWhiteboardSession>;

function documentObject(label: string, geometryVersion: bigint, payloadVersion: bigint) {
  return {
    id: objectId,
    kind: 'document',
    label,
    geometry: { x: 0, y: 0, width: 160, height: 100, rotation: 0 },
    geometryVersion,
    payloadVersion,
    locked: false,
  } satisfies WhiteboardObject;
}

function boardScene(revision: bigint, object: WhiteboardObject): WhiteboardScene {
  return { boardId, title: '版本核对', canEdit: true, revision, objects: [object] };
}

function deferScene() {
  let deliver: ((scene: WhiteboardScene) => void) | undefined;
  const response = new Promise<WhiteboardScene>((resolve) => {
    deliver = resolve;
  });

  if (!deliver) {
    throw new Error('The deferred scene did not initialize.');
  }

  return { response, deliver };
}

function nextSnapshot(session: WhiteboardSession): Promise<WhiteboardSnapshot> {
  return new Promise((resolve) => {
    const unsubscribe = session.subscribe(() => {
      unsubscribe();
      resolve(session.getSnapshot());
    });
  });
}

function documentPayloads(ids: readonly string[]) {
  return ids.map((id) => ({
    kind: 'loaded' as const,
    payload: { id, version: 0n, body: { kind: 'document' as const, value: { blocks: [] } } },
  }));
}

test('uses the bounded payload page advertised by the scene and follows a deferred suffix', async () => {
  const original = documentObject('正文', 0n, 0n);
  const documents = Array.from({ length: 200 }, (_, index) => ({
    ...original,
    id: String(index),
  }));
  const batchSizes: number[] = [];
  const session = createWhiteboardSession(
    {
      async getScene() {
        return { ...boardScene(0n, original), objects: documents, boundedPayloadRead: true };
      },
      async getPayloads() {
        throw new Error('The scene supports bounded pages.');
      },
      async getPayloadPage(_board: string, ids: readonly string[]) {
        batchSizes.push(ids.length);
        const processed = Math.min(ids.length, 100);

        return { results: documentPayloads(ids.slice(0, processed)), processed };
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const first = nextSnapshot(session);
    session.observeVisible(documents.map(({ id }) => id));
    const shown = await first;
    expect(shown.kind === 'ready' && shown.payloads.size).toBe(100);
    const final = await nextSnapshot(session);
    expect(final.kind === 'ready' && final.payloads.size).toBe(200);
    expect(batchSizes).toEqual([192, 100]);
  } finally {
    close();
  }
});

test('loads at most 48 payloads per request and combines rapid follow-up results', async () => {
  const original = documentObject('正文', 0n, 0n);
  const documents = Array.from({ length: 105 }, (_, index) => ({
    ...original,
    id: String(index),
  }));
  const batchSizes: number[] = [];
  const shownSizes: number[] = [];
  const session = createWhiteboardSession(
    {
      async getScene() {
        return { ...boardScene(0n, original), objects: documents };
      },
      async getPayloads(_board, ids) {
        batchSizes.push(ids.length);

        return documentPayloads(ids);
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const loaded = new Promise<void>((resolve) => {
      const unsubscribe = session.subscribe(() => {
        const state = session.getSnapshot();
        if (state.kind === 'ready') {
          shownSizes.push(state.payloads.size);
          if (state.payloads.size === documents.length) {
            unsubscribe();
            resolve();
          }
        }
      });
    });
    session.observeVisible(documents.map(({ id }) => id));
    await loaded;
    expect(batchSizes).toEqual([48, 48, 9]);
    expect(shownSizes).toEqual([48, 105]);
  } finally {
    close();
  }
});

test('keeps completed payloads visible during a slow request and retries only missing objects', async () => {
  const original = documentObject('正文', 0n, 0n);
  const documents = Array.from({ length: 105 }, (_, index) => ({
    ...original,
    id: String(index),
  }));
  const batchSizes: number[] = [];
  let rejectSlowRequest: ((error: Error) => void) | undefined;
  const slowRequest = new Promise<ReturnType<typeof documentPayloads>>((_resolve, reject) => {
    rejectSlowRequest = reject;
  });
  const session = createWhiteboardSession(
    {
      async getScene() {
        return { ...boardScene(0n, original), objects: documents };
      },
      async getPayloads(_board, ids) {
        batchSizes.push(ids.length);

        return batchSizes.length === 3 ? slowRequest : documentPayloads(ids);
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const first = nextSnapshot(session);
    session.observeVisible(documents.map(({ id }) => id));
    const visible = await first;
    expect(visible.kind === 'ready' && visible.payloads.size).toBe(48);
    const intermediate = await nextSnapshot(session);
    expect(intermediate.kind === 'ready' && intermediate.payloads.size).toBe(96);
    const rejected = nextSnapshot(session);
    if (!rejectSlowRequest) {
      throw new Error('The delayed payload request was not initialized.');
    }

    rejectSlowRequest(new Error('正文连接已中断'));
    const error = await rejected;
    expect(error).toMatchObject({ kind: 'ready', payloadError: '正文连接已中断' });
    expect(error.kind === 'ready' && error.payloads.size).toBe(96);
    session.retryPayloads();
    const finished = await nextSnapshot(session);
    expect(finished.kind === 'ready' && finished.payloads.size).toBe(105);
    expect(batchSizes).toEqual([48, 48, 9, 9]);
  } finally {
    close();
  }
});

test('merges a move receipt into scene order without replacing unchanged geometry or payloads', async () => {
  const original = documentObject('正文', 0n, 0n);
  const neighbor = { ...original, id: 'neighbor' };
  const moved = { ...original, geometryVersion: 1n, geometry: { ...original.geometry, x: 48 } };
  const payload: WhiteboardPayload = {
    id: objectId,
    version: 0n,
    body: { kind: 'document', value: { blocks: [] } },
  };
  const session = createWhiteboardSession(
    {
      async getScene() {
        return { ...boardScene(0n, original), objects: [neighbor, original] };
      },
      async getPayloads() {
        return [{ kind: 'loaded', payload }];
      },
      async moveObjects({ commandId }) {
        return { kind: 'applied', boardId, commandId, revision: 1n, objects: [moved] };
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const loaded = nextSnapshot(session);
    session.observeVisible([objectId]);
    const before = await loaded;
    await session.submitMove({
      boardId,
      commandId: 'move-geometry',
      targets: [{ id: objectId, expectedGeometryVersion: 0n }],
      delta: { x: 48, y: 0 },
    });
    const after = session.getSnapshot();
    expect(after).toMatchObject({ scene: { revision: 1n, objects: [neighbor, moved] } });
    if (before.kind !== 'ready' || after.kind !== 'ready') {
      throw new Error('The board did not provide both move snapshots.');
    }

    expect(after.payloads).toBe(before.payloads);
    expect(after.scene.objects[0]).toBe(neighbor);
  } finally {
    close();
  }
});

test('keeps the last payload visible while a move receipt advances only its payload version', async () => {
  const original = documentObject('正文', 0n, 0n);
  const updated = { ...original, payloadVersion: 1n };
  let version = 0n;
  const session = createWhiteboardSession(
    {
      async getScene() {
        return boardScene(0n, original);
      },
      async getPayloads(_boardId, ids) {
        return documentPayloads(ids).map(({ kind, payload }) => ({
          kind,
          payload: { ...payload, version },
        }));
      },
      async getReceipt(_boardId, commandId) {
        version = 1n;
        return { kind: 'applied', boardId, commandId, revision: 1n, objects: [updated] };
      },
    },
    boardId,
  );
  const close = session.open();
  try {
    await nextSnapshot(session);
    session.observeVisible([objectId]);
    await nextSnapshot(session);
    const seen: (readonly [bigint | undefined, boolean])[] = [];
    const unsubscribe = session.subscribe(() => {
      const snapshot = session.getSnapshot();
      if (snapshot.kind === 'ready') {
        seen.push([
          snapshot.payloads.get(objectId)?.version,
          session.isPayloadReadPending(objectId, 1n),
        ]);
      }
    });
    await session.readReceipt('move-with-new-payload');
    await expect
      .poll(() => seen)
      .toEqual([
        [0n, true],
        [1n, false],
      ]);
    unsubscribe();
  } finally {
    close();
  }
});

test.each(['submit', 'lookup'] as const)(
  'stages a matching move status before publishing its scene through %s',
  async (route) => {
    const original = documentObject('正文', 0n, 0n);
    const moved = { ...original, geometryVersion: 1n, geometry: { ...original.geometry, x: 30 } };
    const receipt = {
      boardId,
      commandId: 'same-move',
      kind: 'applied' as const,
      revision: 1n,
      objects: [moved],
    };
    const session = createWhiteboardSession(
      {
        async getScene() {
          return boardScene(0n, original);
        },
        async getPayloads() {
          return [];
        },
        async moveObjects() {
          return receipt;
        },
        async getReceipt() {
          return receipt;
        },
      },
      boardId,
    );
    const opened = nextSnapshot(session);
    const close = session.open();
    try {
      await opened;
      const events: string[] = [];
      const stop = session.subscribe(() => events.push('scene-published'));
      try {
        function stage() {
          events.push('feedback-staged');

          return () => {
            events.push('feedback-published');
          };
        }

        await expect(session.readReceipt('another-move', stage)).rejects.toThrow('不匹配');
        expect(events).toEqual([]);
        if (route === 'submit') {
          await session.submitMove(
            {
              boardId,
              commandId: receipt.commandId,
              targets: [{ id: objectId, expectedGeometryVersion: 0n }],
              delta: { x: 30, y: 0 },
            },
            stage,
          );
        } else {
          await session.readReceipt(receipt.commandId, stage);
        }

        expect(events).toEqual(['feedback-staged', 'scene-published', 'feedback-published']);
        expect(session.getSnapshot()).toMatchObject({ scene: { revision: 1n, objects: [moved] } });

        const confirmed = session.getSnapshot();
        events.length = 0;
        await session.readReceipt(receipt.commandId, stage);
        expect(events).toEqual(['feedback-staged', 'feedback-published']);
        expect(session.getSnapshot()).toBe(confirmed);
      } finally {
        stop();
      }
    } finally {
      close();
    }
  },
);

test('projects the palette changes and distinguishes a cleared palette from an absent receipt field', async () => {
  const object = documentObject('正文', 0n, 0n);
  const original = '#3864A2';
  const session = createWhiteboardSession(
    {
      async getScene() {
        return { ...boardScene(0n, object), customColors: [original] };
      },
      async getPayloads() {
        return [];
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    expect(await opened).toMatchObject({ scene: { customColors: [original] } });
    const applied = {
      boardId,
      kind: 'applied' as const,
      commandId: 'palette-receipt',
      objects: [],
      removedIds: [],
      order: [],
      payloads: [],
    };
    session.acceptEdit({ ...applied, revision: 1n });
    expect(session.getSnapshot()).toMatchObject({
      scene: { revision: 1n, customColors: [original] },
    });
    session.acceptEdit({ ...applied, revision: 1n, customColors: [] });
    expect(session.getSnapshot()).toMatchObject({
      scene: { revision: 1n, customColors: [], objects: [object] },
    });
  } finally {
    close();
  }
});

test('keeps authoritative conflict details until a complete scene reaches that revision', async () => {
  const initial = documentObject('初始标题', 1n, 5n);
  const stale = documentObject('旧回执标题', 2n, 5n);
  const current = documentObject('最新标题', 2n, 6n);
  const payload: WhiteboardPayload = {
    id: objectId,
    version: current.payloadVersion,
    body: {
      kind: 'document',
      value: { title: current.label, document: { schemaVersion: 1, blocks: [] } },
    },
  };
  const staleRead = deferScene();
  const currentRead = deferScene();
  const reads = [
    Promise.resolve(boardScene(10n, initial)),
    staleRead.response,
    currentRead.response,
  ];
  const session = createWhiteboardSession(
    {
      getScene: () => reads.shift() ?? Promise.reject(new Error('Unexpected scene request.')),
      getPayloads: () => Promise.resolve([]),
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    expect(await opened).toMatchObject({ kind: 'ready', scene: boardScene(10n, initial) });

    session.acceptConflict({
      kind: 'conflict',
      boardId,
      commandId: 'conflicting-content',
      revision: 12n,
      objects: [current],
      payloads: [{ kind: 'loaded', payload }],
    });
    const conflictSnapshot = session.getSnapshot();
    expect(conflictSnapshot).toMatchObject({
      kind: 'ready',
      scene: boardScene(10n, current),
      payloads: new Map([[objectId, payload]]),
    });

    session.acceptEdit({
      kind: 'applied',
      boardId,
      commandId: 'late-geometry',
      revision: 11n,
      objects: [stale],
      payloads: [],
      removedIds: [],
      order: [],
    });
    expect(session.getSnapshot()).toBe(conflictSnapshot);

    const reportedStaleRead = nextSnapshot(session);
    staleRead.deliver(boardScene(11n, stale));
    expect(await reportedStaleRead).toMatchObject({
      kind: 'ready',
      scene: boardScene(10n, current),
      payloads: new Map([[objectId, payload]]),
      sceneError: expect.stringContaining('早于已确认版次'),
    });

    const caughtUp = nextSnapshot(session);
    session.reload();
    currentRead.deliver(boardScene(12n, current));
    expect(await caughtUp).toEqual({
      kind: 'ready',
      scene: boardScene(12n, current),
      payloads: new Map([[objectId, payload]]),
    });

    const moved = { ...current, geometryVersion: 3n, geometry: { ...current.geometry, x: 40 } };
    session.acceptEdit({
      kind: 'applied',
      boardId,
      commandId: 'current-geometry',
      revision: 13n,
      objects: [moved],
      payloads: [],
      removedIds: [],
      order: [],
    });
    expect(session.getSnapshot()).toMatchObject({
      kind: 'ready',
      scene: boardScene(13n, moved),
      payloads: new Map([[objectId, payload]]),
    });
  } finally {
    close();
  }
});

const roomRefreshContentKinds = [
  ['document', 'document'],
  ['table', 'table'],
  ['todo', 'todo'],
  ['svg', 'svg'],
  ['image', 'image'],
  ['video', 'video'],
  ['link', 'link'],
  ['sticker', 'sticker'],
  ['test:badge', 'extension'],
  ['ink', 'ink'],
  ['text', 'text'],
  ['shape', 'text'],
  ['note', 'text'],
  ['section', 'text'],
  ['connector', 'text'],
] as const;

test.each(roomRefreshContentKinds)(
  'keeps confirmed %s content during the room refresh',
  async (kind, bodyKind) => {
    const unedited = { ...documentObject('原版正文', 0n, 0n), kind };
    const edited = { ...documentObject('远端改动', 0n, 1n), kind };
    const payload = (object: typeof unedited): WhiteboardPayload => ({
      id: objectId,
      version: object.payloadVersion,
      body:
        bodyKind === 'ink'
          ? { kind: 'ink', points: [{ x: Number(object.payloadVersion), y: 0 }] }
          : { kind: bodyKind, value: { title: object.label } },
    });
    let latest = unedited;
    let sceneReads = 0;
    const payloadReads: (readonly string[])[] = [];
    const session = createWhiteboardSession(
      {
        async getScene() {
          sceneReads++;
          return boardScene(0n, unedited);
        },
        async getPayloads(_board, ids) {
          payloadReads.push(ids);
          return [{ kind: 'loaded', payload: payload(latest) }];
        },
      },
      boardId,
    );
    const opened = nextSnapshot(session);
    const close = session.open();
    try {
      await opened;
      const before = nextSnapshot(session);
      session.observeVisible([objectId]);
      await before;
      latest = edited;

      session.acceptRoomContent({
        revision: 1n,
        changedObjectIds: [objectId],
        changedObjects: [edited],
        removedObjectIds: [],
        refreshScene: false,
      });
      expect(session.getSnapshot()).toMatchObject({
        kind: 'ready',
        scene: boardScene(1n, edited),
        payloads: new Map([[objectId, payload(unedited)]]),
      });
      const reflected = await nextSnapshot(session);
      expect(reflected.kind === 'ready' && reflected.payloads.get(objectId)).toEqual(
        payload(edited),
      );

      const moved = { ...edited, geometryVersion: 1n, geometry: { ...edited.geometry, x: 36 } };
      session.acceptRoomContent({
        revision: 2n,
        changedObjectIds: [objectId],
        changedObjects: [moved],
        removedObjectIds: [],
        refreshScene: false,
      });
      const afterMove = session.getSnapshot();
      expect(afterMove).toMatchObject({ kind: 'ready', scene: boardScene(2n, moved) });
      expect(afterMove.kind === 'ready' && afterMove.payloads).toBe(
        reflected.kind === 'ready' && reflected.payloads,
      );
      expect(sceneReads).toBe(1);
      expect(payloadReads).toEqual([[objectId], [objectId]]);
    } finally {
      close();
    }
  },
);

test('reuses payloads for geometry receipts and follows new positions after reordering', async () => {
  const first = documentObject('第一张', 0n, 0n);
  const second = { ...first, id: 'second' };
  const initial = { ...boardScene(0n, first), objects: [first, second] };
  const session = createWhiteboardSession(
    {
      async getScene() {
        return initial;
      },
      async getPayloads(_board, ids) {
        return documentPayloads(ids);
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  function apply(revision: bigint, objects: WhiteboardObject[], order: string[] = []) {
    session.acceptEdit({
      kind: 'applied',
      boardId,
      commandId: 'edit-' + revision.toString(),
      revision,
      objects,
      removedIds: [],
      payloads: [],
      order,
    });
    const result = session.getSnapshot();
    if (result.kind !== 'ready') {
      throw new Error('Missing the edited scene.');
    }

    return result;
  }

  try {
    await opened;
    const reading = nextSnapshot(session);
    session.observeVisible([first.id, second.id]);
    const loaded = await reading;
    if (loaded.kind !== 'ready') {
      throw new Error('Missing loaded payloads.');
    }

    const resized = {
      ...second,
      geometryVersion: 1n,
      geometry: { ...second.geometry, width: 211 },
    };
    const edited = apply(1n, [resized]);
    expect(edited.scene.objects).toEqual([first, resized]);
    expect(edited.payloads).toBe(loaded.payloads);
    expect(initial.objects).toEqual([first, second]);
    const reordered = apply(2n, [], [second.id, first.id]);
    const locked = { ...resized, locked: true, geometryVersion: 2n };
    expect(apply(3n, [locked]).scene.objects).toEqual([locked, first]);
    expect(reordered.scene.objects).toEqual([resized, first]);
    expect(
      apply(4n, [{ ...first, kind: 'shape', payloadVersion: undefined }]).payloads.has(first.id),
    ).toBe(false);
  } finally {
    close();
  }
});

test('applies room metadata in place order, then uses the new positions after insertion and deletion', async () => {
  const first = documentObject('第一张', 0n, 0n);
  const second = { ...first, id: 'second' };
  const third = { ...first, id: 'third' };
  const initial = { ...boardScene(0n, first), objects: [first, second] };
  const session = createWhiteboardSession(
    {
      async getScene() {
        return initial;
      },
      async getPayloads(_board, ids) {
        return documentPayloads(ids);
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  function apply(
    revision: bigint,
    changedObjects: readonly WhiteboardObject[],
    removedObjectIds: readonly string[] = [],
  ) {
    session.acceptRoomContent({
      revision,
      changedObjects,
      changedObjectIds: changedObjects.map((object) => object.id),
      removedObjectIds,
      refreshScene: false,
    });
    const updated = session.getSnapshot();
    if (updated.kind !== 'ready') {
      throw new Error('Missing the updated room scene.');
    }

    return updated.scene.objects;
  }

  try {
    await opened;
    const locked = { ...second, locked: true, geometryVersion: 1n };
    const renamed = { ...first, label: '新标题', geometryVersion: 1n };
    const before = apply(1n, [locked, renamed]);
    expect(before).toEqual([renamed, locked]);
    expect(initial.objects).toEqual([first, second]);
    expect(apply(2n, [third], [objectId])).toEqual([locked, third]);
    const shifted = { ...third, geometry: { ...third.geometry, x: 117 }, geometryVersion: 1n };
    expect(apply(3n, [shifted])).toEqual([locked, shifted]);
    expect(before).toEqual([renamed, locked]);
  } finally {
    close();
  }
});

test('discards cached and late extension payloads after an object changes kind or is removed', async () => {
  const badge = { ...documentObject('旧对象', 0n, 0n), kind: 'test:badge' };
  const changedBadge = { ...badge, payloadVersion: 1n };
  const counter = { ...changedBadge, kind: 'test:counter' };
  function result(object: typeof badge): readonly WhiteboardPayloadResult[] {
    return [
      {
        kind: 'loaded',
        payload: {
          id: object.id,
          version: object.payloadVersion,
          body: { kind: 'extension', value: { schemaId: object.kind, data: new Uint8Array() } },
        },
      },
    ];
  }
  let deliverLatePayload: ((results: readonly WhiteboardPayloadResult[]) => void) | undefined;
  const latePayload = new Promise<readonly WhiteboardPayloadResult[]>((resolve) => {
    deliverLatePayload = resolve;
  });
  const reads = [result(badge), latePayload, result(counter)];
  const session = createWhiteboardSession(
    {
      async getScene() {
        return boardScene(0n, badge);
      },
      async getPayloads() {
        const next = reads.shift();
        if (!next) {
          throw new Error('Unexpected payload read.');
        }

        return next;
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const loaded = nextSnapshot(session);
    session.observeVisible([objectId]);
    await loaded;

    const change = { changedObjectIds: [objectId], removedObjectIds: [], refreshScene: false };
    session.acceptRoomContent({ ...change, revision: 1n, changedObjects: [changedBadge] });
    expect(reads).toHaveLength(1);
    session.acceptRoomContent({ ...change, revision: 2n, changedObjects: [counter] });
    const replaced = session.getSnapshot();
    expect(replaced).toMatchObject({
      kind: 'ready',
      scene: boardScene(2n, counter),
    });
    expect(replaced.kind === 'ready' && replaced.payloads.get(objectId)).toBeUndefined();

    const discarded = nextSnapshot(session);
    deliverLatePayload?.(result(changedBadge));
    const afterLateRead = await discarded;
    expect(afterLateRead.kind === 'ready' && afterLateRead.payloads.get(objectId)).toBeUndefined();
    const snapshot = await nextSnapshot(session);
    expect(snapshot.kind === 'ready' && snapshot.payloads.get(objectId)?.body).toEqual({
      kind: 'extension',
      value: { schemaId: 'test:counter', data: new Uint8Array() },
    });
    expect(reads).toHaveLength(0);

    session.acceptRoomContent({
      revision: 3n,
      changedObjectIds: [],
      changedObjects: [],
      removedObjectIds: [objectId],
      refreshScene: false,
    });
    const restored = { ...counter, payloadVersion: 2n };
    reads.push(result(restored));
    session.acceptRoomContent({ ...change, revision: 4n, changedObjects: [restored] });
    const pendingRestore = session.getSnapshot();
    expect(
      pendingRestore.kind === 'ready' && pendingRestore.payloads.get(objectId),
    ).toBeUndefined();
    const restoredSnapshot = await nextSnapshot(session);
    expect(
      restoredSnapshot.kind === 'ready' && restoredSnapshot.payloads.get(objectId)?.version,
    ).toBe(2n);
  } finally {
    close();
  }
});

test('coalesces room revision gaps and ordering invalidations while a scene is already fetching', async () => {
  const initial = documentObject('原版正文', 0n, 0n);
  const firstRefresh = deferScene();
  const latestRefresh = deferScene();
  const reloads = [
    Promise.resolve(boardScene(0n, initial)),
    firstRefresh.response,
    latestRefresh.response,
  ];
  let sceneReads = 0;
  let firstRefreshStarted!: () => void;
  let secondRefreshStarted!: () => void;
  const first = new Promise<void>((resolve) => {
    firstRefreshStarted = resolve;
  });
  const second = new Promise<void>((resolve) => {
    secondRefreshStarted = resolve;
  });
  const session = createWhiteboardSession(
    {
      getScene() {
        sceneReads++;
        if (sceneReads === 2) {
          firstRefreshStarted();
        } else if (sceneReads === 3) {
          secondRefreshStarted();
        }

        return reloads.shift() ?? Promise.reject(new Error('Unexpected scene fetch.'));
      },
      async getPayloads() {
        return [];
      },
    },
    boardId,
  );
  const opened = nextSnapshot(session);
  const close = session.open();
  try {
    await opened;
    const change = { changedObjectIds: [], removedObjectIds: [], refreshScene: true };
    session.acceptRoomContent({ ...change, revision: 2n });
    await first;
    session.acceptRoomContent({ ...change, revision: 3n });
    session.acceptRoomContent({ ...change, revision: 4n });
    expect(sceneReads).toBe(2);
    firstRefresh.deliver(boardScene(2n, initial));
    await second;

    const latest = nextSnapshot(session);
    latestRefresh.deliver(boardScene(4n, initial));
    expect(await latest).toMatchObject({ kind: 'ready', scene: boardScene(4n, initial) });
    expect(sceneReads).toBe(3);
  } finally {
    close();
  }
});

test.each(['room', 'receipt before room'] as const)(
  'replays the continuous room changes received during a scene recovery with %s',
  async (source) => {
    const initial = documentObject('原版正文', 0n, 0n);
    const baseline = { ...initial, geometryVersion: 2n };
    const moved = { ...baseline, geometryVersion: 3n, geometry: { ...baseline.geometry, x: 48 } };
    const latest = { ...moved, geometryVersion: 4n, geometry: { ...moved.geometry, y: 32 } };
    const recovery = deferScene();
    const payloadReads: (readonly string[])[] = [];
    const responses = [
      Promise.resolve(boardScene(0n, initial)),
      recovery.response,
      Promise.resolve(boardScene(4n, latest)),
    ];
    let sceneReads = 0;
    const session = createWhiteboardSession(
      {
        getScene() {
          return responses[sceneReads++] ?? Promise.reject(new Error('Unexpected scene request.'));
        },
        async getPayloads(_board, ids) {
          payloadReads.push(ids);
          return documentPayloads(ids);
        },
      },
      boardId,
    );
    const opened = nextSnapshot(session);
    const close = session.open();
    try {
      await opened;
      const loaded = nextSnapshot(session);
      session.observeVisible([objectId]);
      const before = await loaded;
      if (before.kind !== 'ready') {
        throw new Error('The initial whiteboard did not become ready.');
      }

      const invalidation = { changedObjectIds: [], removedObjectIds: [], refreshScene: true };
      session.acceptRoomContent({ ...invalidation, revision: 0n });
      expect(sceneReads).toBe(1);
      session.acceptRoomContent({ ...invalidation, revision: 2n });
      if (source === 'receipt before room') {
        session.acceptEdit({
          kind: 'applied',
          boardId,
          commandId: 'recovery-confirmed-write',
          revision: 4n,
          objects: [latest],
          removedIds: [],
          order: [],
          payloads: [],
        });
      }
      const update = { changedObjectIds: [objectId], removedObjectIds: [], refreshScene: false };
      session.acceptRoomContent({ ...update, revision: 3n, changedObjects: [moved] });
      session.acceptRoomContent({ ...update, revision: 4n, changedObjects: [latest] });
      expect(session.getSnapshot()).toBe(before);
      expect(sceneReads).toBe(2);

      const ready = nextSnapshot(session);
      recovery.deliver(boardScene(2n, baseline));
      const after = await ready;
      expect(after).toMatchObject({ kind: 'ready', scene: boardScene(4n, latest) });
      expect(after.kind === 'ready' && after.payloads.get(objectId)).toBe(
        before.payloads.get(objectId),
      );
      session.acceptRoomContent({ ...invalidation, revision: 4n });
      expect(sceneReads).toBe(2);
      expect(payloadReads).toEqual([[objectId]]);
    } finally {
      close();
    }
  },
);
