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
import type { BoardEditReader, BoardEditRepository, BoardEditWriter } from '../ports/index.js';
import { publishBoardContentChange, type BoardChangePublication } from './board-content-changes.js';

interface BoardEditRequest extends BoardEditIdentity {
  readonly signature: string;
  readonly kind: BoardVersionKind;
  readonly savedAtMillis: number;
  readonly sourceRevision?: bigint;
  readonly ownerActorId?: string;
}

export interface BoardCommand<Operation> extends BoardEditIdentity {
  readonly operation: Operation;
  readonly signature: string;
}

type PlanBoardEdit = (writer: BoardEditWriter, board: BoardHeader) => BoardEditDecision;

function rejected(identity: BoardEditIdentity, reason: BoardEditRejection): BoardEditReceipt {
  return { ...identity, outcome: { kind: 'rejected', reason } };
}

export function runBoardEdit(
  repository: BoardEditRepository,
  actor: Actor,
  request: BoardEditRequest,
  plan: PlanBoardEdit,
  boardChanges?: BoardChangePublication,
): BoardEditReceipt {
  const receipt = repository.write((writer) =>
    runBoardEditInTransaction(writer, actor, request, plan),
  );

  return publishBoardContentChange(receipt, boardChanges);
}

export function runBoardEditInTransaction(
  writer: BoardEditWriter,
  actor: Actor,
  request: BoardEditRequest,
  plan: PlanBoardEdit,
): BoardEditReceipt {
  const { boardId, commandId, ownerActorId, signature } = request;
  const identity = { boardId, commandId };
  const board = canEdit(writer, actor, boardId, ownerActorId) && writer.getBoard(boardId);
  if (!board) {
    return rejected(identity, 'forbidden');
  }

  const prior = priorEdit(writer, actor, identity, request);
  if (prior) {
    return prior;
  }

  const decision = plan(writer, board);
  if (decision.kind !== 'changes') {
    return { ...identity, outcome: decision };
  }
  if (!canAdvanceVersion(board.revision)) {
    return rejected(identity, 'invalidEdit');
  }

  const { kind, savedAtMillis, sourceRevision } = request;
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

function canEdit(reader: BoardEditReader, actor: Actor, boardId: string, ownerActorId?: string) {
  const access = reader.getAccess(boardId, ownerActorId ?? actor.id);
  return access?.canEdit && (ownerActorId === undefined || access.isOwner);
}

function priorEdit(
  reader: BoardEditReader,
  actor: Actor,
  identity: BoardEditIdentity,
  expected?: Pick<BoardEditRequest, 'signature'>,
) {
  const stored = reader.getEditReceipt(identity.boardId, actor.id, identity.commandId);
  if (stored && expected && stored.signature !== expected.signature) {
    return rejected(identity, 'commandIdReuse');
  }

  return stored?.receipt;
}

export function readBoardEditReceipt(
  repository: BoardEditRepository,
  actor: Actor,
  identity: BoardEditIdentity,
  expected?: Pick<BoardEditRequest, 'signature' | 'ownerActorId'>,
): BoardEditReceipt | undefined {
  return repository.read((reader) =>
    canEdit(reader, actor, identity.boardId, expected?.ownerActorId)
      ? priorEdit(reader, actor, identity, expected)
      : rejected(identity, 'forbidden'),
  );
}
