import {
  initialTimer,
  timerView,
  validPresence,
  validViewId,
  type AgentActivityOperation,
  type AgentWorkspace,
  type ParticipantKey,
  type PresenceInput,
  type RoomAccess,
  type RoomContentChange,
  type RoomEvent,
  type RoomTimerReceipt,
  type TimerCommand,
  type TimerCommandKey,
} from '../domain/index.js';
import type { RoomClock, RoomRepository } from '../ports/index.js';
import {
  createAgentActivity,
  type AgentActivityOptions,
  type AgentActivityPrincipal,
  type ReleaseAgentActivity,
} from './agent-activity.js';
import { RoomMemory, type RoomListener } from './room-memory.js';
import type { RoomEventCursor } from './room-event-journal.js';
import { executeTimerChange } from './timer-commands.js';

export type {
  AgentActivityEndReason,
  AgentActivityOperation,
  AgentActivityPhase,
  AgentActivityResult,
  AgentActivityScope,
  AgentWorkspace,
  GesturePreview,
  Participant,
  ParticipantKey,
  RoomAccess,
  RoomContentChange,
  RoomEvent,
  RoomEventPayload,
  RoomTimer,
  RoomTimerReceipt,
  TimerAction,
  TimerRejection,
} from '../domain/index.js';
export type { AgentActivityOptions } from './agent-activity.js';
export { createAgentActivity } from './agent-activity.js';
export type { RoomEventCursor } from './room-event-journal.js';

const maxRooms = 128;
const maxChangedIds = 512;
const maxChangedMetadataBytes = 48 * 1024;

interface RoomSubscription {
  readonly currentAccess: () => RoomAccess;
  readonly release: () => void;
}

interface RoomEventSubscription extends RoomSubscription {
  readonly events: readonly RoomEvent[];
}

interface RoomTimerReply {
  readonly receipt?: RoomTimerReceipt;
  readonly serverTimeUnixMs: number;
}

export type RoomsApplication = ReturnType<typeof createRoomsApplication>;

export class RoomAccessError extends Error {}

export class RoomRoleChangedError extends RoomAccessError {}

export class RoomInputError extends Error {}

export class RoomCapacityError extends Error {}

function requireAccess(access: RoomAccess | undefined): RoomAccess {
  if (!access) {
    throw new RoomAccessError('Room access is unavailable');
  }

  return access;
}

function sameItems<T>(previous: readonly T[], incoming: readonly T[]) {
  return (
    previous.length === incoming.length &&
    previous.every((entry, index) => entry === incoming[index])
  );
}

function limitedChange(change: RoomContentChange): RoomContentChange {
  const {
    boardId,
    boardRevision,
    changedObjectIds = [],
    removedObjectIds = [],
    changedObjects = [],
  } = change;
  const changedBytes = changedObjects.reduce((sum, value) => sum + value.byteLength, 0);
  const tooManyIds = changedObjectIds.length + removedObjectIds.length > maxChangedIds;
  const incomplete = changedObjectIds.length !== changedObjects.length;
  const tooLarge = changedBytes > maxChangedMetadataBytes || tooManyIds;
  const refreshScene = change.refreshScene || tooLarge || incomplete;

  return refreshScene
    ? { boardId, boardRevision, refreshScene: true }
    : { boardId, boardRevision, changedObjectIds, removedObjectIds, changedObjects };
}

