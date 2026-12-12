import {
  boardWritePayloadLimit,
  connectorAttachmentIds,
  type Actor,
  type BoardEditDecision,
  type BoardEditRejection,
  type BoardHeader,
  type BoardObject,
  type GeometryOperation,
  type PayloadRecord,
} from '../domain/index.js';
import type { BoardEditWriter } from '../ports/index.js';
import { clipboardPayloads } from './clipboard-payloads.js';
import { copyObjects, destinationGroups, destinationIds } from './copy-objects.js';
import { byObjectId, objectIds } from './object-index.js';

type Paste = Extract<GeometryOperation, { kind: 'paste' }>;

interface PasteSource {
  readonly objects: readonly BoardObject[];
  readonly geometry: ReadonlyMap<string, BoardObject>;
  readonly payloads: readonly PayloadRecord[];
  readonly payloadBytes: bigint;
}

const clipboardObjectLimit = 200;
const expectedNamespace = /^geometry:([a-f0-9]{64})$/u;

function rejected(reason: BoardEditRejection): BoardEditDecision {
  return { kind: 'rejected', reason };
}

function currentSourceReader(
  writer: BoardEditWriter,
  { sourceBoardId, sourceRevision }: Paste,
  current: boolean,
) {
  const version = current ? undefined : sourceRevision;

  return {
    objects: (ids: readonly string[]) =>
      current
        ? writer.getObjects(sourceBoardId, ids)
        : writer.listVersionObjects(sourceBoardId, sourceRevision, ids),
    payloads: (ids: readonly string[]) =>
      current
        ? writer.getPayloads(sourceBoardId, ids)
        : writer.getVersionPayloads(sourceBoardId, sourceRevision, ids),
    bytes: (ids: readonly string[]) => writer.payloadByteSize?.(sourceBoardId, ids, version) ?? 0n,
  };
}

function clipboardAttachments(objects: readonly BoardObject[]): readonly string[] {
  const linked = new Set(
    objects.flatMap(({ detail }) =>
      detail?.kind === 'connector' ? connectorAttachmentIds(detail) : [],
    ),
  );

  for (const { objectId } of objects) {
    linked.delete(objectId);
  }

  return [...linked];
}

function readSource(
  writer: BoardEditWriter,
  actor: Actor,
  operation: Paste,
): PasteSource | BoardEditRejection {
  const { sourceBoardId, sourceRevision, targets } = operation;
  if (!writer.getAccess(sourceBoardId, actor.id)) {
    return 'forbidden';
  }

  const board = writer.getBoard(sourceBoardId);
  const current = board?.revision === sourceRevision;
  if (!current && !writer.getVersion(sourceBoardId, sourceRevision)) {
    return 'versionUnavailable';
  }

  const reader = currentSourceReader(writer, operation, current);
  const ids = targets.map(({ sourceObjectId }) => sourceObjectId);
  const objects = reader.objects(ids);
  if (objects.length !== ids.length) {
    return 'objectNotFound';
  }

  const required = objects.filter(({ payloadVersion }) => payloadVersion !== undefined);
  const bodyIds = objectIds(required);
  const payloadBytes = reader.bytes(bodyIds);
  if (payloadBytes > boardWritePayloadLimit) {
    return 'tooLarge';
  }

  const payloads = reader.payloads(bodyIds);
  const bodies = byObjectId(payloads);

  if (
    required.some(
      ({ objectId, payloadVersion }) => bodies.get(objectId)?.payloadVersion !== payloadVersion,
    )
  ) {
    return 'versionUnavailable';
  }

  const attached = reader.objects(clipboardAttachments(objects));
  const geometry = byObjectId([...objects, ...attached]);

  return { objects, geometry, payloads, payloadBytes };
}

export function pasteBoardObjects(
  writer: BoardEditWriter,
  board: BoardHeader,
  actor: Actor,
  operation: Paste,
  signature: string,
): BoardEditDecision {
  const { boardId } = board;
  const { targets, delta, sourceBoardId } = operation;
  if (!targets.length || ![delta.dx, delta.dy].every(Number.isFinite)) {
    return rejected('invalidEdit');
  }
  if (targets.length > clipboardObjectLimit) {
    return rejected('tooLarge');
  }

  const ids = destinationIds(
    writer,
    boardId,
    targets.map(({ sourceObjectId, objectId }) => [sourceObjectId, objectId]),
  );
  const assetNamespace = expectedNamespace.exec(signature)?.[1];
  if (!ids || !assetNamespace) {
    return rejected('invalidEdit');
  }

  const source = readSource(writer, actor, operation);
  if (typeof source === 'string') {
    return rejected(source);
  }

  const groups = destinationGroups(writer, boardId, source.objects, ids);
  if (!groups) {
    return rejected('invalidEdit');
  }

  const sameBoard = sourceBoardId === boardId;
  const liveAttachments = sameBoard
    ? writer.getObjects(boardId, clipboardAttachments(source.objects))
    : [];
  const attachableObjects = new Set(objectIds(liveAttachments));
  const objects = copyObjects(source.objects, {
    kind: 'paste',
    ids,
    groups,
    geometry: source.geometry,
    delta,
    attachableObjects,
  });

  if ('kind' in objects) {
    return objects;
  }

  const data = clipboardPayloads(source.payloads, {
    sourceBoardId,
    destinationBoardId: boardId,
    assetNamespace,
    ids,
    writer,
    availableBytes: Number(boardWritePayloadLimit - source.payloadBytes),
  });

  if (typeof data === 'string') {
    return rejected(data);
  }

  return { kind: 'changes', objects, ...data };
}
