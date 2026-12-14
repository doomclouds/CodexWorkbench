import { normalizeSectionTitle } from '@codexworkbench/luming-studio-ii-whiteboard-shared/section-title';
import {
  adjacentShapeConnector,
  advanceGeometry,
  boardWritePayloadLimit,
  canAdvanceVersion,
  connectorAttachmentIds,
  initialGeometryPayload,
  normalizeBoardCustomColor,
  supportsGeometryCreation,
  validateCreatedObject,
  validNewObjectId,
  type BoardChanges,
  type BoardEditConflict,
  type BoardEditDecision,
  type BoardEditRejected,
  type BoardEditRejection,
  type BoardHeader,
  type BoardObject,
  type GeometryLayerDirection,
  type GeometryOperation,
  type MoveTarget,
  type PayloadRecord,
} from '../domain/index.js';
import type { BoardEditPlanningReader } from '../ports/index.js';
import { applyBoardStyle } from './edit-geometry-style.js';
import {
  arrangeGeometry,
  createSelectionSection,
  updateGroupOrLock,
  type GeometryToolsScope,
} from './edit-geometry-tools.js';
import { copyObjects, destinationGroups, destinationIds } from './copy-objects.js';
import { geometryLocked } from './geometry-lock.js';
import { byObjectId, byRelationId, objectIds } from './object-index.js';

type Create = Extract<GeometryOperation, { kind: 'create' }>;
type Transform = Extract<GeometryOperation, { kind: 'transform' }>;
type Reorder = Extract<GeometryOperation, { kind: 'reorder' }>;
type Duplicate = Extract<GeometryOperation, { kind: 'duplicate' }>;
type TargetedEdit = Exclude<GeometryOperation, { kind: 'create' | 'removeCustomColor' | 'paste' }>;

interface GeometryScope extends GeometryToolsScope {
  readonly objects: (objectIds: readonly string[]) => readonly BoardObject[];
}

interface GeometryTargets {
  readonly kind: 'targets';
  readonly objects: readonly BoardObject[];
}

type TargetResult = GeometryTargets | BoardEditConflict | BoardEditRejected;

const targetLimit = 512;
const derivedLimit = 2048;

function reject(reason: BoardEditRejection): BoardEditRejected {
  return { kind: 'rejected', reason };
}

function createGeometryScope(writer: BoardEditPlanningReader, board: BoardHeader): GeometryScope {
  const cache = new Map<string, BoardObject | undefined>();

  function objects(objectIds: readonly string[]): readonly BoardObject[] {
    const found = writer.getObjects(board.boardId, objectIds);
    for (const item of found) {
      cache.set(item.objectId, item);
    }

    return found;
  }

  function object(objectId: string): BoardObject | undefined {
    if (!cache.has(objectId)) {
      cache.set(objectId, objects([objectId])[0]);
    }

    return cache.get(objectId);
  }

  return {
    board,
    writer,
    object,
    objects,
    locked: (candidate) => geometryLocked(candidate, object),
  };
}

function conflict(scope: GeometryScope, objects: readonly BoardObject[]): BoardEditConflict {
  return { kind: 'conflict', boardRevision: scope.board.revision, objects };
}

function readTargets(scope: GeometryScope, targets: readonly MoveTarget[]): TargetResult {
  if (targets.length === 0 || targets.length > targetLimit) {
    return reject(targets.length > targetLimit ? 'tooLarge' : 'invalidEdit');
  }

  const versions = new Map(
    targets.map(({ objectId, expectedGeometryVersion }) => [objectId, expectedGeometryVersion]),
  );

  if (
    versions.size !== targets.length ||
    targets.some(
      ({ objectId, expectedGeometryVersion }) => !objectId.trim() || expectedGeometryVersion < 0n,
    )
  ) {
    return reject('invalidEdit');
  }

  const objects = scope.objects([...versions.keys()]);
  if (
    objects.length !== versions.size ||
    objects.some((object) => object.geometryVersion !== versions.get(object.objectId))
  ) {
    return conflict(scope, objects);
  }

  return { kind: 'targets', objects };
}

