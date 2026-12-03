import type { BoardObject } from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';

export const retiredKinds = "('html', 'diagram', 'chart')";
const retiredObjectKinds = new Set(['html', 'diagram', 'chart']);

export function isRetiredObject({ kind }: BoardObject): boolean {
  return retiredObjectKinds.has(kind);
}

export function readRetiredIds(connection: SqliteConnection, boardId: string) {
  const records = connection
    .prepare(`SELECT object_id FROM board_objects WHERE board_id = ? AND kind IN ${retiredKinds}`)
    .all(boardId);

  return new Set(records.map(({ object_id }) => String(object_id)));
}

function hasRelationships({ parentId, groupId, detail }: BoardObject) {
  return (
    parentId !== undefined ||
    groupId !== undefined ||
    (detail?.kind === 'connector' && Boolean(detail.start.attachment ?? detail.end.attachment))
  );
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

export function detachRetiredObjects(
  objects: BoardObject[],
  loadRetired: () => ReadonlySet<string>,
): BoardObject[] {
  if (!objects.some(hasRelationships)) {
    return objects;
  }

  const retired = loadRetired();
  if (!retired.size) {
    return objects;
  }

  return objects.map((object) => ({
    ...object,
    parentId: discardReference(object.parentId, retired),
    groupId: discardReference(object.groupId, retired),
    detail: retainedDetail(object.detail, retired),
  }));
}
