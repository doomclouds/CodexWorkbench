import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type {
  BoardRoomParticipant,
  BoardRoomSession,
  BoardRoomState,
  BoardRoomViewport,
} from '../../data/rooms/index.js';
import { presenceMembers, roomCursors, sameParticipant } from './follow.js';

type MatchParticipant = (current: BoardRoomParticipant, next: BoardRoomParticipant) => boolean;
type MatchRoom = (current: BoardRoomState, next: BoardRoomState) => boolean;

function sameViewport(current: BoardRoomViewport | undefined, next: BoardRoomViewport | undefined) {
  if (current === next) {
    return true;
  }
  if (!current || !next) {
    return false;
  }

  const sameCenter = current.centerX === next.centerX && current.centerY === next.centerY;
  const sameDimensions = current.width === next.width && current.height === next.height;
  return sameCenter && sameDimensions && current.zoom === next.zoom;
}

function sameMember(current: BoardRoomParticipant, next: BoardRoomParticipant) {
  return sameParticipant(current, next) && current.displayName === next.displayName;
}

function sameChromeMember(current: BoardRoomParticipant, next: BoardRoomParticipant) {
  const sameProfile = sameEditorMember(current, next) && current.role === next.role;
  return (
    sameProfile &&
    current.following === next.following &&
    sameViewport(current.viewport, next.viewport)
  );
}

function sameCursorMember(current: BoardRoomParticipant, next: BoardRoomParticipant) {
  const samePoint = current.cursor?.x === next.cursor?.x && current.cursor?.y === next.cursor?.y;
  return samePoint && sameMember(current, next);
}

function sameEditorMember(current: BoardRoomParticipant, next: BoardRoomParticipant) {
  const previous = current.editingObjectIds ?? [];
  const incoming = next.editingObjectIds ?? [];

  return (
    sameMember(current, next) &&
    previous.length === incoming.length &&
    previous.every((id, index) => id === incoming[index])
  );
}

function sameMembers(current: BoardRoomState, next: BoardRoomState, match: MatchParticipant) {
  const previous = current.participants;
  const incoming = next.participants;
  if (previous === incoming) {
    return true;
  }

  return (
    previous.length === incoming.length &&
    previous.every((member, index) => {
      const candidate = incoming[index];
      return candidate !== undefined && (member === candidate || match(member, candidate));
    })
  );
}

function sameViewer(current: BoardRoomState, next: BoardRoomState) {
  return current.actorId === next.actorId && current.viewId === next.viewId;
}

function sameOnlineAgents(
  current: readonly string[] | undefined,
  next: readonly string[] | undefined,
) {
  return (
    current === next ||
    (current?.length === next?.length &&
      current?.every((id, index) => id === next?.[index]) === true)
  );
}

function sameChrome(current: BoardRoomState, next: BoardRoomState) {
  const sameAccess = current.status === next.status && current.canEdit === next.canEdit;
  return (
    sameAccess &&
    current.feedbackUpdateKey === next.feedbackUpdateKey &&
    current.suggestionsUpdateKey === next.suggestionsUpdateKey &&
    current.canReleaseAgentActivity === next.canReleaseAgentActivity &&
    sameOnlineAgents(current.onlineAgentIds, next.onlineAgentIds) &&
    sameOnlineAgents(current.readingAgentIds, next.readingAgentIds) &&
    sameViewer(current, next) &&
    sameMembers(current, next, sameChromeMember)
  );
}

function sameCursors(current: BoardRoomState, next: BoardRoomState) {
  return sameViewer(current, next) && sameMembers(current, next, sameCursorMember);
}

function sameEditors(current: BoardRoomState, next: BoardRoomState) {
  return (
    current.status === next.status &&
    sameViewer(current, next) &&
    sameMembers(current, next, sameEditorMember)
  );
}

type SelectMembers = typeof presenceMembers;

function roomReader(session: BoardRoomSession, matches: MatchRoom, select?: SelectMembers) {
  let source: BoardRoomState | undefined;
  let current: BoardRoomState | undefined;
  return () => {
    const state = session.getSnapshot();
    if (current && state === source) {
      return current;
    }

    const next = select
      ? { ...state, participants: select(state.participants, state.actorId) }
      : state;
    source = state;
    if (!current || !matches(current, next)) {
      current = next;
    }

    return current;
  };
}

function useRoomSnapshot(session: BoardRoomSession, matches: MatchRoom, select?: SelectMembers) {
  const subscribe = useCallback((listener: () => void) => session.subscribe(listener), [session]);
  const read = useMemo(() => roomReader(session, matches, select), [session, matches, select]);
  return useSyncExternalStore(subscribe, read, read);
}

export function useRoomChromeSnapshot(
  session: BoardRoomSession,
): Omit<BoardRoomState, 'agentWorkspaces'> {
  return useRoomSnapshot(session, sameChrome, presenceMembers);
}

export function useRoomCursorSnapshot(session: BoardRoomSession) {
  return useRoomSnapshot(session, sameCursors, roomCursors).participants;
}

export function useRoomEditingSnapshot(session: BoardRoomSession) {
  return useRoomSnapshot(session, sameEditors);
}

type ReadExpiring<T> = (session: BoardRoomSession) => { items: T[]; deadline: number };

function expiringStore<T>(
  session: BoardRoomSession,
  read: ReadExpiring<T>,
  same: (current: T, next: T | undefined) => boolean,
) {
  let current = read(session).items;
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      let cancel: (() => void) | undefined;
      function refresh() {
        cancel?.();
        const { items, deadline } = read(session);
        if (current.length !== items.length || current.some((item, i) => !same(item, items[i]))) {
          current = items;
          listener();
        }

        if (Number.isFinite(deadline)) {
          cancel = session.schedule(Math.max(1, deadline - session.now()), refresh);
        }
      }

      const unsubscribe = session.subscribe(refresh);
      refresh();
      return () => {
        unsubscribe();
        cancel?.();
      };
    },
  };
}

export function useExpiringItems<T>(
  session: BoardRoomSession,
  read: ReadExpiring<T>,
  same: (current: T, next: T | undefined) => boolean,
) {
  const store = useMemo(() => expiringStore(session, read, same), [session, read, same]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
