import {
  BoardRoomTimerPhase,
  BoardTimerRejection,
  type BoardRoomEvent as WireRoomEvent,
  type BoardRoomParticipant as WireParticipant,
  type BoardRoomParticipantKey as WireParticipantKey,
  type BoardRoomTimer as WireRoomTimer,
  type BoardRoomViewport as WireViewport,
  type BoardTimerReceipt as WireTimerReceipt,
  type ChangeBoardTimerResponse,
  type GetBoardTimerReceiptResponse,
} from '@codexworkbench/luming-studio-ii-contracts/rooms/service';
import { readObjects } from '../../whiteboard/scene-reader/index.js';
import { readAgentWorkspaces, readOnlineAgentIds } from '../agent-workspaces.js';
import type {
  BoardRoomEvent,
  BoardRoomParticipant,
  BoardRoomParticipantKey,
  BoardRoomPoint,
  BoardRoomTimer,
  BoardRoomTimerReceipt,
  BoardRoomViewport,
} from '../contracts.js';
import { readRoomGesture } from '../room-gesture.js';

const timerPhases = new Map<BoardRoomTimerPhase, BoardRoomTimer['phase']>([
  [BoardRoomTimerPhase.IDLE, 'idle'],
  [BoardRoomTimerPhase.RUNNING, 'running'],
  [BoardRoomTimerPhase.PAUSED, 'paused'],
  [BoardRoomTimerPhase.ENDED, 'ended'],
]);

type Rejected = Extract<BoardRoomTimerReceipt, { readonly kind: 'rejected' }>;

const rejectionReasons = new Map<BoardTimerRejection, Rejected['reason']>([
  [BoardTimerRejection.FORBIDDEN, 'forbidden'],
  [BoardTimerRejection.INVALID_ACTION, 'invalidAction'],
  [BoardTimerRejection.COMMAND_ID_REUSE, 'commandIdReuse'],
]);

function required<Value>(value: Value | undefined, field: string): Value {
  if (value === undefined) {
    throw new Error('房间响应缺少' + field + '。');
  }

  return value;
}

function identity(value: string, field: string): string {
  if (!value.trim()) {
    throw new Error('房间响应缺少' + field + '。');
  }

  return value;
}

function readServerTime(value: bigint | undefined): number {
  const time = Number(required(value, '服务端时间'));
  if (!Number.isSafeInteger(time)) {
    throw new Error('房间响应的服务端时间超出范围。');
  }

  return time;
}

function optionalTime(value: bigint | undefined) {
  return value === undefined ? undefined : readServerTime(value);
}

function readPoint(point: BoardRoomPoint | undefined): BoardRoomPoint | undefined {
  if (!point) {
    return undefined;
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new Error('房间响应包含无效坐标。');
  }

  return { x: point.x, y: point.y };
}

function readViewport(viewport: WireViewport | undefined): BoardRoomViewport | undefined {
  if (!viewport) {
    return undefined;
  }

  const { centerX, centerY, zoom, width, height } = viewport;
  const finite = [centerX, centerY, zoom, width, height].every(Number.isFinite);
  if (!finite || Math.min(width, height, zoom) <= 0) {
    throw new Error('房间响应包含无效视口。');
  }

  return { centerX, centerY, zoom, width, height };
}

function readKey(key: WireParticipantKey | undefined): BoardRoomParticipantKey {
  const participant = required(key, '参与者标识');

  return {
    actorId: identity(participant.actorId, '参与者身份'),
    viewId: identity(participant.viewId, '参与者视图'),
  };
}

function readParticipant(participant: WireParticipant): BoardRoomParticipant {
  const { editingObjectIds } = participant;
  return {
    ...readKey(participant.key),
    displayName: participant.displayName,
    role: participant.role,
    sequence: required(participant.sequence, '参与者序号'),
    expiresAtMillis: readServerTime(participant.expiresAtUnixMs),
    activityAtMillis: optionalTime(participant.activityAtUnixMs),
    cursor: readPoint(participant.cursor),
    viewport: readViewport(participant.viewport),
    following: participant.following,
    gesture: readRoomGesture(participant.gesture),
    gestureExpiresAtMillis: optionalTime(participant.gestureExpiresAtUnixMs),
    ...(editingObjectIds.length ? { editingObjectIds } : {}),
  };
}

