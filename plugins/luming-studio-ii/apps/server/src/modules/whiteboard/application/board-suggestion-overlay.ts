import {
  connectorAttachmentIds,
  type BoardChanges,
  type BoardObject,
  type BoardSuggestionClock,
  type BoardSuggestionObjectClocks,
  type PayloadRecord,
} from '../domain/index.js';
import type { BoardEditPlanningReader } from '../ports/index.js';
import { byObjectId } from './object-index.js';

interface SuggestionOverlay {
  readonly reader: BoardEditPlanningReader;
  stage(changes: BoardChanges): void;
  changes(): BoardChanges;
}

type ObjectFilter = (object: BoardObject) => boolean;

export function changesObjectData(changes: BoardChanges) {
  const geometry = changes.objects ?? changes.removedObjectIds;
  const content = changes.payloads ?? changes.removedPayloadObjectIds;

  return Boolean(geometry || content);
}

export function clockOf(physical: bigint, alias?: BoardSuggestionClock): bigint {
  return alias?.physical === physical ? alias.logical : physical;
}

export function createSuggestionOverlay(
  base: BoardEditPlanningReader,
  boardId: string,
  pinClocks: boolean,
  clocks?: readonly BoardSuggestionObjectClocks[],
): SuggestionOverlay {
  const aliases = clocks && byObjectId(clocks);
  const objects = new Map<string, BoardObject | null>();
  const payloads = new Map<string, PayloadRecord | null>();
  let order: readonly string[] | undefined;
  let placement: BoardChanges['layerPlacement'];
  let structuralEdits = 0;
  let baseScene: readonly BoardObject[] | undefined;
  let scene: readonly BoardObject[] | undefined;
  let positions: ReadonlyMap<string, number> | undefined;
  let reordered: ReadonlyMap<string, BoardObject> | undefined;

  function overlayMetadata(next: BoardObject, original: BoardObject | undefined): BoardObject {
    if (pinClocks && original) {
      if (original === next) {
        return original;
      }

      return {
        ...next,
        geometryVersion: original.geometryVersion,
        payloadVersion: original.payloadVersion,
      };
    }

    const alias = objects.has(next.objectId) ? undefined : aliases?.get(next.objectId);
    const staged = payloads.get(next.objectId);
    let payloadVersion = next.payloadVersion;
    if (staged !== undefined) {
      payloadVersion = staged?.payloadVersion;
    } else if (alias && payloadVersion !== undefined) {
      payloadVersion = clockOf(payloadVersion, alias.payload);
    }

    return {
      ...next,
      geometryVersion: clockOf(next.geometryVersion, alias?.geometry),
      payloadVersion,
    };
  }

  function orderObjects(result: BoardObject[]): BoardObject[] {
    if (!order || result.length < 2) {
      return result;
    }

    positions ??= new Map(order.map((id, index) => [id, index]));
    const ranks = positions;

    return result.sort(
      (left, right) =>
        (ranks.get(left.objectId) ?? Number.MAX_SAFE_INTEGER) -
        (ranks.get(right.objectId) ?? Number.MAX_SAFE_INTEGER),
    );
  }

  function projectScene(source: readonly BoardObject[]) {
    if (!reordered || !order) {
      return projectedObjects(source);
    }

    const sorted: BoardObject[] = [];
    for (const id of order) {
      const object = reordered.get(id);
      if (!object) {
        return projectedObjects(source);
      }

      sorted.push(object);
    }

    return sorted;
  }

  function listObjects(limit?: number) {
    baseScene ??= base.listObjects(boardId);
    scene ??= projectScene(baseScene);

    return limit === undefined ? scene : scene.slice(0, limit);
  }

  function getObjects(current: string, ids: readonly string[]) {
    if (current !== boardId) {
      return base.getObjects(current, ids);
    }

    if (reordered) {
      const [first] = ids;
      if (ids.length === 1 && first !== undefined) {
        const object = reordered.get(first);
        return object ? [object] : [];
      }
      const requested = new Set(ids);
      if (requested.size === ids.length) {
        return listObjects().filter((object) => requested.has(object.objectId));
      }
    }

    return projectedObjects(base.getObjects(current, ids), undefined, ids);
  }

  function projectedObjects(
    originals: readonly BoardObject[],
    filter?: ObjectFilter,
    include: readonly string[] = Array.from(objects.keys()),
  ): readonly BoardObject[] {
    const result: BoardObject[] = [];
    const visited = new Set<string>();
    for (const original of originals) {
      const { objectId } = original;
      visited.add(objectId);
      const replacement = objects.get(objectId);
      const next = replacement === undefined ? original : replacement;
      if (next && (!filter || filter(next))) {
        result.push(overlayMetadata(next, original));
      }
    }
    for (const id of include) {
      const next = objects.get(id);
      if (!next || visited.has(id)) {
        continue;
      }
      if (filter && !filter(next)) {
        continue;
      }

      const original = pinClocks && filter ? base.getObjects(boardId, [id])[0] : undefined;
      result.push(overlayMetadata(next, original));
    }

    return orderObjects(result);
  }

  function projectedPayloads(current: string, ids: readonly string[]): readonly PayloadRecord[] {
    const originals = base.getPayloads(current, ids);
    if (current !== boardId) {
      return originals;
    }

    const byId = byObjectId(originals);
    const result: PayloadRecord[] = [];
    for (const id of ids) {
      const saved = byId.get(id);
      const pending = payloads.get(id);
      const next = pending === undefined ? saved : pending;
      if (!next) {
        continue;
      }

      const alias = pending === undefined ? aliases?.get(id)?.payload : undefined;
      const payloadVersion =
        pinClocks && saved ? saved.payloadVersion : clockOf(next.payloadVersion, alias);
      result.push(payloadVersion === next.payloadVersion ? next : { ...next, payloadVersion });
    }

    return result;
  }

  const measurePayloads = base.payloadByteSize;
  function projectedPayloadSize(
    current: string,
    ids: readonly string[],
    revision?: bigint,
  ): bigint {
    const pointInTime = current !== boardId || revision !== undefined;
    if (pointInTime) {
      return measurePayloads?.(current, ids, revision) ?? 0n;
    }

    const unchanged = ids.filter((id) => !payloads.has(id));
    const bytes = ids.reduce((sum, id) => {
      const pending = payloads.get(id);
      if (!pending) {
        return sum;
      }

      return sum + new TextEncoder().encode(JSON.stringify(pending.data)).byteLength;
    }, 0);

    return (measurePayloads?.(current, unchanged) ?? 0n) + BigInt(bytes);
  }

  function projectRelation(
    current: string,
    ids: readonly string[],
    field: 'groupId' | 'parentId',
    originals: readonly BoardObject[],
  ) {
    if (current !== boardId) {
      return originals;
    }

    const targets = new Set(ids);
    return projectedObjects(originals, (object) => {
      const id = object[field];
      return id !== undefined && targets.has(id);
    });
  }

  const reader: BoardEditPlanningReader = {
    ...base,
    getObjects,
    listObjects: (current, limit) =>
      current === boardId ? listObjects(limit) : base.listObjects(current, limit),
    listGroupObjects: (current, ids) =>
      projectRelation(current, ids, 'groupId', base.listGroupObjects(current, ids)),
    listChildObjects: (current, ids) =>
      projectRelation(current, ids, 'parentId', base.listChildObjects(current, ids)),
    listRelatedConnectors: (current, ids) => {
      const originals = base.listRelatedConnectors(current, ids);
      if (current !== boardId) {
        return originals;
      }

      const targets = new Set(ids);

      return projectedObjects(
        originals,
        ({ detail }) =>
          detail?.kind === 'connector' &&
          connectorAttachmentIds(detail).some((id) => targets.has(id)),
      );
    },
    getPayloads: projectedPayloads,
    payloadByteSize: measurePayloads ? projectedPayloadSize : undefined,
    hasUsedObjectId: (current, id) =>
      (current === boardId && objects.has(id)) || base.hasUsedObjectId(current, id),
  };

  return {
    reader,
    stage(changes) {
      if (changesObjectData(changes)) {
        reordered = undefined;
      } else if (pinClocks && changes.order && scene) {
        reordered ??= byObjectId(scene);
      }
      scene = undefined;
      positions = undefined;
      for (const object of changes.objects ?? []) {
        objects.set(object.objectId, object);
      }
      for (const id of changes.removedObjectIds ?? []) {
        objects.set(id, null);
        payloads.set(id, null);
      }
      for (const payload of changes.payloads ?? []) {
        payloads.set(payload.objectId, payload);
      }
      for (const id of changes.removedPayloadObjectIds ?? []) {
        payloads.set(id, null);
      }
      if (changes.order) {
        order = changes.order;
        placement = changes.layerPlacement;
        structuralEdits += 1;
      }
      if (order && changes.removedObjectIds?.length) {
        const removed = new Set(changes.removedObjectIds);
        order = order.filter((id) => !removed.has(id));
      }
    },
    changes() {
      return {
        kind: 'changes',
        objects: [...objects.values()].filter((object): object is BoardObject => object !== null),
        removedObjectIds: [...objects].filter(([, object]) => object === null).map(([id]) => id),
        payloads: [...payloads.values()].filter(
          (payload): payload is PayloadRecord => payload !== null,
        ),
        removedPayloadObjectIds: [...payloads]
          .filter(([id, payload]) => payload === null && objects.get(id) !== null)
          .map(([id]) => id),
        order,
        layerPlacement: structuralEdits === 1 ? placement : undefined,
      };
    },
  };
}