export function createRoomsApplication(
  repository: RoomRepository,
  clock: RoomClock,
  instanceId: string,
  activityOptions?: Omit<AgentActivityOptions, 'now'>,
) {
  const rooms = new Map<string, RoomMemory>();
  const agentActivity =
    activityOptions && createAgentActivity({ ...activityOptions, now: () => clock.nowMillis() });
  let instances = 0;

  function roomFor(boardId: string, revision: bigint, now: number): RoomMemory {
    const existing = rooms.get(boardId);
    if (existing) {
      return existing;
    }

    if (rooms.size >= maxRooms) {
      for (const [id, room] of rooms) {
        room.sweep(now);
        if (!room.active) {
          rooms.delete(id);
        }
      }
    }

    if (rooms.size >= maxRooms) {
      throw new RoomCapacityError('Too many active board rooms');
    }

    const room = new RoomMemory(boardId, instanceId + ':' + ++instances, revision);
    rooms.set(boardId, room);

    return room;
  }

  function access(boardId: string, actorId: string): RoomAccess | undefined {
    return repository.read((reader) => reader.access(boardId, actorId));
  }

  function syncAgentWorkspaces(boardId: string, room: RoomMemory, now: number) {
    if (!agentActivity) {
      return;
    }

    const workspaces = agentActivity.visibleSnapshot(boardId);
    const onlineAgentIds = agentActivity.onlineAgentIds(boardId);
    const readingAgentIds = agentActivity.readingAgentIds(boardId);
    const samePresence =
      sameItems(room.onlineAgentIds, onlineAgentIds) &&
      sameItems(room.readingAgentIds, readingAgentIds);

    if (!samePresence || !sameItems(room.agentWorkspaces, workspaces)) {
      room.agentWorkspaces = workspaces;
      room.onlineAgentIds = onlineAgentIds;
      room.readingAgentIds = readingAgentIds;
      room.publish({ kind: 'agentWorkspaces', workspaces, onlineAgentIds, readingAgentIds }, now);
    }
  }

  function withAgentActivity<T>(
    { boardId, ownerId }: AgentActivityPrincipal,
    change: (activity: ReturnType<typeof createAgentActivity>) => T,
  ): T {
    if (!agentActivity || access(boardId, ownerId)?.role !== 'owner') {
      throw new RoomAccessError('Agent workspaces require current board ownership.');
    }

    const result = change(agentActivity);
    publishAgentWorkspaces(boardId);

    return result;
  }

  function publishAgentWorkspaces(boardId: string) {
    const room = rooms.get(boardId);
    if (room) {
      syncAgentWorkspaces(boardId, room, clock.nowMillis());
    }
  }

  function readSnapshot(boardId: string, actorId: string, now: number) {
    const stored = repository.read((reader) => ({
      access: requireAccess(reader.access(boardId, actorId)),
      timer: reader.timer(boardId) ?? initialTimer,
    }));
    const room = roomFor(boardId, stored.access.boardRevision, now);
    room.sweep(now);
    syncAgentWorkspaces(boardId, room, now);

    const owner = stored.access.role === 'owner';
    const event = room.event(
      {
        kind: 'snapshot',
        snapshot: {
          actorId,
          canEdit: stored.access.canEdit,
          boardRevision: stored.access.boardRevision,
          boardTitle: stored.access.boardTitle,
          participants: room.currentParticipants(now),
          timer: timerView(stored.timer, now),
          agentWorkspaces: room.agentWorkspaces,
          onlineAgentIds: agentActivity ? room.onlineAgentIds : undefined,
          readingAgentIds: agentActivity ? room.readingAgentIds : undefined,
          canReleaseAgentActivity: agentActivity !== undefined && owner,
          feedbackVersion: room.feedbackVersion,
          suggestionsVersion: owner ? room.suggestionsVersion : undefined,
        },
      },
      now,
      owner,
    );

    return { room, event, access: stored.access };
  }

  function publishContentChange(change: RoomContentChange): void {
    const room = rooms.get(change.boardId);
    if (!room || change.boardRevision <= room.baselineRevision) {
      return;
    }

    room.baselineRevision = change.boardRevision;
    room.publish({ kind: 'contentChanged', change: limitedChange(change) }, clock.nowMillis());
  }

  function listen(
    room: RoomMemory,
    boardId: string,
    key: ParticipantKey,
    listener: RoomListener,
    baseline: RoomAccess,
    connection?: 'stream',
  ): RoomSubscription {
    const presence = connection && { key, now: () => clock.nowMillis() };
    const release = room.listen(listener, baseline.role === 'owner', presence);
    if (!release) {
      throw new RoomCapacityError('Too many room connections');
    }

    return {
      release,
      currentAccess() {
        const live = requireAccess(access(boardId, key.actorId));
        if (live.role !== baseline.role || live.canEdit !== baseline.canEdit) {
          throw new RoomRoleChangedError('Room permissions have changed');
        }

        return live;
      },
    };
  }

  return {
    snapshot: (boardId: string, actorId: string) =>
      readSnapshot(boardId, actorId, clock.nowMillis()).event,
    onlineActorIds(boardId: string): ReadonlySet<string> {
      const now = clock.nowMillis();
      const participants = rooms.get(boardId)?.snapshot() ?? [];
      const live = participants.filter(({ expiresAtUnixMs }) => expiresAtUnixMs > now);

      return new Set(live.map(({ key }) => key.actorId));
    },
    publishPresence(boardId: string, actorId: string, input: PresenceInput) {
      const authorized = requireAccess(access(boardId, actorId));
      const editingActivity = input.gesture || input.editingObjectIds?.length;
      if (editingActivity && !authorized.canEdit) {
        throw new RoomAccessError('Editing presence requires editing access');
      }
      if (!validPresence(input)) {
        throw new RoomInputError('Invalid room presence');
      }

      const now = clock.nowMillis();
      const room = roomFor(boardId, authorized.boardRevision, now);

      return room.update(actorId, input, authorized, now);
    },
    leavePresence(boardId: string, key: ParticipantKey, sequence: bigint) {
      const authorized = requireAccess(access(boardId, key.actorId));
      if (!validViewId(key.viewId) || sequence <= 0n) {
        throw new RoomInputError('Invalid room presence identity');
      }

      const now = clock.nowMillis();

      return roomFor(boardId, authorized.boardRevision, now).leave(key, sequence, now);
    },
    subscribe(
      boardId: string,
      key: ParticipantKey,
      listener: RoomListener,
    ): RoomSubscription & { readonly initial: RoomEvent } {
      if (!validViewId(key.viewId)) {
        throw new RoomInputError('Invalid room presence identity');
      }

      const { room, event, access } = readSnapshot(boardId, key.actorId, clock.nowMillis());
      return { initial: event, ...listen(room, boardId, key, listener, access) };
    },
    subscribeAfter(
      boardId: string,
      key: ParticipantKey,
      cursor: RoomEventCursor | undefined,
      listener: RoomListener,
      connection?: 'stream',
    ): RoomEventSubscription {
      if (!validViewId(key.viewId)) {
        throw new RoomInputError('Invalid room presence identity');
      }

      const now = clock.nowMillis();
      const currentAccess = requireAccess(access(boardId, key.actorId));
      const room = roomFor(boardId, currentAccess.boardRevision, now);
      room.sweep(now);
      syncAgentWorkspaces(boardId, room, now);
      publishContentChange({
        boardId,
        boardRevision: currentAccess.boardRevision,
        refreshScene: true,
      });

      const replay = cursor && room.replay(cursor, currentAccess.role === 'owner');
      const events = replay ?? [readSnapshot(boardId, key.actorId, now).event];

      return {
        events,
        ...listen(room, boardId, key, listener, currentAccess, connection),
      };
    },
    tick(boardId: string, boardRevision: bigint) {
      rooms.get(boardId)?.sweep(clock.nowMillis());
      publishAgentWorkspaces(boardId);
      publishContentChange({ boardId, boardRevision, refreshScene: true });
    },
    notifyAccessChanged(boardId: string) {
      rooms.get(boardId)?.recheck();
    },
    publishBoardTitle(boardId: string, actorId: string) {
      const room = rooms.get(boardId);
      if (!room) {
        return;
      }

      const boardTitle = access(boardId, actorId)?.boardTitle;
      if (boardTitle !== undefined) {
        room.publish(
          {
            kind: 'contentChanged',
            change: { boardId, boardRevision: room.baselineRevision, boardTitle },
          },
          clock.nowMillis(),
        );
      }
    },
    revokeView(boardId: string, key: ParticipantKey) {
      rooms.get(boardId)?.revoke(key, clock.nowMillis());
    },
    changeTimer(actorId: string, command: TimerCommand): RoomTimerReply {
      const now = clock.nowMillis();
      const { changed, receipt } = executeTimerChange(repository, actorId, command, now);
      if (changed && receipt.outcome.kind === 'applied') {
        rooms.get(command.boardId)?.publish({ kind: 'timer', timer: receipt.outcome.timer }, now);
      }

      return { receipt, serverTimeUnixMs: now };
    },
    timerReceipt(actorId: string, key: TimerCommandKey): RoomTimerReply {
      const receipt = repository.read((reader) => {
        const current = requireAccess(reader.access(key.boardId, actorId));

        return current.canEdit ? reader.receipt(actorId, key)?.receipt : undefined;
      });

      return { receipt, serverTimeUnixMs: clock.nowMillis() };
    },
    changeAgentActivity(principal: AgentActivityPrincipal, operation: AgentActivityOperation) {
      return withAgentActivity(principal, (activity) => activity.change(principal, operation));
    },
    agentWriteWorkspaces(boardId: string, ownerId: string): readonly AgentWorkspace[] {
      return agentActivity?.snapshot(boardId, ownerId) ?? [];
    },
    releaseAgentActivity(request: ReleaseAgentActivity) {
      return withAgentActivity(request, (activity) => activity.release(request));
    },
    disconnectAgent(ownerId: string, agentId: string) {
      for (const boardId of agentActivity?.withdraw({ ownerId, agentId }) ?? []) {
        publishAgentWorkspaces(boardId);
      }
    },
    setAgentReadPresence(principal: AgentActivityPrincipal, activityId: string, reading: boolean) {
      withAgentActivity(principal, (activity) =>
        activity.setReadPresence(principal, activityId, reading),
      );
    },
    publishContentChange,
    publishDiscussionChange(boardId: string, kind: 'feedbackChanged' | 'suggestionsChanged') {
      const room = rooms.get(boardId);
      if (room) {
        const version =
          kind === 'feedbackChanged' ? ++room.feedbackVersion : ++room.suggestionsVersion;
        room.publish({ kind, version }, clock.nowMillis());
      }
    },
    close() {
      for (const room of rooms.values()) {
        room.close();
      }

      rooms.clear();
    },
  };
}