function checkAttachments(
  scope: GeometryScope,
  object: BoardObject,
  newIds?: ReadonlySet<string>,
): BoardEditRejected | undefined {
  const { detail, objectId } = object;
  if (detail?.kind !== 'connector') {
    return undefined;
  }

  const ids = connectorAttachmentIds(detail);
  if (ids.includes(objectId)) {
    return reject('invalidEdit');
  }

  const existing = ids.filter((id) => !newIds?.has(id));
  if (existing.some((id) => scope.object(id) === undefined)) {
    return reject('objectNotFound');
  }
}

function linkedCreation(
  scope: GeometryScope,
  target: BoardObject,
  targetPayload: PayloadRecord,
  attachment: NonNullable<Create['attachment']>,
): BoardEditDecision {
  const { connectorId } = attachment;
  if (
    connectorId === target.objectId ||
    !validNewObjectId(connectorId) ||
    scope.writer.hasUsedObjectId(scope.board.boardId, connectorId)
  ) {
    return reject('invalidEdit');
  }

  const sources = readTargets(scope, [attachment.source]);
  if (sources.kind !== 'targets') {
    return sources;
  }

  const [source] = sources.objects;
  if (!source) {
    return reject('objectNotFound');
  }
  if (scope.locked(source)) {
    return reject('geometryLocked');
  }

  const connector = adjacentShapeConnector(source, target, attachment);
  if (!connector || !validateCreatedObject(connector)) {
    return reject('invalidEdit');
  }

  const connectorPayload = initialGeometryPayload(connector, undefined);
  if (!connectorPayload) {
    return reject('invalidEdit');
  }

  const appearance = {
    ...target.appearance,
    fill: target.appearance?.fill ?? source.appearance?.fill,
    stroke: target.appearance?.stroke ?? source.appearance?.stroke,
  };

  return {
    kind: 'changes',
    objects: [
      { ...target, appearance, payloadVersion: targetPayload.payloadVersion },
      { ...connector, payloadVersion: connectorPayload.payloadVersion },
    ],
    payloads: [targetPayload, connectorPayload],
  };
}

function createObject(
  scope: GeometryScope,
  { object: draft, payload, attachment }: Create,
): BoardEditDecision {
  if (!supportsGeometryCreation(draft.kind)) {
    return reject('unsupportedKind');
  }

  const label = draft.kind === 'section' ? normalizeSectionTitle(draft.label) : draft.label;
  if (label === undefined) {
    return reject('invalidEdit');
  }

  const object = label === draft.label ? draft : { ...draft, label };

  if (
    !validateCreatedObject(object) ||
    scope.writer.hasUsedObjectId(scope.board.boardId, object.objectId)
  ) {
    return reject('invalidEdit');
  }

  const parent = object.parentId === undefined ? undefined : scope.object(object.parentId);
  if (object.parentId !== undefined && parent?.kind !== 'section') {
    return reject('objectNotFound');
  }
  if (parent && scope.locked(parent)) {
    return reject('geometryLocked');
  }

  const invalidAttachment = checkAttachments(scope, object);
  if (invalidAttachment) {
    return invalidAttachment;
  }

  const body = initialGeometryPayload(object, payload);
  if (!body) {
    return reject('invalidEdit');
  }
  if (attachment) {
    return linkedCreation(scope, object, body, attachment);
  }

  return {
    kind: 'changes',
    objects: [{ ...object, payloadVersion: body.payloadVersion }],
    payloads: [body],
  };
}

function transformObjects(
  scope: GeometryScope,
  objects: readonly BoardObject[],
  operation: Transform,
): BoardEditDecision {
  const { transform } = operation;
  const singleConnector = objects.length === 1 && objects[0]?.kind === 'connector';
  if (transform === 'rotate' && singleConnector) {
    return reject('invalidEdit');
  }

  const { writer, board } = scope;
  const ids = objectIds(objects);
  const related = transform === 'connect' ? [] : writer.listRelatedConnectors(board.boardId, ids);

  if (related.some(scope.locked) || objects.some(scope.locked)) {
    return reject('geometryLocked');
  }

  const existing = byObjectId(objects);
  const changed: BoardObject[] = [];
  for (const change of operation.objects) {
    const object = existing.get(change.target.objectId);
    if (!object) {
      return reject('objectNotFound');
    }
    if (!canAdvanceVersion(object.geometryVersion)) {
      return reject('versionUnavailable');
    }

    const next = advanceGeometry(object, change, transform);
    if (!next) {
      return reject('invalidEdit');
    }

    const invalidAttachment = checkAttachments(scope, next);
    if (invalidAttachment) {
      return invalidAttachment;
    }

    changed.push(next);
  }

  return { kind: 'changes', objects: changed };
}

