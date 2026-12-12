import {
  canAdvanceVersion,
  type Actor,
  type BoardEditDecision,
  type BoardEditIdentity,
  type BoardEditReceipt,
  type BoardEditRejection,
  type BoardHeader,
  type BoardVersionKind,
} from '../domain/index.js';
import type { BoardEditRepository, BoardEditWriter } from '../ports/index.js';
import { publishBoardContentChange, type BoardChangePublication } from './board-content-changes.js';

interface BoardEditRequest {
  readonly signature: string;
  readonly kind: BoardVersionKind;
  readonly savedAtMillis: number;
  readonly sourceRevision?: bigint;
  readonly ownerActorId?: string;
  readonly requireOwner?: boolean;
}

export interface BoardCommand<Operation> extends BoardEditIdentity {
  readonly operation: Operation;
  readonly signature: string;
}

export type PlanBoardEdit = (writer: BoardEditWriter, board: BoardHeader) => BoardEditDecision;

function rejected(identity: BoardEditIdentity, reason: BoardEditRejection): BoardEditReceipt {
  return { ...identity, outcome: { kind: 'rejected', reason } };
}

export function runBoardEdit(
  repository: BoardEditRepository,
  actor: Actor,
  identity: BoardEditIdentity,
  request: BoardEditRequest,
  plan: PlanBoardEdit,
  boardChanges?: BoardChangePublication,
): BoardEditReceipt {
  const receipt = repository.write((writer) =>
    runBoardEditInTransaction(writer, actor, identity, request, plan),
  );

  return publishBoardContentChange(receipt, boardChanges);
}

export function runBoardEditInTransaction(
  writer: BoardEditWriter,
  actor: Actor,
  identity: BoardEditIdentity,
  request: BoardEditRequest,
  plan: PlanBoardEdit,
): BoardEditReceipt {
  const { boardId, commandId } = identity;
  const { ownerActorId } = request;
  const access = writer.getAccess(boardId, ownerActorId ?? actor.id);
  const requiresOwner = request.requireOwner || ownerActorId !== undefined;
  const canEdit = access?.canEdit && (!requiresOwner || access.isOwner);
  const board = canEdit ? writer.getBoard(boardId) : undefined;
  if (!board) {
    return rejected(identity, 'forbidden');
  }

  const stored = writer.getEditReceipt(boardId, actor.id, commandId);
  if (stored) {
    return stored.signature === request.signature
      ? stored.receipt
      : rejected(identity, 'commandIdReuse');
  }

  const decision = plan(writer, board);
  if (decision.kind !== 'changes') {
    return { ...identity, outcome: decision };
  }
  if (!canAdvanceVersion(board.revision)) {
    return rejected(identity, 'invalidEdit');
  }

  const { signature, kind, savedAtMillis, sourceRevision } = request;
  const applied = writer.applyBoardChanges(board, decision, {
    kind,
    savedAtMillis,
    sourceRevision,
    actorId: actor.id,
    actorKind: ownerActorId === undefined ? undefined : 'agent',
  });
  const advancedRevision = applied.boardRevision > board.revision;
  const outcome = advancedRevision ? applied : { ...applied, order: undefined };
  const receipt = { ...identity, outcome };
  writer.saveEditReceipt(actor.id, { signature, receipt, advancedRevision });

  return receipt;
}

export function readBoardEditReceipt(
  repository: BoardEditRepository,
  actor: Actor,
  identity: BoardEditIdentity,
): BoardEditReceipt | undefined {
  const { boardId, commandId } = identity;

  return repository.read((reader) =>
    reader.getAccess(boardId, actor.id)?.canEdit
      ? reader.getEditReceipt(boardId, actor.id, commandId)?.receipt
      : rejected(identity, 'forbidden'),
  );
}

export function checkBoardEditBeforePreparation(
  repository: BoardEditRepository,
  actor: Actor,
  identity: BoardEditIdentity,
  signature: string,
  ownerActorId?: string,
): BoardEditReceipt | undefined {
  const { boardId, commandId } = identity;

  return repository.read((reader) => {
    const access = reader.getAccess(boardId, ownerActorId ?? actor.id);
    if (!access?.canEdit || (ownerActorId !== undefined && !access.isOwner)) {
      return rejected(identity, 'forbidden');
    }

    const stored = reader.getEditReceipt(boardId, actor.id, commandId);
    if (stored) {
      return stored.signature === signature ? stored.receipt : rejected(identity, 'commandIdReuse');
    }

    return undefined;
  });
}
