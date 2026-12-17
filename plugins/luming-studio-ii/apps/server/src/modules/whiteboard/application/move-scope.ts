import type { BoardObject } from '../domain/index.js';
import { canTranslate, sectionContains } from '../domain/index.js';
import type { WhiteboardWriter } from '../ports/index.js';
import { byObjectId, byRelationId, objectIds } from './object-index.js';

type MoveReader = Pick<
  WhiteboardWriter,
  'getObjects' | 'listGroupObjects' | 'listChildObjects' | 'listObjects'
>;

interface MoveScope {
  readonly targets: ReadonlyMap<string, BoardObject | undefined>;
  isLocked(object: BoardObject): boolean;
  requiredObjects(objects: readonly BoardObject[]): readonly BoardObject[];
}

function ancestorsLocked(
  object: BoardObject,
  getObject: (id: string) => BoardObject | undefined,
  unlocked: Set<string>,
) {
  const visited = new Set<string>();
  let current: BoardObject | undefined = object;
  while (current && !visited.has(current.objectId) && !unlocked.has(current.objectId)) {
    if (current.locked) {
      return true;
    }

    visited.add(current.objectId);
    current = current.parentId === undefined ? undefined : getObject(current.parentId);
  }

  for (const id of visited) {
    unlocked.add(id);
  }

  return false;
}

export function createMoveScope(
  writer: MoveReader,
  boardId: string,
  targets: readonly Pick<BoardObject, 'objectId'>[],
): MoveScope {
  const ids = objectIds(targets);
  const cachedObjects = new Map<string, BoardObject | undefined>(ids.map((id) => [id, undefined]));
  remember(writer.getObjects(boardId, ids));
  const visitedGroups = new Set<string>();
  const unlocked = new Set<string>();
  let scene: readonly BoardObject[] | undefined;

  function remember(objects: readonly BoardObject[]) {
    for (const object of objects) {
      cachedObjects.set(object.objectId, object);
    }

    return objects;
  }

  function getObject(id: string) {
    if (!cachedObjects.has(id) && scene === undefined) {
      cachedObjects.set(id, writer.getObjects(boardId, [id])[0]);
    }

    return cachedObjects.get(id);
  }

  function groupMembers(objects: readonly BoardObject[]) {
    const groups: string[] = [];
    for (const { groupId } of objects) {
      if (groupId !== undefined && !visitedGroups.has(groupId)) {
        visitedGroups.add(groupId);
        groups.push(groupId);
      }
    }

    return groups.length
      ? byRelationId(remember(writer.listGroupObjects(boardId, groups)), 'groupId')
      : undefined;
  }

  function requiredObjects(initial: readonly BoardObject[]) {
    const pending = byObjectId(initial);
    let remaining: Map<string, BoardObject> | undefined;

    function include(candidates: readonly BoardObject[], next: BoardObject[]) {
      for (const candidate of candidates) {
        if (!pending.has(candidate.objectId) && !isLocked(candidate)) {
          pending.set(candidate.objectId, candidate);
          remaining?.delete(candidate.objectId);
          next.push(candidate);
        }
      }
    }

    function includeSection(section: BoardObject, next: BoardObject[]) {
      scene ??= remember(writer.listObjects(boardId));
      remaining ??= byObjectId(scene.filter((member) => !pending.has(member.objectId)));
      for (const member of remaining.values()) {
        if (sectionContains(section.geometry, member.geometry)) {
          include([member], next);
        }
      }
    }

    let batch = initial;
    while (batch.length) {
      const children = byRelationId(
        remember(writer.listChildObjects(boardId, objectIds(batch))),
        'parentId',
      );
      const groups = groupMembers(batch);
      const next: BoardObject[] = [];
      for (const object of batch) {
        const { objectId, groupId } = object;
        include(children.get(objectId) ?? [], next);
        if (groups && groupId !== undefined) {
          include(groups.get(groupId) ?? [], next);
          groups.delete(groupId);
        }
        if (object.kind === 'section') {
          includeSection(object, next);
        }
      }
      batch = next;
    }

    return [...pending.values()].filter(canTranslate);
  }

  function isLocked(object: BoardObject) {
    return ancestorsLocked(object, getObject, unlocked);
  }

  return {
    targets: new Map(ids.map((id) => [id, getObject(id)])),
    isLocked,
    requiredObjects,
  };
}