function objectsRemovedByDeletion(
  scope: GeometryScope,
  targets: readonly BoardObject[],
): ReadonlyMap<string, BoardObject> | undefined {
  const { writer, board } = scope;
  const removed = byObjectId(targets);
  let batch = [...removed.keys()];
  while (batch.length > 0) {
    const related = writer.listRelatedConnectors(board.boardId, batch);
    batch = [];
    for (const connector of related) {
      if (!removed.has(connector.objectId)) {
        removed.set(connector.objectId, connector);
        batch.push(connector.objectId);
      }
    }
    if (removed.size > derivedLimit) {
      return undefined;
    }
  }

  return removed;
}

function detachedChildren(
  scope: GeometryScope,
  removed: ReadonlyMap<string, BoardObject>,
): readonly BoardObject[] {
  const parents = [...removed.keys()];
  const children = byRelationId(
    scope.writer.listChildObjects(scope.board.boardId, parents),
    'parentId',
  );

  return parents
    .flatMap((id) => children.get(id) ?? [])
    .filter((child) => !removed.has(child.objectId));
}

function deleteObjects(scope: GeometryScope, objects: readonly BoardObject[]): BoardEditDecision {
  const removed = objectsRemovedByDeletion(scope, objects);
  if (!removed) {
    return reject('tooLarge');
  }

  const children = detachedChildren(scope, removed);
  if (children.length + removed.size > derivedLimit) {
    return reject('tooLarge');
  }
  if ([...removed.values(), ...children].some(scope.locked)) {
    return reject('geometryLocked');
  }
  if (children.some(({ geometryVersion }) => !canAdvanceVersion(geometryVersion))) {
    return reject('versionUnavailable');
  }

  return {
    kind: 'changes',
    removedObjectIds: [...removed.keys()],
    objects: children.map((child) => ({
      ...child,
      parentId: undefined,
      geometryVersion: child.geometryVersion + 1n,
    })),
  };
}

function stepOrder(ids: readonly string[], selected: ReadonlySet<string>, forward: boolean) {
  const changed = [...ids];
  const start = forward ? changed.length - 2 : 1;
  const end = forward ? -1 : changed.length;
  const step = forward ? -1 : 1;
  for (let index = start; index !== end && index >= 0; index += step) {
    const neighbor = index - step;
    const currentId = changed[index];
    const neighborId = changed[neighbor];
    const hasNeighbors = currentId !== undefined && neighborId !== undefined;
    if (hasNeighbors && selected.has(currentId) && !selected.has(neighborId)) {
      changed[index] = neighborId;
      changed[neighbor] = currentId;
    }
  }

  return changed;
}

interface LayerPlan {
  readonly order: readonly string[];
  readonly layerPlacement?: BoardChanges['layerPlacement'];
}

function reorder(
  ids: readonly string[],
  selected: ReadonlySet<string>,
  direction: GeometryLayerDirection,
): LayerPlan {
  if (direction === 'forward' || direction === 'backward') {
    return { order: stepOrder(ids, selected, direction === 'forward') };
  }

  const moving = ids.filter((id) => selected.has(id));
  const remaining = ids.filter((id) => !selected.has(id));

  return {
    order: direction === 'front' ? [...remaining, ...moving] : [...moving, ...remaining],
    layerPlacement: { position: direction, objectIds: moving },
  };
}

function reorderObjects(
  scope: GeometryScope,
  objects: readonly BoardObject[],
  operation: Reorder,
): BoardEditDecision {
  if (scope.board.revision !== operation.expectedBoardRevision) {
    return conflict(scope, objects);
  }
  if (objects.some(scope.locked)) {
    return reject('geometryLocked');
  }

  const order = objectIds(scope.writer.listObjects(scope.board.boardId));
  const selected = new Set(objectIds(objects));
  const next = reorder(order, selected, operation.direction);

  return next.order.some((id, index) => order[index] !== id)
    ? { kind: 'changes', ...next }
    : { kind: 'changes' };
}