function readTimer(timer: WireRoomTimer | undefined): BoardRoomTimer {
  const value = required(timer, '共享计时');
  const phase = required(timerPhases.get(value.phase), '计时阶段');
  const deadlineUnixMs = optionalTime(value.deadlineUnixMs);

  if (phase === 'running' && deadlineUnixMs === undefined) {
    throw new Error('房间响应缺少计时截止时间。');
  }

  return {
    version: required(value.version, '计时版本'),
    phase,
    deadlineUnixMs,
    durationMs: value.durationMs,
    remainingMs: value.remainingMs,
  };
}

export function readRoomEvent(event: WireRoomEvent | undefined, boardId: string): BoardRoomEvent {
  const {
    boardId: sourceId,
    roomInstanceId,
    sequence,
    serverTimeUnixMs,
    payload,
  } = required(event, '房间事件');

  if (sourceId !== boardId) {
    throw new Error('房间事件属于另一块白板。');
  }

  const header = {
    boardId,
    instanceId: identity(roomInstanceId, '房间实例'),
    sequence: required(sequence, '事件序号'),
    serverTimeUnixMs: readServerTime(serverTimeUnixMs),
  };

  const { case: kind, value } = payload;
  switch (kind) {
    case 'snapshot':
      return {
        ...header,
        kind,
        actorId: identity(value.actorId, '当前身份'),
        canEdit: value.canEdit,
        revision: required(value.boardRevision, '白板版次'),
        boardTitle: value.boardTitle,
        participants: value.participants.map(readParticipant),
        timer: readTimer(value.timer),
        agentWorkspaces: readAgentWorkspaces(value.agentWorkspaces),
        onlineAgentIds: readOnlineAgentIds(value.onlineAgents?.agentIds),
        readingAgentIds: readOnlineAgentIds(value.onlineAgents?.readingAgentIds),
        canReleaseAgentActivity: value.canReleaseAgentActivity,
        feedbackVersion: value.feedbackVersion,
        suggestionsVersion: value.suggestionsVersion,
      };
    case 'participants':
      return {
        ...header,
        kind,
        upserts: value.upserts.map(readParticipant),
        removals: value.removals.map(readKey),
      };
    case 'timer':
      return { ...header, kind, timer: readTimer(value) };
    case 'agentWorkspaces':
      return {
        ...header,
        kind,
        workspaces: readAgentWorkspaces(value.workspaces),
        onlineAgentIds: readOnlineAgentIds(value.onlineAgents?.agentIds),
        readingAgentIds: readOnlineAgentIds(value.onlineAgents?.readingAgentIds),
      };
    case 'contentChanged':
      return {
        ...header,
        kind,
        change: {
          revision: required(value.boardRevision, '白板版次'),
          boardTitle: value.boardTitle,
          changedObjectIds: value.changedObjectIds,
          removedObjectIds: value.removedObjectIds,
          changedObjects: readObjects(value.changedObjects),
          refreshScene: value.refreshScene,
        },
      };
    case 'accessLost':
      return { ...header, kind };
    case 'feedbackChanged':
    case 'suggestionsChanged':
      return {
        ...header,
        kind,
        version: required(value.version, '讨论版本'),
      };
    case undefined:
      throw new Error('房间响应缺少事件内容。');
  }
}

export function readTimerReply(
  { receipt, serverTimeUnixMs }: ChangeBoardTimerResponse | GetBoardTimerReceiptResponse,
  boardId: string,
  commandId: string,
) {
  return {
    receipt: readTimerReceipt(receipt, boardId, commandId),
    serverTimeUnixMs: readServerTime(serverTimeUnixMs),
  };
}

function readTimerReceipt(
  receipt: WireTimerReceipt | undefined,
  boardId: string,
  commandId: string,
): BoardRoomTimerReceipt | undefined {
  if (!receipt) {
    return undefined;
  }
  if (receipt.boardId !== boardId || receipt.commandId !== commandId) {
    throw new Error('房间响应的计时回执与原命令不一致。');
  }

  const { case: kind, value } = receipt.outcome;
  switch (kind) {
    case 'applied':
    case 'conflict':
      return { commandId, kind, timer: readTimer(value.timer) };
    case 'rejected':
      return {
        commandId,
        kind,
        reason: required(rejectionReasons.get(value.reason), '计时失败原因'),
      };
    case undefined:
      throw new Error('房间响应缺少计时结果。');
  }
}
