import type { BoardObject } from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';

export const retiredKinds = "('html', 'diagram', 'chart')";
const retiredObjectKinds = new Set(['html', 'diagram', 'chart']);

export function isRetiredObject({ kind }: Pick<BoardObject, 'kind'>): boolean {
  return retiredObjectKinds.has(kind);
}

export function readRetiredIds(
  connection: SqliteConnection,
  boardId: string,
  ids: readonly string[],
) {
  const records = connection
    .prepare(`SELECT object_id FROM board_objects WHERE board_id = ? AND kind IN ${retiredKinds}
      AND object_id IN (SELECT value FROM json_each(?))`)
    .all(boardId, JSON.stringify(ids));

  return new Set(records.map(({ object_id }) => String(object_id)));
}

function discardReference(id: string | undefined, retired: ReadonlySet<string>) {
  return id !== undefined && retired.has(id) ? undefined : id;
}

function retainedDetail(detail: BoardObject['detail'], retired: ReadonlySet<string>) {
  if (detail?.kind !== 'connector') {
    return detail;
  }

  const { start, end } = detail;
  const nextStart =
    start.attachment && retired.has(start.attachment.objectId) ? { point: start.point } : start;
  const nextEnd =
    end.attachment && retired.has(end.attachment.objectId) ? { point: end.point } : end;

  return nextStart === start && nextEnd === end
    ? detail
    : { ...detail, start: nextStart, end: nextEnd };
}

export function detachRetiredReferences(
  objects: BoardObject[],
  loadRetired: (ids: readonly string[]) => ReadonlySet<string>,
): BoardObject[] {
  const ids = new Set<string>();
  for (const { parentId, groupId, detail } of objects) {
    if (parentId !== undefined) {
      ids.add(parentId);
    }
    if (groupId !== undefined) {
      ids.add(groupId);
    }
    if (detail?.kind === 'connector') {
      if (detail.start.attachment) {
        ids.add(detail.start.attachment.objectId);
      }
      if (detail.end.attachment) {
        ids.add(detail.end.attachment.objectId);
      }
    }
  }

  return ids.size ? detachRetiredObjects(objects, loadRetired([...ids])) : objects;
}

export function detachRetiredObjects(
  objects: BoardObject[],
  retired: ReadonlySet<string>,
): BoardObject[] {
  if (!retired.size) {
    return objects;
  }

  return objects.map((object) => {
    const parentId = discardReference(object.parentId, retired);
    const groupId = discardReference(object.groupId, retired);
    const detail = retainedDetail(object.detail, retired);
    return parentId === object.parentId && groupId === object.groupId && detail === object.detail
      ? object
      : { ...object, parentId, groupId, detail };
  });
}
