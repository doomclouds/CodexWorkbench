import type {
  BoardRoomGestureChange,
  BoardRoomGestureGeometry,
  BoardRoomGesturePreview,
  BoardRoomSession,
} from '../../data/rooms/index.js';
import { useExpiringItems } from './room-snapshot.js';

function sameGeometry(current: BoardRoomGestureGeometry, next: BoardRoomGestureGeometry) {
  const samePoint = current.x === next.x && current.y === next.y;
  const sameSize = current.width === next.width && current.height === next.height;
  return samePoint && sameSize && current.rotation === next.rotation;
}

function sameChange(current: BoardRoomGestureChange, next: BoardRoomGestureChange | undefined) {
  if (!next || current.id !== next.id) {
    return false;
  }

  return (
    current.expectedVersion === next.expectedVersion &&
    sameGeometry(current.geometry, next.geometry)
  );
}

function sameFrame(current: BoardRoomGesturePreview, next: BoardRoomGesturePreview | undefined) {
  if (!next || current.kind !== next.kind || current.changes.length !== next.changes.length) {
    return false;
  }

  return current.changes.every((change, index) => sameChange(change, next.changes[index]));
}

function readCurrentPreviews(session: BoardRoomSession) {
  const state = session.getSnapshot();
  const previews: BoardRoomGesturePreview[] = [];
  let deadline = Infinity;
  if (state.status !== 'online') {
    return { items: previews, deadline };
  }

  const now = session.now();
  for (const peer of state.participants) {
    const ownView = peer.actorId === state.actorId && peer.viewId === state.viewId;
    const { gesture, gestureExpiresAtMillis: expiresAt } = peer;
    const active = expiresAt !== undefined && expiresAt > now;
    if (ownView || !gesture || !active) {
      continue;
    }

    previews.push(gesture);
    deadline = Math.min(deadline, expiresAt);
  }

  return { items: previews, deadline };
}

export function usePeerGestures(session: BoardRoomSession) {
  return useExpiringItems(session, readCurrentPreviews, sameFrame);
}
