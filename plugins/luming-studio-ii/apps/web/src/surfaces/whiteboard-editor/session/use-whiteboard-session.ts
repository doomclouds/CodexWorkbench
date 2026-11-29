import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createWhiteboardSession, type WhiteboardService } from '../../../data/whiteboard/index.js';
import type { BoardPreviewFrame } from '../board-features.js';

export type WhiteboardSession = ReturnType<typeof createWhiteboardSession>;

export function useWhiteboardSession(service: WhiteboardService, boardId: string) {
  const session = useMemo(() => createWhiteboardSession(service, boardId), [service, boardId]);
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => session.open(), [session]);

  return { session, state };
}

export function useWhiteboardPreviewSession({
  scene,
  loadPayloads,
}: Pick<BoardPreviewFrame, 'scene' | 'loadPayloads'>) {
  const [session] = useState(() =>
    createWhiteboardSession(
      {
        getScene: () => Promise.resolve(scene),
        getPayloads: (_boardId, ids, signal) => loadPayloads(ids, signal),
      },
      scene.boardId,
    ),
  );
  useEffect(() => session.open(), [session]);
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);

  return { state, observeVisible: session.observeVisible };
}
