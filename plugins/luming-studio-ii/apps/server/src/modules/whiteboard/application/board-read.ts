import {
  isSupportedPayload,
  type Actor,
  type BoardAccess,
  type BoardHeader,
  type PayloadRecord,
  type PayloadResult,
} from '../domain/index.js';
import { byObjectId } from './object-index.js';
import type { WhiteboardReader } from '../ports/index.js';

export class WhiteboardAccessError extends Error {
  constructor() {
    super('Whiteboard access denied');
    this.name = 'WhiteboardAccessError';
  }
}

export function currentBoard(reader: WhiteboardReader, boardId: string): BoardHeader {
  const board = reader.getBoard(boardId);
  if (!board) {
    throw new WhiteboardAccessError();
  }

  return board;
}

export function requireAccess(
  reader: WhiteboardReader,
  actor: Actor,
  boardId: string,
  allowTrashedOwner = false,
): BoardAccess {
  const access = reader.getAccess(boardId, actor.id);
  if (access) {
    return access;
  }
  if (allowTrashedOwner && reader.isTrashedOwner?.(boardId, actor.id)) {
    return { canEdit: false, trashed: true };
  }

  throw new WhiteboardAccessError();
}

function payloadResult(objectId: string, payload: PayloadRecord | undefined): PayloadResult {
  if (!payload) {
    return { kind: 'unavailable', objectId, reason: 'notFound' };
  }
  if (!isSupportedPayload(payload.bodyKind)) {
    return { kind: 'unavailable', objectId, reason: 'unsupportedKind' };
  }

  return { kind: 'payload', payload };
}

export function payloadResults(
  ids: readonly string[],
  rows: readonly PayloadRecord[],
): readonly PayloadResult[] {
  const byId = byObjectId(rows);

  return ids.map((id) => payloadResult(id, byId.get(id)));
}