function duplicatePayloads(
  scope: GeometryScope,
  sources: readonly BoardObject[],
  ids: ReadonlyMap<string, string>,
): readonly PayloadRecord[] | undefined {
  const byId = byObjectId(scope.writer.getPayloads(scope.board.boardId, objectIds(sources)));
  const copied: PayloadRecord[] = [];
  for (const source of sources) {
    const body = byId.get(source.objectId);
    const objectId = ids.get(source.objectId);
    if (!body || !objectId || body.payloadVersion !== source.payloadVersion) {
      return undefined;
    }

    copied.push({ ...body, objectId, payloadVersion: 0n });
  }

  return copied;
}

function duplicateObjects(
  scope: GeometryScope,
  sources: readonly BoardObject[],
  operation: Duplicate,
): BoardEditDecision {
  const { writer, board } = scope;
  const ids = destinationIds(
    writer,
    board.boardId,
    operation.targets.map(({ source, newObjectId }) => [source.objectId, newObjectId]),
  );

  if (!ids) {
    return reject('invalidEdit');
  }

  const groups = destinationGroups(writer, board.boardId, sources, ids);
  if (!groups) {
    return reject('invalidEdit');
  }

  const newIds = new Set(ids.values());
  const objects = copyObjects(sources, {
    kind: 'duplicate',
    ids,
    groups,
    delta: operation.delta,
    check: (object) => checkAttachments(scope, object, newIds),
  });

  if ('kind' in objects) {
    return objects;
  }

  const required = sources.filter(({ payloadVersion }) => payloadVersion !== undefined);
  const payloadBytes = writer.payloadByteSize?.(board.boardId, objectIds(required));
  if (payloadBytes !== undefined && payloadBytes > boardWritePayloadLimit) {
    return reject('tooLarge');
  }

  const payloads = duplicatePayloads(scope, required, ids);

  return payloads ? { kind: 'changes', objects, payloads } : reject('objectNotFound');
}

export function geometryTargets(operation: TargetedEdit): readonly MoveTarget[] {
  if (operation.kind === 'transform') {
    return operation.objects.map(({ target }) => target);
  }
  if (operation.kind === 'duplicate') {
    return operation.targets.map(({ source }) => source);
  }
  if (operation.kind === 'style') {
    return operation.targets.map(({ target }) => target);
  }

  return operation.targets;
}

export function planGeometryEdit(
  writer: BoardEditPlanningReader,
  board: BoardHeader,
  operation: GeometryOperation,
): BoardEditDecision {
  const scope = createGeometryScope(writer, board);
  if (operation.kind === 'create') {
    return createObject(scope, operation);
  }
  if (operation.kind === 'paste') {
    return reject('unsupportedKind');
  }

  if (operation.kind === 'removeCustomColor') {
    const color = normalizeBoardCustomColor(operation.color);
    if (!color) {
      return reject('invalidEdit');
    }

    const current = writer.getBoardCustomColors(board.boardId);
    const customColors = current.includes(color)
      ? current.filter((entry) => entry !== color)
      : undefined;

    return { kind: 'changes', customColors };
  }

  const targets = readTargets(scope, geometryTargets(operation));
  if (targets.kind !== 'targets') {
    return targets;
  }

  const { objects } = targets;
  switch (operation.kind) {
    case 'transform':
      return transformObjects(scope, objects, operation);
    case 'delete':
      return deleteObjects(scope, objects);
    case 'reorder':
      return reorderObjects(scope, objects, operation);
    case 'duplicate':
      return duplicateObjects(scope, objects, operation);
    case 'lock':
    case 'group':
    case 'ungroup':
      return updateGroupOrLock(scope, objects, operation);
    case 'createSection':
      return createSelectionSection(scope, objects, operation);
    case 'arrange':
      return arrangeGeometry(scope, objects, operation);
    case 'style':
      return applyBoardStyle(scope, objects, operation);
  }
}
