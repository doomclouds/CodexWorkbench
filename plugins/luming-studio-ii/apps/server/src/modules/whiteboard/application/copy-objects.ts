import {
  copyBoardObject,
  validNewObjectId,
  type BoardObject,
  type ClipboardGeometryScope,
  type DuplicateGeometryScope,
  type BoardEditRejected,
} from '../domain/index.js';
import type { BoardEditPlanningReader } from '../ports/index.js';

interface Duplication extends DuplicateGeometryScope {
  readonly check: (object: BoardObject) => BoardEditRejected | undefined;
}

export function destinationIds(
  writer: BoardEditPlanningReader,
  boardId: string,
  entries: readonly (readonly [string, string])[],
): ReadonlyMap<string, string> | undefined {
  const ids = new Map(entries);
  const generated = new Set(ids.values());
  if (generated.size !== ids.size || ids.size !== entries.length) {
    return undefined;
  }
  if ([...generated].some((id) => !validNewObjectId(id) || writer.hasUsedObjectId(boardId, id))) {
    return undefined;
  }

  return ids;
}

export function destinationGroups(
  writer: BoardEditPlanningReader,
  boardId: string,
  origin: readonly BoardObject[],
  ids: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> | undefined {
  const groups = new Map<string, string>();
  for (const { groupId, objectId } of origin) {
    const replacement = ids.get(objectId);
    if (groupId === undefined || !replacement || groups.has(groupId)) {
      continue;
    }

    groups.set(groupId, 'group:' + replacement);
  }

  if (groups.size && writer.listGroupObjects(boardId, [...groups.values()]).length) {
    return undefined;
  }

  return groups;
}

export function copyObjects(
  sources: readonly BoardObject[],
  scope: ClipboardGeometryScope | Duplication,
): readonly BoardObject[] | BoardEditRejected {
  const objects: BoardObject[] = [];
  for (const source of sources) {
    const objectId = scope.ids.get(source.objectId);
    const next = objectId && copyBoardObject(source, objectId, scope);
    if (!next) {
      return { kind: 'rejected', reason: 'invalidEdit' };
    }

    if (scope.kind === 'duplicate') {
      const issue = scope.check(next);
      if (issue) {
        return issue;
      }
    }

    objects.push(next);
  }

  return objects;
}
