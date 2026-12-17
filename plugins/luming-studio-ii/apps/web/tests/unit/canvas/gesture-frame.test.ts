import { expect, it } from 'vitest';

import {
  gestureFrame,
  type PointerSession,
} from '../../../src/ui/domain/canvas/canvas-gesture-frame.js';
import type { CanvasObjectChange } from '../../../src/ui/domain/canvas/contracts.js';
import { createSceneIndex } from '../../../src/ui/domain/canvas/scene/index.js';

it('reuses alignment candidates throughout a drag and refreshes them for a changed projection', () => {
  const geometry = { x: 10, y: 20, width: 100, height: 60, rotation: 0 };
  const session: PointerSession = {
    pointerId: 1,
    pointerType: 'mouse',
    origin: { x: 0, y: 0 },
    start: { x: 30, y: 30 },
    viewport: { x: 0, y: 0, zoom: 1 },
    tool: 'select',
    action: {
      kind: 'transform',
      duplicate: false,
      transform: {
        kind: 'move',
        interactionId: 'drag',
        start: { x: 30, y: 30 },
        targets: [{ id: 'moving', expectedVersion: 1, geometry }],
      },
    },
  };
  const scene = createSceneIndex([]);
  let queries = 0;
  const index = {
    ...scene,
    fullyWithin: () => false,
    queryEntries: (bounds: Parameters<typeof scene.queryEntries>[0]) => {
      queries += 1;

      return scene.queryEntries(bounds);
    },
  };
  const pending = new Map<string, CanvasObjectChange>();
  const state = { index, pending, size: { width: 800, height: 600 } };

  expect(gestureFrame(session, { x: 45, y: 35 }, {}, state).preview?.kind).toBe('move');
  gestureFrame(session, { x: 48, y: 35 }, {}, state);
  gestureFrame(session, { x: 51, y: 39 }, {}, state);
  expect(queries).toBe(1);

  gestureFrame(session, { x: 53, y: 41 }, {}, { ...state, size: { width: 640, height: 600 } });
  expect(queries).toBe(2);
  gestureFrame(session, { x: 55, y: 42 }, {}, { ...state, pending: new Map(pending) });
  expect(queries).toBe(3);
  gestureFrame({ ...session, viewport: { x: 1, y: 0, zoom: 2 } }, { x: 56, y: 43 }, {}, state);
  expect(queries).toBe(4);
  gestureFrame(session, { x: 57, y: 44 }, {}, { ...state, index: { ...index } });
  expect(queries).toBe(5);
});
