import type { WhiteboardObject, WhiteboardScene } from './contracts.js';
import type { BoardEditReceipt } from './edits-types.js';

export type AppliedBoardEdit = Extract<BoardEditReceipt, { kind: 'applied' }>;
type BoardSceneChanges = Pick<AppliedBoardEdit, 'removedIds' | 'objects' | 'order'>;
type ConfirmedSceneEdit = BoardSceneChanges & Pick<AppliedBoardEdit, 'revision' | 'customColors'>;

export interface WhiteboardContentChange {
  readonly revision: bigint;
  readonly changedObjectIds: readonly string[];
  readonly removedObjectIds: readonly string[];
  readonly changedObjects?: readonly WhiteboardObject[];
  readonly refreshScene: boolean;
}

const existingOrder: readonly string[] = [];

function coversChange(change: WhiteboardContentChange, metadata: readonly WhiteboardObject[]) {
  const changed = new Set(change.changedObjectIds);
  const removed = new Set(change.removedObjectIds);
  if (changed.size !== change.changedObjectIds.length || metadata.length !== changed.size) {
    return false;
  }

  return metadata.every(({ id }) => changed.delete(id) && !removed.has(id));
}

function replaceMetadata(
  scene: WhiteboardScene,
  changes: readonly WhiteboardObject[],
  positions: ReadonlyMap<string, number>,
) {
  const updates = scene.objects.slice();
  for (const object of changes) {
    const position = positions.get(object.id);
    if (position === undefined) {
      return;
    }

    const previous = scene.objects[position];

    if (previous?.kind !== object.kind || previous.payloadVersion !== object.payloadVersion) {
      return;
    }

    updates[position] = object;
  }

  return updates;
}

export function mergeMetadataEdit(
  scene: WhiteboardScene,
  receipt: AppliedBoardEdit,
  positions: ReadonlyMap<string, number>,
) {
  const changesOrder = receipt.removedIds.length > 0 || receipt.order.length > 0;
  const changesContent = receipt.payloads.length > 0 || receipt.customColors !== undefined;
  if (receipt.revision !== scene.revision + 1n || changesOrder || changesContent) {
    return;
  }

  const objects = replaceMetadata(scene, receipt.objects, positions);
  return objects && { ...scene, revision: receipt.revision, objects };
}

export function mergeRoomContent(
  scene: WhiteboardScene,
  change: WhiteboardContentChange,
  positions?: ReadonlyMap<string, number>,
) {
  const objects = change.changedObjects ?? [];
  if (change.refreshScene || !coversChange(change, objects)) {
    return undefined;
  }

  if (positions && change.revision === scene.revision + 1n && !change.removedObjectIds.length) {
    const updates = replaceMetadata(scene, objects, positions);
    if (updates) {
      return {
        scene: { ...scene, revision: change.revision, objects: updates },
        metadataOnly: true,
      };
    }
  }

  const merged = mergeConfirmedEdit(scene, {
    revision: change.revision,
    removedIds: change.removedObjectIds,
    objects,
    order: existingOrder,
  });

  return merged && { scene: merged, metadataOnly: false };
}

export function mergeConfirmedEdit(
  scene: WhiteboardScene,
  receipt: ConfirmedSceneEdit,
): WhiteboardScene | undefined {
  const { revision, customColors } = receipt;
  if (revision < scene.revision) {
    return scene;
  }

  const palette = customColors === undefined ? undefined : { customColors };
  if (revision === scene.revision) {
    return palette ? { ...scene, ...palette } : scene;
  }
  if (revision !== scene.revision + 1n) {
    return undefined;
  }

  const next = projectBoardChanges(scene, receipt);

  return next && { ...next, ...palette, revision };
}

export function projectBoardChanges(
  scene: WhiteboardScene,
  changes: BoardSceneChanges,
): WhiteboardScene | undefined {
  const objects = new Map(scene.objects.map((object) => [object.id, object]));
  for (const id of changes.removedIds) {
    objects.delete(id);
  }
  for (const object of changes.objects) {
    objects.set(object.id, object);
  }

  const { order } = changes;
  if (!order.length) {
    return { ...scene, objects: [...objects.values()] };
  }

  const ordered: WhiteboardObject[] = [];
  for (const id of order) {
    const object = objects.get(id);
    if (!object) {
      return;
    }

    ordered.push(object);
    objects.delete(id);
  }

  return objects.size ? undefined : { ...scene, objects: ordered };
}
